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

async function check(description: string, run: () => Promise<string | undefined>) {
  try {
    const problem = await run();
    console.log(`${problem ? "✗" : "✓"} ${description}${problem ? `: ${problem}` : ""}`);
    if (problem) failures.push(description);
  } catch (error) {
    console.log(`✗ ${description}: ${error instanceof Error ? error.message : String(error)}`);
    failures.push(description);
  }
}

const get = (path: string, init?: RequestInit) => fetch(new URL(path, site), { redirect: "manual", ...init });

/** A new deploy can take a few seconds to be served everywhere: retry the first request until it is */
async function waitForSite() {
  for (let attempt = 1; ; attempt++) {
    const response = await get("/demo/").catch(() => undefined);
    if (response?.ok || attempt === 10) return;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

await waitForSite();

await check("/ redirects to the demo", async () => {
  const response = await get("/");
  const location = response.headers.get("location") ?? "";
  if (response.status !== 302 || !location.endsWith("/demo/")) return `${response.status} to "${location}"`;
});

let demoHtml = "";
await check("the demo's page is served", async () => {
  const response = await get("/demo/");
  demoHtml = await response.text();
  if (!response.ok) return `${response.status}`;
  if (!demoHtml.includes("<title>Stash TV demo</title>")) return "not the demo's page";
});

await check("the demo's code is served", async () => {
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
