/**
 * The feed overview's grid: thumbnails of the channel, playing the one picked.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */

import { describe, expect, it } from "vitest";
import { act, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { bootWithTvConfig, click, currentSlide, sceneIdOf } from "./helpers/feed";
import { alphaChannel } from "./helpers/channel-settings";

setupIntegrationTest();

async function openGrid() {
  const { useGlobalState } = await import("../../src/base/globalState");
  act(() => useGlobalState.getState().set("thumbnailPanel", { kind: "feed", columns: "grid" }));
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

    const { showTemporarySource } = await import("../../src/features/channels/useMediaItemFilters");
    act(() => {
      showTemporarySource({ type: "item-list", entityType: "scene", name: "Queue", ids: ["scene-5"] });
    });
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe("scene-5"));

    await waitFor(() => expect(globalState.getState().thumbnailPanel).toBeNull());

    await app.unmount();
  });

  /** @see docs/thumbnail-panels.md § "Keyboard and gamepad" */
  it("shows the strip, then the grid, then closes, with its shortcut", async () => {
    const app = await bootApp();
    const { useGlobalState } = await import("../../src/base/globalState");

    await userEvent.keyboard("v");
    expect(useGlobalState.getState().thumbnailPanel).toEqual({ kind: "feed", columns: 1 });
    await userEvent.keyboard("v");
    expect(useGlobalState.getState().thumbnailPanel).toEqual({ kind: "feed", columns: "grid" });
    await userEvent.keyboard("v");
    expect(useGlobalState.getState().thumbnailPanel).toBeNull();

    await app.unmount();
  });

  /** @see docs/thumbnail-panels.md § "Keyboard and gamepad" */
  it("moves between the thumbnails with the arrow keys, rather than the feed, and plays the one picked", async () => {
    const app = await bootApp();
    await userEvent.keyboard("v");
    const panel = await app.rendered.findByTestId("ThumbnailPanel");
    await within(panel).findByRole("button", { name: "Grotto Glow" });

    // In the strip, a row is one thumbnail: ↓ picks the second, "Foothill Flight", without moving the feed
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(within(panel).getByRole("button", { name: "Foothill Flight" })).toHaveClass("selected"));
    expect(sceneIdOf(currentSlide(app))).toBe("scene-7");

    await userEvent.keyboard(" ");
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe("scene-6"));
    await waitFor(() => expect(app.rendered.queryByTestId("ThumbnailPanel")).toBeNull());

    await app.unmount();
  });

  /** @see docs/thumbnail-panels.md § "Keyboard and gamepad" */
  it("picks the last and first thumbnails with End and Home, without moving the feed", async () => {
    const app = await bootApp();
    await userEvent.keyboard("vv");
    const panel = await app.rendered.findByTestId("ThumbnailPanel");
    const first = await within(panel).findByRole("button", { name: "Grotto Glow" });

    await userEvent.keyboard("{End}");
    await waitFor(() => expect(panel.querySelector(".selected")).not.toBeNull());
    expect(first).not.toHaveClass("selected");
    await userEvent.keyboard("{Home}");
    await waitFor(() => expect(first).toHaveClass("selected"));
    expect(sceneIdOf(currentSlide(app))).toBe("scene-7");

    await app.unmount();
  });
});
