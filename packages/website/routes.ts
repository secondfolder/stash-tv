/**
 * Stash's media routes, and the file under `/media/` each is served from: the one route table the Worker
 * (`worker/index.ts`) and the local servers (`vite-plugin-site.ts`) share, so the deployed site, `vite dev`,
 * `vite preview` and the E2E tests serve media the same way. See docs/website.md § "Media".
 *
 * mock-stash's resolvers give Stash's own media URLs (`/scene/<id>/stream`, `/scene/<oshash>_thumbs.vtt`,
 * `/tag/<id>/image`…). A visitor's `<video>` and `<img>` requests for them go to the network, not to the in-page mock,
 * so they're answered from the site's files.
 *
 * Routes are matched by pattern, not listed file by file: a marker a visitor creates has an id no build could know
 * about, and still plays.
 *
 * ⚠️ Kept free of Node and Worker APIs: both import it.
 */

export interface MediaAsset {
  /** The file to serve, e.g. `/media/scenes/scene-1/stream.mp4` */
  path: string;
  /** Served in its place when there's no such file (an entity without an image of its own) */
  fallback?: string;
}

interface MediaRoute {
  pattern: RegExp;
  asset(match: RegExpMatchArray): MediaAsset;
}

const sceneFile = (file: string) => (match: RegExpMatchArray) => ({ path: `/media/scenes/${match[1]}/${file}` });

const MEDIA_ROUTES: MediaRoute[] = [
  // The direct stream. Transcodes (`stream.webm`, `stream.m3u8`…) aren't served, as in the tests: players fall back
  // to the direct stream.
  { pattern: /^\/scene\/([^/]+)\/stream(?:\.mp4)?$/, asset: sceneFile("stream.mp4") },
  { pattern: /^\/scene\/([^/]+)\/preview$/, asset: sceneFile("preview.mp4") },
  // `webp` is Stash's animated preview: the screenshot stands in for it
  { pattern: /^\/scene\/([^/]+)\/(?:screenshot|webp)$/, asset: sceneFile("screenshot.jpg") },
  // A marker's stream, preview and screenshot are its scene's
  { pattern: /^\/scene\/([^/]+)\/scene_marker\/[^/]+\/stream$/, asset: sceneFile("stream.mp4") },
  { pattern: /^\/scene\/([^/]+)\/scene_marker\/[^/]+\/preview$/, asset: sceneFile("preview.mp4") },
  { pattern: /^\/scene\/([^/]+)\/scene_marker\/[^/]+\/screenshot$/, asset: sceneFile("screenshot.jpg") },
  // Named by the scene's file's oshash, as Stash names them. The VTT's image paths are relative to it, so reach the
  // sprite through this route too.
  {
    pattern: /^\/scene\/([0-9a-f]+_(?:thumbs\.vtt|sprite\.jpg))$/,
    asset: (match) => ({ path: `/media/sprites/${match[1]}` }),
  },
  {
    pattern: /^\/(tag|performer|studio)\/([^/]+)\/image$/,
    asset: (match) => ({ path: `/media/${match[1]}s/${match[2]}.jpg`, fallback: `/media/defaults/${match[1]}.svg` }),
  },
];

/** The path prefixes the routes are under: what the Worker has to run first for (`assets.runWorkerFirst`) */
export const MEDIA_ROUTE_PREFIXES = ["/scene/", "/tag/", "/performer/", "/studio/"] as const;

/** The file a media route is served from, or `null` for a path that isn't one */
export function mediaAssetFor(pathname: string): MediaAsset | null {
  for (const route of MEDIA_ROUTES) {
    const match = pathname.match(route.pattern);
    if (match) return route.asset(match);
  }
  return null;
}

const CONTENT_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
  vtt: "text/vtt",
};

export function contentTypeOf(path: string): string {
  return CONTENT_TYPES[path.slice(path.lastIndexOf(".") + 1)] ?? "application/octet-stream";
}

/**
 * How long browsers keep media. Its URLs aren't content-hashed (they're Stash's), so not for ever: a redeploy that
 * changes a clip reaches a returning visitor within a day.
 */
export const MEDIA_CACHE_CONTROL = "public, max-age=86400";

/**
 * Answers a request for a media file, with the file's whole body, honouring a `Range` header with a `206` (or a `416`
 * for a range outside it).
 *
 * ⚠️ Cloudflare's static assets never answer ranges (given `Range` they send the whole file with a `200`), and Safari
 * won't play a video without them, so the Worker answers them itself. Media files are at most 25 MiB (Cloudflare's
 * limit per file), so slicing one in memory is fine.
 */
export function mediaResponse(request: Request, body: ArrayBuffer, path: string): Response {
  const size = body.byteLength;
  const headers = new Headers({
    "content-type": contentTypeOf(path),
    "accept-ranges": "bytes",
    "cache-control": MEDIA_CACHE_CONTROL,
  });
  const range = parseRange(request.headers.get("range"), size);
  if (range === "unsatisfiable") {
    headers.set("content-range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  const [start, end] = range ?? [0, size - 1];
  headers.set("content-length", String(end - start + 1));
  if (range) headers.set("content-range", `bytes ${start}-${end}/${size}`);
  const sliced = range ? body.slice(start, end + 1) : body;
  return new Response(request.method === "HEAD" ? null : sliced, { status: range ? 206 : 200, headers });
}

/**
 * The first and last byte a `Range` header asks for, `null` when it asks for none (no header, or one this doesn't
 * understand, which is answered with the whole file as HTTP allows), or "unsatisfiable"
 */
export function parseRange(header: string | null, size: number): [number, number] | null | "unsatisfiable" {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (match[1] === "" && match[2] === "")) return null;
  let start: number;
  let end: number;
  if (match[1] === "") {
    // The last n bytes
    start = Math.max(size - Number(match[2]), 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || end < start) return "unsatisfiable";
  return [start, end];
}
