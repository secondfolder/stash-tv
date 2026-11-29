import { setupIntegrationTest } from "./harness";
import type { ChannelConfig } from "../../../src/components/channels/channel-config";

/**
 * Helpers for the channel settings tests, which are split across files so they run in parallel.
 *
 * @see docs/channels.md
 */

let integration: ReturnType<typeof setupIntegrationTest>;

/** Set up a test file for these tests against the mock server (call it at the top of the file) */
export function setupChannelSettingsTest() {
  integration = setupIntegrationTest();
  return integration;
}

// Fixture filter "2" ("Alpha Scenes") matches scene-1/4/6 only
export const ALPHA_SCENE = "Drift Duration";
// A fixture marker title, never a scene title
export const MARKER = "Intro";

export const alphaChannel: ChannelConfig = {
  id: "alpha",
  sources: [{ type: "stash-saved-filter", savedFilterId: "2", randomise: false }],
};
