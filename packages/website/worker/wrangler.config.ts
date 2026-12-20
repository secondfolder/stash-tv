import { defineWranglerConfig } from "wrangler/experimental-config";

/** How `cf` bundles the Worker (with Wrangler): the site's files are the Vite build's output */
export default defineWranglerConfig({
  assetsDirectory: "../dist",
});
