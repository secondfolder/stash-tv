import type { VideoJsPlayer } from "video.js";

/**
 * Changes which stretch of its video a player with the videojs-offset plugin plays, or has it play all of it (null),
 * carrying on from the same frame. The plugin has no way to, but works everything out from these two numbers as it's
 * asked, so changing them is enough.
 *
 * @see docs/video-player.md § "Playing on into the whole scene"
 */
export function setPlayedClip(player: VideoJsPlayer, clip: { start: number; end: number } | null) {
  // (An end of 0 is the end of the video)
  Object.assign(player, { _offsetStart: clip?.start ?? 0, _offsetEnd: clip?.end ?? 0 });
  const time = player.currentTime();
  if (clip && (time < 0 || time > clip.end - clip.start)) player.currentTime(0);
  // Video.js only updates the progress bar and times for these
  player.trigger("durationchange");
  player.trigger("timeupdate");
}
