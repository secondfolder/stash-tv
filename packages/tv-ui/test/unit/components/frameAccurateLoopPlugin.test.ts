/**
 * The frameAccurateLoop plugin has the AB loop plugin loop as soon as a frame at the loop's end is shown, rather than at
 * the next `timeupdate`.
 *
 * @see docs/video-player.md § "Looping"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import videojs, { type VideoJsPlayer } from "video.js";
import abLoopPlugin from "videojs-abloop";
import "../../../src/features/playback/ScenePlayer/video.js/frame-accurate-loop-plugin";

abLoopPlugin(window, videojs);

let player: VideoJsPlayer;
let videoElm: HTMLVideoElement;
let frameCallback: (() => void) | undefined;
let currentTime: number;
let paused: boolean;

beforeEach(async () => {
  currentTime = 0;
  paused = false;
  const element = document.createElement("video");
  // jsdom has neither playback nor frame callbacks
  Object.defineProperties(element, {
    duration: { value: 20 },
    paused: { get: () => paused },
    currentTime: {
      get: () => currentTime,
      set: (time: number) => {
        currentTime = time;
      },
    },
    requestVideoFrameCallback: {
      value: (callback: () => void) => {
        frameCallback = callback;
        return 1;
      },
    },
    cancelVideoFrameCallback: {
      value: () => {
        frameCallback = undefined;
      },
    },
  });
  document.body.append(element);
  player = videojs(element, { plugins: { abLoopPlugin: { createButtons: false }, frameAccurateLoop: {} } });
  videoElm = element;
  await new Promise<void>((resolve) => player.ready(() => resolve()));
  // So its currentTime() is the video's, rather than kept for once it can play
  vi.spyOn(player, "currentTime").mockImplementation((time?: number) => {
    if (time !== undefined) currentTime = time;
    return currentTime;
  });
  setLoop(true);
  videoElm.dispatchEvent(new Event("play"));
});

afterEach(() => player.dispose());

function setLoop(enabled: boolean) {
  player.abLoopPlugin.setOptions({
    start: 5,
    end: 8,
    enabled,
    loopIfBeforeStart: false,
    loopIfAfterEnd: false,
    pauseBeforeLooping: false,
    pauseAfterLooping: false,
  });
}

/** Show a frame with the video at `time`, returning where the video is after it */
function showFrame(time: number) {
  currentTime = time;
  frameCallback?.();
  return currentTime;
}

describe("frameAccurateLoop plugin", () => {
  it("goes back to the loop's start on the first frame at its end, each time round", () => {
    expect(showFrame(7.97)).toBe(7.97);
    expect(showFrame(8.01)).toBe(5);
    expect(showFrame(7.97)).toBe(7.97);
    expect(showFrame(8.01)).toBe(5);
  });

  it("leaves a video well outside its loop to play on", () => {
    expect(showFrame(12)).toBe(12);
    expect(showFrame(2)).toBe(2);
  });

  it("does nothing while the loop's off", () => {
    setLoop(false);
    expect(showFrame(8.01)).toBe(8.01);
  });

  it("leaves a paused video where it is, e.g. one being scrubbed", () => {
    paused = true;
    expect(showFrame(8.01)).toBe(8.01);
  });
});
