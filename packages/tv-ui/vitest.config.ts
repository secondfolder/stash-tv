import { defineConfig } from "vitest/config";
import path from "node:path";
import os from "node:os";
import svgr from "vite-plugin-svgr";
// Not from "mock-stash" itself, which would load the whole server into the config
import { testedStashVersions } from "mock-stash/src/stash-versions";
import { vitestWorkers } from "mock-stash/src/test-workers";

// mock-stash logs every operation the integration tests send it here, and test/check-operations.ts fails the run if
// one has no conformance case. Set on the process, so the test workers (and their mock-stash) inherit it.
process.env.MOCK_STASH_OPERATIONS_LOG ??= path.join(os.tmpdir(), `stash-tv-operations-${process.pid}.jsonl`);

// Match the app build: `*.svg?react` imports are React components. Without this
// they resolve to data-URL strings, so components render different icons in tests
// than in the app. Projects don't inherit root `plugins`, so each project sets it.
const sharedPlugins = [svgr()];

// Projects don't inherit the root `resolve` either, so each project sets it too.
const sharedResolve = {
  alias: {
    // Its CJS build require()s webvr-polyfill's extensionless ESM source, which Node can't follow. Its ES build,
    // inlined (below), goes through vite's resolver instead.
    "@blaineam/videojs-vr": path.resolve(__dirname, "../../node_modules/@blaineam/videojs-vr/dist/videojs-vr.es.js"),
  },
};

const sharedTestOptions = {
  // Stash's VR plugin (@blaineam/videojs-vr, aliased above) imports webvr-polyfill's extensionless ESM source, which
  // only vite's resolver can follow.
  server: {
    deps: {
      inline: [/@blaineam\/videojs-vr/, /webvr-polyfill/],
    },
  },
  environment: "jsdom",
  environmentOptions: {
    jsdom: {
      // A real origin is required for localStorage/sessionStorage to exist
      url: "http://localhost:3000/",
    },
  },
  // jsdom + websocket-heavy app code: forked processes isolate the module-level
  // stores (accumulator, filter state) and play nicer with TLA modules.
  pool: "forks",
  // Tests run in parallel. Apollo WebSocket clients are tracked and disposed in
  // test/setup.ts (global afterAll), so no reconnection storms at teardown.
  // @see docs/historical-plans/2026-08-30-websocket-cleanup-problem-handoff.md
  // Generous, so that a test that's merely slow (e.g. on a machine busy running other things, where everything can
  // take several times as long) passes rather than fails. A test that's failing still fails on its own waits first.
  // @see docs/testing-unit-integration.md § "Gotchas"
  testTimeout: 60000,
  hookTimeout: 60000,
  restoreMocks: true,
  logHeapUsage: true,
};

export default defineConfig({
  resolve: sharedResolve,
  test: {
    globalSetup: ["./test/check-operations.ts"],
    // Most of the machine but not all of it (see docs/testing.md § "Parallelism")
    maxWorkers: vitestWorkers(),
    // Suppress console logs unless the test fails
    silent: 'passed-only',
    coverage: {
      provider: "v8",
      // Only tv-ui's own source counts — dependencies (stash-ui, react, etc.)
      // are exercised by these tests but are not ours to measure.
      include: ["src/**"],
      // Storybook files are not shipped app code.
      exclude: ["src/**/*.stories.tsx"],
    },
    // Unit and integration run as separate projects so the Apollo client mock
    // can be applied to unit tests only (integration needs the real client
    // against mock-stash). See test/setup-unit-apollo.ts.
    projects: [
      {
        plugins: sharedPlugins,
        resolve: sharedResolve,
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}", "test/unit/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts", "./test/setup-unit-apollo.ts"],
          // Stash's own client (created when StashService loads) otherwise defaults to localhost:9999: Stash's port, and
          // often a dev server's, whose websocket it then can't dispose of at teardown. Nothing listens on port 1.
          // @see docs/testing-unit-integration.md § "Gotchas"
          env: { VITE_APP_PLATFORM_URL: "http://127.0.0.1:1" },
          ...sharedTestOptions,
        },
      },
      // The integration tests once per Stash version Stash TV is tested against, each against mock-stash serving that
      // version. CI runs each project in a job of its own.
      // @see docs/stash-compatibility.md
      ...testedStashVersions().map((version) => ({
        plugins: sharedPlugins,
        resolve: sharedResolve,
        test: {
          name: `integration-stash-${version}`,
          include: ["test/integration/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts"],
          env: { MOCK_STASH_VERSION: version },
          ...sharedTestOptions,
        },
      })),
    ],
  },
});
