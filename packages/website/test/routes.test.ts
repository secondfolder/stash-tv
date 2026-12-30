import { describe, expect, it } from "vitest";
import { MEDIA_ROUTE_PREFIXES, mediaAssetFor, mediaResponse, parseRange } from "../routes";
import { HEADERS, PAGES, REDIRECTS } from "../vite-plugin-site";

/**
 * The route table the Worker and the local servers serve Stash's media routes from.
 *
 * @see docs/website.md § "Media"
 */

describe("mediaAssetFor", () => {
  it.each([
    ["/scene/scene-1/stream", "/media/scenes/scene-1/stream.mp4"],
    ["/scene/scene-1/stream.mp4", "/media/scenes/scene-1/stream.mp4"],
    ["/scene/scene-1/preview", "/media/scenes/scene-1/preview.mp4"],
    ["/scene/scene-1/screenshot", "/media/scenes/scene-1/screenshot.jpg"],
    ["/scene/scene-1/webp", "/media/scenes/scene-1/screenshot.jpg"],
    // A marker a visitor made, which no build knew about, is its scene's
    ["/scene/scene-2/scene_marker/marker-99/stream", "/media/scenes/scene-2/stream.mp4"],
    ["/scene/scene-2/scene_marker/marker-99/preview", "/media/scenes/scene-2/preview.mp4"],
    ["/scene/scene-2/scene_marker/marker-99/screenshot", "/media/scenes/scene-2/screenshot.jpg"],
    ["/scene/0123456789abcdef_thumbs.vtt", "/media/sprites/0123456789abcdef_thumbs.vtt"],
    ["/scene/0123456789abcdef_sprite.jpg", "/media/sprites/0123456789abcdef_sprite.jpg"],
  ])("serves %s from %s", (route, file) => {
    expect(mediaAssetFor(route)).toEqual({ path: file });
  });

  it("serves an entity's image, or Stash's stand-in for one without", () => {
    expect(mediaAssetFor("/performer/performer-juniper/image")).toEqual({
      path: "/media/performers/performer-juniper.jpg",
      fallback: "/media/defaults/performer.svg",
    });
    expect(mediaAssetFor("/tag/tag-forest/image")?.fallback).toBe("/media/defaults/tag.svg");
    expect(mediaAssetFor("/studio/studio-toadstool/image")?.fallback).toBe("/media/defaults/studio.svg");
  });

  it.each([
    "/scene/scene-1/stream.m3u8",
    "/scene/scene-1/stream.webm",
    "/scene/scene-1/caption",
    "/demo/",
    "/media/x.mp4",
  ])("doesn't serve %s", (route) => expect(mediaAssetFor(route)).toBeNull());

  it("has every route under a prefix the Worker runs first for", () => {
    for (const route of ["/scene/a/stream", "/tag/a/image", "/performer/a/image", "/studio/a/image"]) {
      expect(mediaAssetFor(route)).not.toBeNull();
      expect(MEDIA_ROUTE_PREFIXES.some((prefix) => route.startsWith(prefix))).toBe(true);
    }
  });
});

describe("parseRange", () => {
  it.each([
    ["bytes=0-9", [0, 9]],
    ["bytes=10-", [10, 99]],
    ["bytes=-10", [90, 99]],
    ["bytes=90-200", [90, 99]],
    ["bytes=-500", [0, 99]],
  ] as const)("reads %s", (header, range) => expect(parseRange(header, 100)).toEqual(range));

  it("asks for the whole file without a range it understands", () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange("bytes=-", 100)).toBeNull();
    expect(parseRange("bytes=0-1,5-6", 100)).toBeNull();
  });

  it("can't satisfy a range past the end", () => {
    expect(parseRange("bytes=100-", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=9-5", 100)).toBe("unsatisfiable");
  });
});

describe("mediaResponse", () => {
  const body = new Uint8Array(Array.from({ length: 100 }, (_, i) => i)).buffer;
  const request = (headers: Record<string, string> = {}, method = "GET") =>
    new Request("https://site.example/scene/scene-1/stream", { headers, method });

  it("answers a range with a 206 and just those bytes", async () => {
    const response = mediaResponse(request({ range: "bytes=10-19" }), body, "/media/scenes/scene-1/stream.mp4");
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 10-19/100");
    expect(response.headers.get("content-length")).toBe("10");
    expect(response.headers.get("content-type")).toBe("video/mp4");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it("answers without a range with the whole file", async () => {
    const response = mediaResponse(request(), body, "/media/sprites/a_thumbs.vtt");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/vtt");
    expect((await response.arrayBuffer()).byteLength).toBe(100);
  });

  it("answers a range past the end with a 416", () => {
    const response = mediaResponse(request({ range: "bytes=200-" }), body, "/media/x.mp4");
    expect(response.status).toBe(416);
    expect(response.headers.get("content-range")).toBe("bytes */100");
  });

  it("answers HEAD without a body", async () => {
    const response = mediaResponse(request({}, "HEAD"), body, "/media/x.mp4");
    expect(response.headers.get("content-length")).toBe("100");
    expect(await response.text()).toBe("");
  });
});

describe("Cloudflare's _headers and _redirects", () => {
  it("send / to the demo", () => {
    expect(REDIRECTS).toBe("/ /demo/ 302\n");
  });

  it("keep pages fresh and hashed assets for ever", () => {
    for (const page of PAGES) expect(HEADERS).toContain(`/${page}/*\n  Cache-Control: no-cache`);
    expect(HEADERS).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
  });
});
