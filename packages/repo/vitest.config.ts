import { defineConfig } from "vitest/config";
import { vitestWorkers } from "../mock-stash/src/test-workers";

export default defineConfig({
  test: {
    globals: true,
    // Most of the machine but not all of it (see docs/testing.md § "Parallelism")
    maxWorkers: vitestWorkers(),
    include: ["test/**/*.test.ts"],
    exclude: [
      "node_modules",
      "dist",
      ".idea",
      ".git",
      ".cache",
      "**/*.bench.ts",
    ],
    // Suppress console logs unless the test fails
    silent: 'passed-only',
    // Filesystem-based tests don't need heavy instrumentation
    coverage: {
      provider: "v8",
      enabled: false,
    },
    // Disable features we don't need for validation tests
    environment: "node",
    testTimeout: 10000,
  },
  // Resolve alias to prevent expensive module resolution
  resolve: {
    conditions: ["node"],
  },
});
