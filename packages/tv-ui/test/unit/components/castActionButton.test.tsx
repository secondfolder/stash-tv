import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import videojs, { type VideoJsPlayer } from "video.js";
import { CastActionButton } from "../../../src/components/action-buttons/buttons/CastActionButton";
import { useCastDevices } from "../../../src/hooks/useCastMethods";
import { resetStores } from "../support/stores";

/**
 * jsdom has neither AirPlay nor Chromecast, so Safari's additions to videos are stubbed, and the events the Chromecast
 * plugin sends are triggered on the player.
 *
 * @see docs/video-player.md § "Casting"
 */

/** Enough of a player for the button: its element with a video in it, and its events */
function createPlayer() {
  const el = document.createElement("div");
  const addVideo = () => {
    const showPicker = vi.fn();
    const video = Object.assign(document.createElement("video"), {
      webkitShowPlaybackTargetPicker: showPicker,
      webkitCurrentPlaybackTargetIsWireless: false,
    });
    el.replaceChildren(video);
    return { video, showPicker };
  };
  const events = new videojs.EventTarget();
  const player = Object.assign(events, { el: () => el, isDisposed: () => false }) as unknown as VideoJsPlayer;
  const trigger = (event: string) =>
    act(() => {
      player.trigger(event);
    });
  return { player, playerRef: { current: player }, trigger, addVideo, ...addVideo() };
}

function setAirPlayAvailability(video: HTMLVideoElement, availability: "available" | "not-available") {
  const event = Object.assign(new Event("webkitplaybacktargetavailabilitychanged"), { availability });
  act(() => {
    video.dispatchEvent(event);
  });
}

const castButton = () => screen.queryByRole("button", { name: "Cast to a device" });

beforeEach(() => {
  resetStores();
  useCastDevices.setState(useCastDevices.getInitialState(), true);
});

afterEach(() => vi.unstubAllGlobals());

describe("CastActionButton", () => {
  it("renders nothing when the browser can't cast", () => {
    const { container } = render(<CastActionButton playerRef={createPlayer().playerRef} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe("with only Chromecast", () => {
    it("shows while there are devices, and asks the plugin to open its picker", async () => {
      const { player, playerRef, trigger } = createPlayer();
      const onRequested = vi.fn();
      player.on("chromecastRequested", onRequested);
      render(<CastActionButton playerRef={playerRef} />);

      trigger("chromecastDevicesAvailable");
      await userEvent.click(castButton()!);
      expect(onRequested).toHaveBeenCalledTimes(1);

      trigger("chromecastDevicesUnavailable");
      expect(castButton()).toBeNull();
    });

    it("shows when the plugin found devices before the button was there", () => {
      const { player, playerRef } = createPlayer();
      Object.assign(player, { chromecastSessionManager: { hasAvailableDevices: () => true } });
      render(<CastActionButton playerRef={playerRef} />);
      expect(castButton()).toBeInTheDocument();
    });

    it("is active while connected", () => {
      const { playerRef, trigger } = createPlayer();
      render(<CastActionButton playerRef={playerRef} />);
      trigger("chromecastDevicesAvailable");

      act(() => useCastDevices.setState({ chromecastConnected: true }));
      expect(screen.getByRole("button", { name: "Casting to a device" })).toBeInTheDocument();

      act(() => useCastDevices.setState({ chromecastConnected: false }));
      expect(castButton()).toBeInTheDocument();
    });
  });

  describe("in a browser with AirPlay", () => {
    beforeEach(() => vi.stubGlobal("WebKitPlaybackTargetAvailabilityEvent", class {}));

    it("opens the video's AirPlay picker straight away", async () => {
      const { playerRef, showPicker } = createPlayer();
      render(<CastActionButton playerRef={playerRef} />);
      await userEvent.click(castButton()!);
      expect(showPicker).toHaveBeenCalledTimes(1);
    });

    it("hides while there are no devices", () => {
      const { playerRef, video } = createPlayer();
      render(<CastActionButton playerRef={playerRef} />);
      setAirPlayAvailability(video, "not-available");
      expect(castButton()).toBeNull();
      setAirPlayAvailability(video, "available");
      expect(castButton()).toBeInTheDocument();
    });

    it("follows the video that's there after the player replaces it", () => {
      const { playerRef, trigger, addVideo } = createPlayer();
      render(<CastActionButton playerRef={playerRef} />);
      const { video } = addVideo();
      trigger("loadstart");

      video.webkitCurrentPlaybackTargetIsWireless = true;
      act(() => {
        video.dispatchEvent(new Event("webkitcurrentplaybacktargetiswirelesschanged"));
      });
      expect(screen.getByRole("button", { name: "Casting to a device" })).toBeInTheDocument();
    });

    it("opens a panel to choose which when there's Chromecast too", async () => {
      const { player, playerRef, trigger, showPicker } = createPlayer();
      const onRequested = vi.fn();
      player.on("chromecastRequested", onRequested);
      render(<CastActionButton playerRef={playerRef} />);
      trigger("chromecastDevicesAvailable");

      await userEvent.click(castButton()!);
      expect(showPicker).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "AirPlay" })).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Chromecast" }));
      expect(onRequested).toHaveBeenCalledTimes(1);
      expect(showPicker).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(screen.queryByRole("button", { name: "AirPlay" })).toBeNull());
    });
  });
});
