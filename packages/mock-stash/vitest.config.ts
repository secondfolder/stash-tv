import { defineConfig } from "vitest/config";
import { vitestWorkers } from "./src/test-workers";

export default defineConfig({
  test: {
    environment: "node",
    // Most of the machine but not all of it (see docs/testing.md § "Parallelism")
    maxWorkers: vitestWorkers(),
    // Suppress console logs unless the test fails
    silent: 'passed-only',
    // conformance tests are a separate tier (see vitest.conformance.config.ts)
    include: ["test/**/*.test.ts"],
    exclude: ["test/conformance/**", "**/node_modules/**", "**/dist/**"],
    globalSetup: ["./src/media-global-setup.ts"],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
