import { describe, expect, it } from "vitest";
import type { VideoJsPlayer } from "video.js";
import { setPlayedClip } from "../../../src/features/playback/ScenePlayer/video.js/played-clip";

/**
 * Changing which stretch of a scene a marker's player plays.
 *
 * @see docs/video-player.md § "Playing on into the whole scene"
 */

/** A player whose video is at `videoTime`, with its time worked out from the clip's start as the offset plugin does */
function playerAt(videoTime: number) {
  const player = {
    _offsetStart: 0,
    _offsetEnd: 0,
    videoTime,
    events: [] as string[],
    currentTime(time?: number) {
      if (time !== undefined) player.videoTime = time + player._offsetStart;
      return player.videoTime - player._offsetStart;
    },
    trigger: (event: string) => player.events.push(event),
  };
  return player;
}
const setClip = (player: ReturnType<typeof playerAt>, clip: { start: number; end: number } | null) =>
  setPlayedClip(player as unknown as VideoJsPlayer, clip);

describe("setPlayedClip", () => {
  const clip = { start: 60, end: 80 };

  it("plays the whole scene from where the clip was, updating the progress bar", () => {
    const player = playerAt(65);
    setClip(player, null);
    expect(player).toMatchObject({
      _offsetStart: 0,
      _offsetEnd: 0,
      videoTime: 65,
      events: ["durationchange", "timeupdate"],
    });
  });

  it.each([
    ["stays where it is inside the clip", 65, 65],
    ["goes to the clip's start from past its end", 95, 60],
    ["goes to the clip's start from before it", 10, 60],
  ])("%s when going back to it", (_, from, to) => {
    const player = playerAt(from);
    setClip(player, clip);
    expect(player).toMatchObject({ _offsetStart: 60, _offsetEnd: 80, videoTime: to });
  });
});
