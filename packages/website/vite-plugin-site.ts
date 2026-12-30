import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { MEDIA_PUBLIC_DIR } from "./media-library/paths";
import { MEDIA_CACHE_CONTROL, MEDIA_ROUTE_PREFIXES, mediaAssetFor, mediaResponse } from "./routes";
import type { Sources } from "./media-library/types";

/**
 * What makes the site's build and local servers behave as it does on Cloudflare (see docs/website.md):
 * - serves Stash's media routes from the route table, with byte ranges, as the Worker does (`vite dev` and
 *   `vite preview`), and redirects `/` to the demo, as `_redirects` does
 * - writes `_headers` and `_redirects` for Cloudflare into the build
 * - puts tv-ui's icons and web app manifest beside the demo's page, where tv-ui's page expects them
 * - fills the credits page in from `sources.json`
 */

const TV_UI_PUBLIC_DIR = path.resolve(import.meta.dirname, "../tv-ui/src/public");
const SOURCES_FILE = path.resolve(import.meta.dirname, "media-library/sources.json");

/** The site's pages: served with `no-cache`, so a deploy reaches visitors on their next load */
export const PAGES = ["demo", "credits", "in-stash"] as const;

/** `_redirects`, for Cloudflare. The site's only page for now is the demo. */
export const REDIRECTS = "/ /demo/ 302\n";

/** `_headers`, for Cloudflare. Media routes go through the Worker, which sets its own headers. */
export const HEADERS = [
  "/assets/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "/media/*",
  `  Cache-Control: ${MEDIA_CACHE_CONTROL}`,
  ...["/", ...PAGES.map((page) => `/${page}/*`)].flatMap((pattern) => [pattern, "  Cache-Control: no-cache"]),
  "",
].join("\n");

function mediaMiddleware(): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/") {
      res.writeHead(302, { location: "/demo/" }).end();
      return;
    }
    const asset = mediaAssetFor(url.pathname);
    if (!asset) {
      if (MEDIA_ROUTE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) res.writeHead(404).end();
      else next();
      return;
    }
    const file = [asset.path, asset.fallback]
      .filter((candidate) => candidate !== undefined)
      .map((candidate) => ({ path: candidate, file: path.join(MEDIA_PUBLIC_DIR, candidate) }))
      .find(({ file }) => existsSync(file));
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    const body = readFileSync(file.file);
    const request = new Request(url, { method: req.method, headers: { range: req.headers.range ?? "" } });
    const response = mediaResponse(
      request,
      body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
      file.path,
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    void response.arrayBuffer().then((sliced) => res.end(Buffer.from(sliced)));
  };
}

function tvUiPublicMiddleware(): Connect.NextHandleFunction {
  return (req, res, next) => {
    const match = req.url?.match(/^\/demo\/([^/?]+)/);
    const file = match && path.join(TV_UI_PUBLIC_DIR, match[1]);
    if (file && existsSync(file)) res.end(readFileSync(file));
    else next();
  };
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The credits page's list: each film the clips are cut from, its author and licence (CC BY requires them) */
export function creditsHtml(sources: Sources): string {
  const used = new Set(sources.clips.map((clip) => clip.source));
  return Object.entries(sources.sources)
    .filter(([name]) => used.has(name))
    .map(
      ([, source]) =>
        `<li><a href="${escapeHtml(source.page)}">${escapeHtml(source.title)}</a> (${source.year}) by ${escapeHtml(source.author)}, ` +
        `<a href="${escapeHtml(source.licenceUrl)}">${escapeHtml(source.licence)}</a></li>`,
    )
    .join("\n        ");
}

export function sitePlugin(): Plugin {
  return {
    name: "stash-tv-website",
    configureServer(server) {
      server.middlewares.use(mediaMiddleware());
      server.middlewares.use(tvUiPublicMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(mediaMiddleware());
    },
    transformIndexHtml(html) {
      if (!html.includes("<!-- credits -->")) return html;
      return html.replace("<!-- credits -->", creditsHtml(JSON.parse(readFileSync(SOURCES_FILE, "utf-8")) as Sources));
    },
    generateBundle() {
      for (const file of readdirSync(TV_UI_PUBLIC_DIR)) {
        this.emitFile({
          type: "asset",
          fileName: `demo/${file}`,
          source: readFileSync(path.join(TV_UI_PUBLIC_DIR, file)),
        });
      }
      this.emitFile({ type: "asset", fileName: "_headers", source: HEADERS });
      this.emitFile({ type: "asset", fileName: "_redirects", source: REDIRECTS });
    },
  };
}
