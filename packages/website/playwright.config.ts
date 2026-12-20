import { defineConfig } from "@playwright/test";
import { e2eWorkers } from "../mock-stash/src/test-workers";

/**
 * The website's E2E tests: the built site (`yarn build` first), served by `vite preview` with the same routes as the
 * Worker, in Chromium.
 *
 * @see docs/website.md § "Testing"
 */

const port = Number(process.env.WEBSITE_E2E_PORT ?? 4180);

export default defineConfig({
  testDir: "./test/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Most of the machine but not all of it (see docs/testing.md § "Parallelism")
  workers: e2eWorkers(),
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `yarn vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/demo/`,
    reuseExistingServer: !process.env.CI,
  },
});
