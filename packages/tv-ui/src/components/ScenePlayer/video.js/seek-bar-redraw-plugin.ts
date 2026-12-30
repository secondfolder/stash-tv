import videojs, { type VideoJsPlayer } from "video.js";

/** The parts of Video.js's seek bar used here, none of which its types cover */
type SeekBar = {
  /** Updates the bar straight away. (`update` is the same, but does nothing if called within 30ms of the last time) */
  update_: () => void;
  requestNamedAnimationFrame: (name: string, fn: () => void) => string | undefined;
  cancelNamedAnimationFrame: (name: string) => void;
};

/**
 * Keeps the progress bar showing where the video is after a seek while it's paused.
 *
 * Video.js drops updates to the bar in two ways, trusting that another will follow. One does while the video plays, but
 * after the last seek of a paused video nothing does, leaving the bar where the video was before it:
 * - An update within 30ms of the last is ignored, so one for a seek that finishes quickly is lost.
 * - An update while the last is still waiting for a frame to be drawn in is recorded as drawn, but isn't. Further
 *   updates to the same place then do nothing either, as the bar's thought to be there already.
 *
 * See docs/video-player.md § "Keeping the progress bar up to date"
 */
class SeekBarRedrawPlugin extends videojs.getPlugin("plugin") {
  constructor(player: VideoJsPlayer) {
    super(player);

    player.ready(() => {
      const seekBar = player.getChild("ControlBar")?.getChild("ProgressControl")?.getChild("SeekBar") as unknown as
        | SeekBar
        | undefined;
      if (!seekBar) return;

      // Draw the latest update in the next frame, rather than the first one asked for
      const requestNamedAnimationFrame = seekBar.requestNamedAnimationFrame;
      seekBar.requestNamedAnimationFrame = function (name, fn) {
        this.cancelNamedAnimationFrame(name);
        return requestNamedAnimationFrame.call(this, name, fn);
      };

      player.on("seeked", () => seekBar.update_());
    });
  }
}

videojs.registerPlugin("seekBarRedraw", SeekBarRedrawPlugin);
