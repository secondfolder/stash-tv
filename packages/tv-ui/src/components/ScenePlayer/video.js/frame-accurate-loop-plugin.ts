import videojs, { type VideoJsPlayer } from "video.js";
import type { Options } from "videojs-abloop";

/** The parts of the AB loop plugin's API used here. Its types leave out the last two. */
type AbLoopApi = {
  getOptions: () => Options;
  /** Whether it would go back to the loop's start now, if it checked */
  loopRequired: () => boolean;
  goToStart: () => void;
};

/**
 * Has the AB loop plugin check whether to loop on every frame shown. It only checks on `timeupdate`, which browsers send
 * about every 250ms, so it plays up to that much past the end of a loop. Everything about when and where to loop is
 * still its own, and it still checks on `timeupdate`, for when there are no frames to go by (a tab in the background, or
 * a browser without `requestVideoFrameCallback`).
 *
 * See docs/video-player.md § "Looping"
 */
class FrameAccurateLoopPlugin extends videojs.getPlugin("plugin") {
  constructor(player: VideoJsPlayer) {
    super(player);

    let watched: { videoElm: HTMLVideoElement, callbackId: number } | undefined;

    const stop = () => {
      watched?.videoElm.cancelVideoFrameCallback(watched.callbackId);
      watched = undefined;
    };

    const watchNextFrame = () => {
      stop();
      const videoElm = player.el()?.querySelector("video");
      if (!videoElm || !("requestVideoFrameCallback" in videoElm)) return;
      watched = { videoElm, callbackId: videoElm.requestVideoFrameCallback(onFrame) };
    };

    const onFrame = () => {
      watched = undefined;
      if (player.isDisposed()) return;
      const abLoop = player.abLoopPlugin as unknown as AbLoopApi;
      if (abLoop.getOptions().enabled && !player.paused() && abLoop.loopRequired()) abLoop.goToStart();
      watchNextFrame();
    };

    // Requested afresh, as one requested before the video (re)loaded may never be called
    player.on(["loadstart", "play"], watchNextFrame);
    player.on("dispose", stop);
  }
}

videojs.registerPlugin("frameAccurateLoop", FrameAccurateLoopPlugin);
