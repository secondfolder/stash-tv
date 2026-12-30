/**
 * A feed with gaps: jumping to any position in a channel, loaded or not, and coming back to the parts skipped over.
 *
 * @see docs/media-loading.md § "A feed with gaps"
 * @see docs/media-loading.md § "The feed's window"
 */

import { describe, expect, it, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { setupIntegrationTest } from "./helpers/harness";
import { bootWithTvConfig, currentSlide, goToNextSlide, sceneIdOf } from "./helpers/feed";
import userEvent from "@testing-library/user-event";

// A window of 4 positions, so the default fixtures' 8 scenes don't fit in one
vi.mock("../../src/features/feed/feed-window", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/features/feed/feed-window")>()),
  FEED_WINDOW_SIZE: 4,
  FEED_WINDOW_MARGIN: 1,
}));

const integration = setupIntegrationTest();

/** Scene ids in the default "All Scenes" feed order (date desc) */
function serverFeedOrder() {
  return [...integration.server.store.scenes.values()]
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .map((scene) => scene.id);
}

async function bootWithPagesOf(pageSize: number) {
  const app = await bootWithTvConfig((config) => config.set("pageSize", pageSize));
  const { jumpToPosition } = await import("../../src/features/feed/useMediaItems");
  return { app, jumpToPosition };
}

describe("A feed with gaps", () => {
  it("jumps to a position that isn't loaded, then plays it once its page arrives", async () => {
    const { app, jumpToPosition } = await bootWithPagesOf(2);

    act(() => jumpToPosition(7));

    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[7]));
    expect(currentSlide(app).dataset.index).toBe("7");

    await app.unmount();
  });

  /** @see docs/video-player.md § "Current-Player Tracking" */
  it("tracks the slide jumped to as the current player once its page arrives, though it's current from the start", async () => {
    const { app, jumpToPosition } = await bootWithPagesOf(2);

    act(() => jumpToPosition(7));
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[7]));

    const { getPlayer } = await import("stash-ui/dist/src/components/ScenePlayer/util");
    await waitFor(() => {
      const playerId = currentSlide(app).querySelector("video-js")?.id;
      expect(playerId).toBeTruthy();
      expect(getPlayer()?.id()).toBe(playerId);
    });

    await app.unmount();
  });

  it("loads the positions skipped over when going back to them", async () => {
    const { app, jumpToPosition } = await bootWithPagesOf(2);
    act(() => jumpToPosition(7));
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[7]));

    for (const position of [6, 5, 4, 3]) {
      await userEvent.keyboard("{ArrowUp}");
      await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[position]));
    }

    await app.unmount();
  });

  /** @see docs/keyboard-shortcuts.md § "Where shortcuts live" */
  it("goes to the last item with End, loaded or not, and back to the first with Home", async () => {
    const { app } = await bootWithPagesOf(2);

    await userEvent.keyboard("{End}");
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[7]));
    expect(currentSlide(app).dataset.index).toBe("7");

    await userEvent.keyboard("{Home}");
    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[0]));

    await app.unmount();
  });

  it("moves its window along when the feed goes past it", async () => {
    const { app } = await bootWithPagesOf(2);

    for (let position = 1; position < 8; position++) {
      await goToNextSlide(app);
      await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe(serverFeedOrder()[position]));
    }

    await app.unmount();
  });
});
