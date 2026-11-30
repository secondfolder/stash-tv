/**
 * The next/previous channel shortcuts: Alt+↓ and Alt+↑ by default (⌘↓ and ⌘↑ on a Mac, but jsdom isn't one), switching
 * the feed to the next or previous channel and showing its name, as the change channel button's `cycle` does.
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 * @see docs/channels.md § "Active channel"
 */

import { describe, expect, it } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setupIntegrationTest, savedTvConfig } from "./helpers/harness";
import { bootWithTvConfig, feedShows } from "./helpers/feed";
import type { ChannelConfig } from "../../src/components/channels/channel-config";

const integration = setupIntegrationTest();

const channels: ChannelConfig[] = [
  { id: "all-scenes", sources: [{ type: "all", entityType: "scene", randomise: false }] },
  { id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2", randomise: false }] },
  { id: "all-markers", sources: [{ type: "all", entityType: "marker", randomise: false }] },
];

// "Intro" is a marker, never a scene title. "Drift Duration" is a scene in "Alpha Scenes".
const MARKER = "Intro";
const ALPHA_SCENE = "Drift Duration";
const NON_ALPHA_SCENE = "Blueprint Boulevard";

async function bootOnFirstChannel() {
  const app = await bootWithTvConfig((config) => {
    config.set("channels", channels);
    config.set("lastViewedChannelId", "all-scenes");
  });
  await feedShows(app, NON_ALPHA_SCENE);
  return app;
}

function feedbackText() {
  return document.querySelector(".FeedbackOverlay")?.textContent ?? "";
}

describe("Next/previous channel shortcuts", () => {
  it("switch to the next and previous channel, wrapping around, showing its name", async () => {
    const app = await bootOnFirstChannel();

    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await waitFor(() => expect(feedbackText()).toBe("Scenes: Alpha Scenes"));
    await feedShows(app, ALPHA_SCENE);
    await waitFor(() => expect(savedTvConfig(integration).lastViewedChannelId).toBe("alpha"));

    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await waitFor(() => expect(feedbackText()).toBe("All scenes"));

    // Wraps from the first channel back to the last
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await waitFor(() => expect(feedbackText()).toBe("All markers"));
    await feedShows(app, MARKER);

    await app.unmount();
  });

  it("ignores a key repeat, as each switch reloads the feed", async () => {
    const app = await bootOnFirstChannel();

    fireEvent.keyDown(window, { key: "ArrowDown", altKey: true });
    fireEvent.keyDown(window, { key: "ArrowDown", altKey: true, repeat: true });
    fireEvent.keyUp(window, { key: "ArrowDown", altKey: true });
    await waitFor(() => expect(feedbackText()).toBe("Scenes: Alpha Scenes"));
    await feedShows(app, ALPHA_SCENE);
    expect(savedTvConfig(integration).lastViewedChannelId).toBe("alpha");

    await app.unmount();
  });
});
