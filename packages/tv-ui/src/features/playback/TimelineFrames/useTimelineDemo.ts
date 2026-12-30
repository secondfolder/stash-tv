import { useMemo, useRef } from "react";
import { useLatest } from "react-use";
import type { VideoJsPlayer } from "video.js";
import { type TimelineDemo, useOfferGestureDemo } from "../../../base/gestureDemos";
import type { TimelineFrame } from "./useTimelineFrames";

type TimelineDemoActions = {
  frames: TimelineFrame[];
  /** How tall the panel is as a strip */
  stripHeight: number;
  isOpen: () => boolean;
  /** Has the strip follow the video as it's moved */
  followScrub: () => void;
  /** Sets whether the video plays on once the panel's closed */
  setPlaysOn: (playsOn: boolean) => void;
  startPull: () => void;
  pull: (height: number) => void;
  endPull: () => void;
  pick: (frame: TimelineFrame) => void;
  show: () => void;
  close: (playOn: boolean) => void;
  closeAtOnce: () => void;
};

/**
 * Offers the guide a way to show how the progress bar and the frames are used, with no pointer.
 *
 * @see docs/guide.md
 */
export function useTimelineDemo(
  { player, isCurrentVideo }: { player: VideoJsPlayer | null; isCurrentVideo: boolean },
  actions: TimelineDemoActions,
) {
  const latest = useLatest(actions);
  /** How the video was before the demonstration, and whether it's pulling the panel */
  const demoRef = useRef<{ time: number; playing: boolean; pulling: boolean }>();
  const hasFrames = actions.frames.length > 0;
  const demo = useMemo((): TimelineDemo | null => {
    if (!isCurrentVideo || !player) return null;
    const isOpen = () => latest.current.isOpen();
    return {
      hasFrames,
      stripHeight: () => latest.current.stripHeight,
      begin() {
        if (player.isDisposed() || !(player.duration() > 0)) return false;
        demoRef.current = { time: player.currentTime(), playing: !player.paused(), pulling: false };
        player.pause();
        latest.current.followScrub();
        return true;
      },
      position: () => player.currentTime() / player.duration(),
      scrubTo(position) {
        if (!demoRef.current) return;
        // As a scrub does, so passing the end of the part that's played doesn't move on to the next video
        player.scrubbing(true);
        player.currentTime(position * player.duration());
      },
      pull(height) {
        if (!demoRef.current) return;
        if (!demoRef.current.pulling) {
          demoRef.current.pulling = true;
          latest.current.setPlaysOn(false);
          latest.current.startPull();
        }
        latest.current.pull(height);
      },
      letGo() {
        if (!demoRef.current?.pulling) return;
        demoRef.current.pulling = false;
        latest.current.endPull();
      },
      show: () => latest.current.show(),
      hide: () => latest.current.close(true),
      pick(index) {
        const frame = latest.current.frames[index];
        if (frame && demoRef.current) latest.current.pick(frame);
      },
      isOpen,
      end({ leaveOpen = false } = {}) {
        const before = demoRef.current;
        demoRef.current = undefined;
        if (!before || player.isDisposed()) return;
        if (leaveOpen && isOpen() && !before.pulling) {
          // With a frame picked, there's a pin to go back
          latest.current.setPlaysOn(before.playing);
          return;
        }
        if (isOpen() || before.pulling) {
          latest.current.close(false);
          latest.current.closeAtOnce();
        }
        if (Math.abs(player.currentTime() - before.time) > 0.01) player.currentTime(before.time);
        player.scrubbing(false);
        if (before.playing) void player.play();
      },
    };
  }, [isCurrentVideo, player, hasFrames]);
  useOfferGestureDemo("timeline", demo);
}
