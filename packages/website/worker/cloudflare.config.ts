import { bindings, defineConfig } from "cf/config";
import { MEDIA_ROUTE_PREFIXES } from "../routes.ts";

/**
 * The website's Worker on Cloudflare: the built site (`../dist/`, see `wrangler.config.ts`) as static assets, with the
 * Worker script (`index.ts`) run first for Stash's media routes only. Deployed by CI (see docs/website.md
 * § "Deploying").
 */
export default defineConfig({
  worker: {
    name: "stash-tv-website",
    compatibilityDate: "2026-12-01",
    entrypoint: "./index.ts",
    // Cloudflare makes the DNS record and certificate when the Worker's first deployed with it
    domains: ["stashtv.lewd.toys"],
    // Served only at its domain, but pull requests' previews are at workers.dev URLs
    workersDev: false,
    previewUrls: true,
    assets: {
      runWorkerFirst: MEDIA_ROUTE_PREFIXES.map((prefix) => `${prefix}*`),
    },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
