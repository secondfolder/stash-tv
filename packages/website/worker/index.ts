import { mediaAssetFor, mediaResponse } from "../routes";

/**
 * The website's Worker. Cloudflare serves the site's files itself; this runs first only for Stash's media routes
 * (`assets.runWorkerFirst` in `cloudflare.config.ts`), serving each from its file under `/media/` with byte ranges,
 * which Cloudflare's static assets don't answer. See docs/website.md § "Media".
 */

interface Env {
  /** The site's static assets */
  ASSETS: { fetch(request: Request | URL | string): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const asset = mediaAssetFor(url.pathname);
    if (!asset || (request.method !== "GET" && request.method !== "HEAD")) return env.ASSETS.fetch(request);

    // A plain GET for the whole file: the range is cut from it here
    let file = await env.ASSETS.fetch(new URL(asset.path, url));
    let path = asset.path;
    if (file.status === 404 && asset.fallback) {
      file = await env.ASSETS.fetch(new URL(asset.fallback, url));
      path = asset.fallback;
    }
    if (!file.ok) return new Response("Not found", { status: 404 });
    return mediaResponse(request, await file.arrayBuffer(), path);
  },
};
