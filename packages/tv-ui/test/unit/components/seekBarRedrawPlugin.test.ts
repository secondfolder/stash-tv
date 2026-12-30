/**
 * The seekBarRedraw plugin keeps the progress bar showing where a paused video is after a seek, which Video.js can miss
 * when a seek follows another update closely.
 *
 * @see docs/video-player.md § "Keeping the progress bar up to date"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import videojs, { type VideoJsPlayer } from "video.js";
import "../../../src/features/playback/ScenePlayer/video.js/seek-bar-redraw-plugin";

let player: VideoJsPlayer;
let videoElm: HTMLVideoElement;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

beforeEach(async () => {
  const element = document.createElement("video");
  document.body.append(element);
  player = videojs(element, { plugins: { seekBarRedraw: {} } });
  videoElm = player.tech(true).el() as HTMLVideoElement;
  Object.defineProperty(videoElm, "duration", { value: 10, configurable: true });
  videoElm.dispatchEvent(new Event("durationchange"));
  await new Promise<void>((resolve) => player.ready(() => resolve()));
  // Past when Video.js would ignore an update for coming too soon after the last
  await wait(50);
});

afterEach(() => player.dispose());

/** Fire `events` with the (paused) video at `currentTime` */
function videoAt(currentTime: number, ...events: string[]) {
  Object.defineProperty(videoElm, "currentTime", { value: currentTime, configurable: true });
  for (const event of events) videoElm.dispatchEvent(new Event(event));
}

/** How far along the progress bar is shown, once any updates have been drawn */
async function shownProgress() {
  await wait(100);
  return player.el().querySelector<HTMLElement>(".vjs-play-progress")?.style.width;
}

describe("seekBarRedraw plugin", () => {
  it("shows where a seek went when it finishes just after another update", async () => {
    // No time passes between the two, however long the first takes to be drawn
    vi.spyOn(performance, "now").mockReturnValue(performance.now());
    videoAt(8, "timeupdate");
    await nextFrame();
    videoAt(2, "timeupdate", "seeked");
    expect(await shownProgress()).toBe("20%");
  });

  it("shows where a seek went when it finishes before another update has been drawn", async () => {
    videoAt(8, "timeupdate");
    videoAt(2, "timeupdate", "seeked");
    expect(await shownProgress()).toBe("20%");
  });
});
