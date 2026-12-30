import { defineConfig, devices } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { resolveE2ePort } from './test/e2e/helpers/ports';
import { e2eWorkers } from '../mock-stash/src/test-workers';

/**
 * Playwright E2E test configuration for stash-tv
 *
 * Tests run against the dev server with STASH_PROXY=true for same-origin API access.
 * Both servers are started (and torn down) by Playwright's `webServer` entries:
 * - mock-stash on port 4000
 * - the tv-ui dev server on port 8888, proxying to mock-stash
 * If either port is taken, the next free one is used instead (see resolveE2ePort).
 *
 * mock-stash serves the Stash version `E2E_STASH_VERSION` names: the latest release by default. CI runs the tests once
 * per release (see docs/stash-compatibility.md).
 */

const mockStashPort = resolveE2ePort('E2E_MOCK_STASH_PORT', 4000, 'mock-stash');
const stashVersion = process.env.E2E_STASH_VERSION || 'latest-release';
// mock-stash logs every operation the tests send it here, and test/e2e/check-operations.ts fails the run if one has no
// conformance case. On the process, so Playwright's workers (which evaluate this config again) keep the same file.
process.env.MOCK_STASH_OPERATIONS_LOG ??= path.join(os.tmpdir(), `stash-tv-e2e-operations-${process.pid}.jsonl`);
// Worked out once, from the cores free when the run starts: Playwright's workers evaluate this config again, by when the
// run itself is keeping the machine busy. On the process, so they inherit it.
process.env.E2E_WORKERS ??= String(e2eWorkers());
const devServerPort = resolveE2ePort('E2E_DEV_SERVER_PORT', 8888, 'the tv-ui dev server');
// 127.0.0.1 rather than localhost: Node (which the tests' `request` fixture uses) took ~300ms to connect to `localhost`
// for every request to the dev server, against ~4ms for 127.0.0.1, and tests make a few such requests each to set up.
// The dev server is told to listen there (DEV_HOST below), and the app's API URL is the same origin.
const devServerUrl = `http://127.0.0.1:${devServerPort}`;

export default defineConfig({
  testDir: './test/e2e',
  // Each worker has mock-stash state of its own (see test/e2e/helpers/test.ts), so tests in a file can run in parallel
  // too. The tests wait on videos and animations in real time far more than they use the CPU.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Most of the machine but not all of it (see docs/testing.md § "Parallelism")
  workers: Number(process.env.E2E_WORKERS),
  reporter: 'html',
  globalSetup: './test/e2e/check-operations.ts',
  use: {
    baseURL: devServerUrl,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  webServer: [
    {
      command: `MOCK_STASH_PORT=${mockStashPort} MOCK_STASH_VERSION=${stashVersion} MOCK_STASH_OPERATIONS_LOG=${process.env.MOCK_STASH_OPERATIONS_LOG} yarn --cwd ../../packages/mock-stash test:e2e-server`,
      url: `http://127.0.0.1:${mockStashPort}/graphql`,
      stdout: 'ignore',
      stderr: 'pipe',
      // It generates its media first on a fresh checkout
      timeout: 120_000,
    },
    {
      // VITE_APP_PLATFORM_URL keeps the app's API/WS URLs same-origin: without
      // it, stash-ui's getPlatformURL forces port 9999 (Stash's default) in dev.
      // --strictPort: the port was just probed free, so fail rather than drift.
      command:
        `STASH_ADDRESS=http://127.0.0.1:${mockStashPort} STASH_PROXY=true DEV_HOST=127.0.0.1 DEV_PORT=${devServerPort} VITE_APP_PLATFORM_URL=${devServerUrl} yarn dev --strictPort`,
      url: devServerUrl,
      stdout: 'ignore',
      stderr: 'pipe',
      timeout: 120_000,
    },
  ],

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Videos autoplay muted in Chrome
        launchOptions: {
          args: [
            '--autoplay-policy=no-user-gesture-required',
            '--mute-audio',
          ],
        },
      },
    },
  ],
});
