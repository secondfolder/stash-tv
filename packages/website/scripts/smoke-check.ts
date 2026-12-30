/**
 * Checks a deployed copy of the website works: its pages, the redirect to the demo, the app's code, and a video's
 * byte ranges from the Worker. CI runs it after each deploy, production's and pull requests' previews alike.
 *
 * Usage: `tsx scripts/smoke-check.ts <the site's URL>`
 *
 * @see docs/website.md § "Deploying"
 */

export {};

const site = process.argv[2];
if (!site) {
  console.error("Usage: tsx scripts/smoke-check.ts <the site's URL>");
  process.exit(2);
}

const failures: string[] = [];
/** Only Cloudflare applies `_headers`: `vite preview` doesn't */
const onCloudflare = !["localhost", "127.0.0.1"].includes(new URL(site).hostname);

/**
 * A new deploy takes a few seconds to be served everywhere, and its files don't all arrive at once (the new demo's page
 * was served before its code), so checks are retried until this long after starting
 */
const retryUntil = Date.now() + 60_000;
const RETRY_DELAY_MS = 3000;

async function check(description: string, run: () => Promise<string | undefined>) {
  for (;;) {
    const problem = await run().catch((error) => (error instanceof Error ? error.message : String(error)));
    if (!problem) {
      console.log(`✓ ${description}`);
      return;
    }
    if (Date.now() + RETRY_DELAY_MS > retryUntil) {
      console.log(`✗ ${description}: ${problem}`);
      failures.push(description);
      return;
    }
    console.log(`… ${description}: ${problem}, trying again`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

const get = (path: string, init?: RequestInit) => fetch(new URL(path, site), { redirect: "manual", ...init });

await check("/ redirects to the demo", async () => {
  const response = await get("/");
  const location = response.headers.get("location") ?? "";
  if (response.status !== 302 || !location.endsWith("/demo/")) return `${response.status} to "${location}"`;
});

await check("the demo's page is served", async () => {
  const response = await get("/demo/");
  const demoHtml = await response.text();
  if (!response.ok) return `${response.status}`;
  if (!demoHtml.includes("<title>Stash TV demo</title>")) return "not the demo's page";
});

await check("the demo's code is served", async () => {
  // Got again each try, as it might have been the last deploy's
  const demoHtml = await (await get("/demo/")).text();
  const script = /<script type="module"[^>]* src="([^"]+)"/.exec(demoHtml)?.[1];
  if (!script) return "no script on the demo's page";
  const response = await get(new URL(script, new URL("/demo/", site)).pathname);
  if (!response.ok) return `${response.status} for ${script}`;
  if (onCloudflare && !response.headers.get("cache-control")?.includes("immutable")) return "not cached as immutable";
});

await check("a video's byte ranges are served", async () => {
  const response = await get("/scene/scene-1/stream", { headers: { range: "bytes=0-1023" } });
  const body = await response.arrayBuffer();
  if (response.status !== 206) return `${response.status}`;
  if (body.byteLength !== 1024) return `${body.byteLength} bytes`;
  if (response.headers.get("content-type") !== "video/mp4") return `${response.headers.get("content-type")}`;
});

await check("an entity without an image gets Stash's stand-in", async () => {
  const response = await get("/tag/no-such-tag/image");
  if (!response.ok) return `${response.status}`;
});

for (const page of ["/credits/", "/in-stash/"]) {
  await check(`${page} is served`, async () => {
    const response = await get(page);
    if (!response.ok) return `${response.status}`;
  });
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) of ${site} failed`);
  process.exit(1);
}
console.log(`\n${site} works`);
