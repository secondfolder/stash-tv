import { defineConfig } from "vitest/config";
import { vitestWorkers } from "../mock-stash/src/test-workers";

export default defineConfig({
  test: {
    environment: "node",
    // Most of the machine but not all of it (see docs/testing.md § "Parallelism")
    maxWorkers: vitestWorkers(),
    silent: "passed-only",
    include: ["test/*.test.ts"],
  },
});
