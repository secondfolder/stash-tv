import { execSync } from "node:child_process";
import path from "node:path";
import { defineConfig } from "vite";
import svgr from "vite-plugin-svgr";
import pkg from "../../package.json" with { type: "json" };
import { onRollupWarning } from "../tv-ui/vite.shared";
import { MEDIA_PUBLIC_DIR } from "./media-library/paths";
import { PAGES, sitePlugin } from "./vite-plugin-site";

/**
 * The website: its pages under `src/`, the demo among them, built to `dist/` for Cloudflare (see docs/website.md).
 * The demo builds tv-ui from source, in demo mode.
 */

const DEV_PORT = 5180;

/** What the app shows as its version: a release's, or for a push without one, the commit it's built from */
function siteVersion(): string {
  if (!pkg.version.startsWith("0.0.0")) return pkg.version;
  try {
    const commit = process.env.GITHUB_SHA ?? execSync("git rev-parse HEAD", { encoding: "utf-8" }).trim();
    return `demo (${commit.slice(0, 7)})`;
  } catch {
    return "demo";
  }
}

export default defineConfig(({ command }) => {
  process.env.VITE_STASH_TV_DEMO = "true";
  process.env.VITE_STASH_TV_VERSION = siteVersion();
  // Stash's client, in a dev build, sends its requests to this port (its default is Stash's own, 9999). The demo's
  // shims take requests to the page's own origin.
  if (command === "serve") process.env.VITE_APP_PLATFORM_PORT = String(DEV_PORT);

  return {
    root: "src",
    // Only the site's own env files, never tv-ui's (whose STASH_ADDRESS would send the app to a real Stash)
    envDir: "..",
    envPrefix: ["VITE_"],
    base: "./",
    publicDir: MEDIA_PUBLIC_DIR,
    build: {
      outDir: "../dist",
      emptyOutDir: true,
      sourcemap: true,
      rollupOptions: {
        input: Object.fromEntries(
          PAGES.map((page) => [page, path.resolve(import.meta.dirname, "src", page, "index.html")]),
        ),
        onwarn: onRollupWarning,
      },
    },
    server: { port: DEV_PORT, strictPort: true },
    preview: { port: 4180 },
    plugins: [svgr(), sitePlugin()],
  };
});
