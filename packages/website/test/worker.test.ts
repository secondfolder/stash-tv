import { describe, expect, it } from "vitest";
import worker from "../worker/index";

/**
 * The Worker: Stash's media routes from the site's files, with byte ranges, everything else from the files as they are.
 *
 * @see docs/website.md § "Media"
 */

const FILES: Record<string, string> = {
  "/media/scenes/scene-1/stream.mp4": "0123456789",
  "/media/defaults/tag.svg": "<svg/>",
  "/demo/index.html": "<html>",
};

function fakeAssets() {
  const requests: { url: string; range: string | null }[] = [];
  return {
    requests,
    ASSETS: {
      async fetch(input: Request | URL | string) {
        const request = input instanceof Request ? input : new Request(input);
        const url = new URL(request.url);
        requests.push({ url: url.pathname, range: request.headers.get("range") });
        const file = FILES[url.pathname];
        return file === undefined ? new Response("missing", { status: 404 }) : new Response(file);
      },
    },
  };
}

describe("the Worker", () => {
  it("answers a range of a scene's stream itself, from a plain request for the file", async () => {
    const env = fakeAssets();
    const response = await worker.fetch(
      new Request("https://site.example/scene/scene-1/stream", { headers: { range: "bytes=2-4" } }),
      env,
    );
    expect(response.status).toBe(206);
    expect(await response.text()).toBe("234");
    expect(env.requests).toEqual([{ url: "/media/scenes/scene-1/stream.mp4", range: null }]);
  });

  it("serves Stash's stand-in image for an entity without one", async () => {
    const response = await worker.fetch(
      new Request("https://site.example/tag/tag-forest/image?default=true"),
      fakeAssets(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    expect(await response.text()).toBe("<svg/>");
  });

  it("gives a 404 for a scene with no files", async () => {
    const response = await worker.fetch(new Request("https://site.example/scene/scene-404/stream"), fakeAssets());
    expect(response.status).toBe(404);
  });

  it("leaves anything else to the site's files", async () => {
    const env = fakeAssets();
    const response = await worker.fetch(new Request("https://site.example/demo/index.html"), env);
    expect(await response.text()).toBe("<html>");
    expect(env.requests).toEqual([{ url: "/demo/index.html", range: null }]);
  });
});
