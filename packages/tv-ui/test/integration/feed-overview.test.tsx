/**
 * The feed overview's grid: thumbnails of the channel, playing the one picked.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */

import { describe, expect, it } from "vitest";
import { act, waitFor, within } from "@testing-library/react";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { bootWithTvConfig, click, currentSlide, sceneIdOf } from "./helpers/feed";
import { alphaChannel } from "./helpers/channel-settings";

setupIntegrationTest();

async function openGrid() {
  const { useGlobalState } = await import("../../src/store/globalState");
  act(() => useGlobalState.getState().set("thumbnailPanel", { kind: "feed", level: "grid" }));
  return useGlobalState;
}

describe("Feed overview", () => {
  it("shows the channel's thumbnails, titled, with what's playing marked", async () => {
    const app = await bootApp();
    await openGrid();

    const panel = await app.rendered.findByTestId("ThumbnailPanel");
    const playing = await within(panel).findByRole("button", { name: "Grotto Glow" });
    expect(playing).toHaveClass("current");
    expect(within(panel).getByRole("button", { name: "Blueprint Boulevard" })).not.toHaveClass("current");

    await app.unmount();
  });

  it("plays the thumbnail picked, and closes", async () => {
    const app = await bootApp();
    const globalState = await openGrid();

    const panel = await app.rendered.findByTestId("ThumbnailPanel");
    click(await within(panel).findByRole("button", { name: "Blueprint Boulevard" }));

    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe("scene-2"));
    expect(globalState.getState().thumbnailPanel).toBeNull();
    await waitFor(() => expect(app.rendered.queryByTestId("ThumbnailPanel")).toBeNull());

    await app.unmount();
  });

  it("closes when the channel changes", async () => {
    // Every scene in the alpha channel (the first, "Foothill Flight") then just "Ember Evening" in a temporary one
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, "Foothill Flight");
    const globalState = await openGrid();
    await app.rendered.findByTestId("ThumbnailPanel");

    const { showTemporaryFilter } = await import("../../src/hooks/useMediaItemFilters");
    const GQL = await import("stash-ui/dist/src/core/generated-graphql");
    act(() => showTemporaryFilter({ mode: GQL.FilterMode.Scenes, name: "Queue", scene_ids: ["scene-5"] }));
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe("scene-5"));

    await waitFor(() => expect(globalState.getState().thumbnailPanel).toBeNull());

    await app.unmount();
  });
});
