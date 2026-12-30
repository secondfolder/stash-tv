/**
 * Filter loading integration tests.
 *
 * Tests that the app boots into the last viewed channel and applies its source to the feed (fixture filter
 * "2" = "Alpha Scenes" matches only scenes tagged alpha, sorted by title).
 *
 * @see docs/media-loading.md § "Architecture"
 * @see docs/channels.md § "Sources"
 */

import { act, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setupIntegrationTest } from "./helpers/harness";
import { bootWithTvConfig, setChannel } from "./helpers/feed";
import { allMediaInFixedOrder } from "../helpers/all-media";

setupIntegrationTest();

// Fixture filter "2" ("Alpha Scenes") matches scene-1/4/6 only, sorted by title
const ALPHA_SCENES = ["Aurora Ascending", "Drift Duration", "Foothill Flight"];
// Page-one fixtures of the default "All Scenes" filter that alpha excludes
const NON_ALPHA_SCENES = ["Blueprint Boulevard", "Grotto Glow"];

describe("Filter loading integration", () => {
  it("boots into the saved filter of the last viewed channel", async () => {
    const app = await bootWithTvConfig((tvConfig) => setChannel(tvConfig, "2"), "Drift Duration");
    const content = app.rendered.container.textContent ?? "";

    for (const title of ALPHA_SCENES) {
      expect(content).toContain(title);
    }
    for (const title of NON_ALPHA_SCENES) {
      expect(content).not.toContain(title);
    }

    await app.unmount();
  });

  it('boots into every marker for an "All markers" channel', async () => {
    // "Intro" is a fixture marker title, never a scene title
    const app = await bootWithTvConfig((tvConfig) => setChannel(tvConfig, allMediaInFixedOrder("marker")), "Intro");

    await app.unmount();
  });

  it("explains that a channel's filter is missing when it's been deleted from Stash", async () => {
    const app = await bootWithTvConfig(
      (tvConfig) => setChannel(tvConfig, "deleted-filter"),
      "no longer exists in Stash",
    );

    await app.unmount();
  });

  /** @see docs/media-loading.md § "The feed store (module-level)" */
  it("resets the feed only once when the channel changes", async () => {
    const app = await bootWithTvConfig((tvConfig) => {
      setChannel(tvConfig, "2");
      tvConfig.set("channels", [
        ...tvConfig.get("channels"),
        { id: "markers", sources: [allMediaInFixedOrder("marker")] },
      ]);
    }, "Drift Duration");
    const { useFeedStore } = await import("../../src/features/feed/feed-store");
    const { setActiveChannel } = await import("../../src/features/channels/shown-filter");
    const sourceKeys: (string | undefined)[] = [];
    const unsubscribe = useFeedStore.subscribe((state, previous) => {
      if (state.source !== previous.source) sourceKeys.push(state.source?.key);
    });

    act(() => setActiveChannel("markers"));
    await waitFor(() => expect(app.rendered.container.textContent).toContain("Intro"));

    expect(sourceKeys).toHaveLength(1);
    unsubscribe();
    await app.unmount();
  });
});
