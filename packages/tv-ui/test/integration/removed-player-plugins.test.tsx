/**
 * Plugins Stash's ScenePlayer adds that Stash TV's players go without, as they'd work against the feed.
 *
 * @see docs/video-player.md § "Known Stash ScenePlayer Quirks & Our Workarounds"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";
import videojs from "video.js";
import { bootApp, setupIntegrationTest, type BootedApp } from "./helpers/harness";
import { slides } from "./helpers/feed";

const integration = setupIntegrationTest();

/** Wait until every rendered slide's player is ready, which is when Stash's plugins set themselves up */
async function allPlayersReady(app: BootedApp) {
  let playerIds: string[] = [];
  await waitFor(() => {
    playerIds = [...app.rendered.container.querySelectorAll("video-js")].map((element) => element.id);
    expect(playerIds.length).toBeGreaterThan(0);
    expect(playerIds.length).toBe(slides(app).length);
  });
  await Promise.all(
    playerIds.map((id) => new Promise<void>((resolve) => videojs.getPlayer(id)?.ready(() => resolve()))),
  );
}

/**
 * The browser's media session handlers (media keys, and the play/pause/next/previous controls the OS shows) are
 * global, so every rendered slide's player taking them over as it became ready would leave them driving whichever
 * loaded last.
 *
 * @see docs/video-player.md § "Picture-in-picture"
 */
describe("Media session", () => {
  const setActionHandler = vi.fn();

  beforeEach(() => {
    setActionHandler.mockClear();
    // jsdom has no media session
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: { setActionHandler, metadata: null, playbackState: "none" },
    });
    vi.stubGlobal(
      "MediaMetadata",
      class {
        constructor(init: MediaMetadataInit) {
          Object.assign(this, init);
        }
      },
    );
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaSession");
    vi.unstubAllGlobals();
  });

  it("gets no handlers from the feed's players outside picture-in-picture", async () => {
    const app = await bootApp();

    await allPlayersReady(app);

    expect(setActionHandler).not.toHaveBeenCalled();
    await app.unmount();
  });
});

/** Its button toggles Stash's own autoplay setting, saving it to Stash's config, but Stash TV has its own */
describe("Autostart button", () => {
  it("isn't shown on the feed's players", async () => {
    const app = await bootApp();

    await allPlayersReady(app);

    expect(app.rendered.container.querySelector(".vjs-autostart-button")).toBeNull();
    await app.unmount();
  });
});

/**
 * The cast action button replaces them.
 *
 * @see docs/video-player.md § "Casting"
 */
describe("Cast buttons", () => {
  // Has Stash's AirPlay plugin set itself up, as in Safari
  beforeEach(() => vi.stubGlobal("WebKitPlaybackTargetAvailabilityEvent", class {}));
  afterEach(() => vi.unstubAllGlobals());

  it("aren't shown in the control bar, even with Chromecast enabled in Stash", async () => {
    integration.server.store.uiConfig = { enableChromecast: true };
    const app = await bootApp();

    await allPlayersReady(app);

    expect(app.rendered.container.querySelector(".vjs-control-bar")).not.toBeNull();
    expect(app.rendered.container.querySelector(".vjs-airplay-button")).toBeNull();
    // Tests use a stand-in for the Chromecast plugin, so check what it's told
    const playerId = app.rendered.container.querySelector("video-js")!.id;
    expect(videojs.getPlayer(playerId)?.options_.plugins?.chromecast).toEqual({ addButtonToControlBar: false });
    await app.unmount();
  });
});

/** @see docs/video-player.md § "Chromecast following the feed" */
describe("Google's Cast API", () => {
  const castScripts = () => document.head.querySelectorAll('script[src*="cast_sender.js"]');

  it("is loaded once, however many players there are", async () => {
    const app = await bootApp();
    await allPlayersReady(app);
    expect(slides(app).length).toBeGreaterThan(1);
    expect(castScripts()).toHaveLength(1);
    await app.unmount();
  });

  it("isn't loaded when Chromecast is turned off in Stash", async () => {
    integration.server.store.uiConfig = { enableChromecast: false };
    const app = await bootApp();
    await allPlayersReady(app);
    expect(castScripts()).toHaveLength(0);
    await app.unmount();
  });

  // Stash's player redraws them whenever its config's a new object, and it's given one altered so as not to load the API
  it("being left to the app doesn't have the players redraw their markers whenever the app renders", async () => {
    const app = await bootApp();
    await allPlayersReady(app);
    const player = videojs.getPlayer(app.rendered.container.querySelector("video-js")!.id)!;
    const clearMarkers = vi.spyOn(player.markers(), "clearMarkers");
    const { useTvConfig } = await import("../../src/config/tvConfig");
    await act(async () => useTvConfig.getState().set("logLevel", "error"));
    expect(clearMarkers).not.toHaveBeenCalled();
    await app.unmount();
  });
});
