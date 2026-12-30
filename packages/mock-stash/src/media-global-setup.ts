import { ensureMediaFixtures } from "./generate-media";

/**
 * Vitest global set-up for anything that starts mock-stash: generates its media if it's missing, as on a fresh checkout,
 * once and with no time limit. Left to `startMockStash()`, every test file generated its own copy at the same time,
 * inside a hook that timed out.
 *
 * @see docs/testing-mock-stash.md § "Fixtures"
 */
export default function setup() {
  ensureMediaFixtures();
}
