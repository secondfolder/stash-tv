import { useEffect, useRef } from "react";
import { useLatest } from "react-use";
import type { VideoJsPlayer } from "video.js";

/** How far up a scrub must go before the strip starts to rise */
const RISE_THRESHOLD = 12;

type PullFromProgressBarOptions = {
  /** Whether there's anything to pull up: not with no frames (none generated, or not loaded yet) */
  canPull: boolean;
  /** Whether the panel's out at all */
  isOpen: () => boolean;
  /** The bar's been pressed, with the video at `time`, before the press moves it */
  onPress: (time: number) => void;
  onPullStart: () => void;
  /** The panel's top has been pulled `height` above where the pull started */
  onPull: (height: number) => void;
  onPullEnd: () => void;
};

/**
 * Pulling the timeline's panel up out of the progress bar. Pressing the bar scrubs as always (Video.js's seek bar
 * handles that). With the panel closed, dragging up from it pulls the panel up, and that's no longer a scrub: the video
 * goes back to where it was when the press started, and moving about doesn't move it. With the panel open, it's only
 * ever a scrub.
 *
 * It takes the pointer and listens on the progress control itself, as MediaSlide stops `pointermove` leaving it.
 */
export function usePullFromProgressBar(
  { player, isCurrentVideo }: { player: VideoJsPlayer | null; isCurrentVideo: boolean },
  options: PullFromProgressBarOptions,
) {
  const latest = useLatest(options);
  const scrubRef = useRef<{ pointerId: number; y: number; time: number; canPull: boolean; pulling: boolean }>();
  useEffect(() => {
    const progressControl = player?.getChild("ControlBar")?.getChild("ProgressControl")?.el();
    if (!(progressControl instanceof HTMLElement) || !player || !isCurrentVideo) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch" && event.button !== 0) return;
      // Before Video.js's own (compatibility) mousedown moves the video
      const time = player.currentTime();
      scrubRef.current = {
        pointerId: event.pointerId,
        y: event.clientY,
        time,
        canPull: !latest.current.isOpen(),
        pulling: false,
      };
      latest.current.onPress(time);
      progressControl.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      const scrub = scrubRef.current;
      if (scrub?.pointerId !== event.pointerId || !scrub.canPull || !latest.current.canPull) return;
      // It's a pull once it's gone far enough up, and from there it follows the pointer
      const beyond = Math.max(0, scrub.y - event.clientY - RISE_THRESHOLD);
      if (!scrub.pulling) {
        if (beyond === 0) return;
        scrub.pulling = true;
        endScrub(player, scrub.time);
        latest.current.onPullStart();
      }
      latest.current.onPull(beyond);
    };
    const onPointerUp = (event: PointerEvent) => {
      const scrub = scrubRef.current;
      if (scrub?.pointerId !== event.pointerId) return;
      scrubRef.current = undefined;
      if (!scrub.pulling) return;
      player.removeClass("timeline-frames-pulling");
      latest.current.onPullEnd();
    };
    progressControl.addEventListener("pointerdown", onPointerDown);
    progressControl.addEventListener("pointermove", onPointerMove);
    progressControl.addEventListener("pointerup", onPointerUp);
    progressControl.addEventListener("pointercancel", onPointerUp);
    return () => {
      progressControl.removeEventListener("pointerdown", onPointerDown);
      progressControl.removeEventListener("pointermove", onPointerMove);
      progressControl.removeEventListener("pointerup", onPointerUp);
      progressControl.removeEventListener("pointercancel", onPointerUp);
      if (!player.isDisposed()) player.removeClass("timeline-frames-pulling");
    };
  }, [player, isCurrentVideo]);
}

/**
 * Stops Video.js's scrub, as if the pointer had been let go, without it playing the video (as it would if it was playing
 * when the scrub started), and puts the video back at `time`, where it was when the press started. Its listeners for the
 * pointer moving and being let go go with it, so the rest of the drag doesn't scrub. The bar's knob, which follows the
 * pointer, is swapped for one where the video is until it's let go (`timeline-frames-pulling`)
 */
function endScrub(player: VideoJsPlayer, time: number) {
  const progress = player.getChild("ControlBar")?.getChild("ProgressControl") as
    | (ReturnType<VideoJsPlayer["getChild"]> & { removeListenersAddedOnMousedownAndTouchstart?: () => void })
    | undefined;
  const seekBar = progress?.getChild("SeekBar") as
    | { videoWasPlaying?: boolean; handleMouseUp?: () => void }
    | undefined;
  if (seekBar) {
    seekBar.videoWasPlaying = false;
    seekBar.handleMouseUp?.();
  }
  progress?.removeListenersAddedOnMousedownAndTouchstart?.();
  // A finger that went straight up hadn't started a scrub, which would have paused it (see useProgressBarTouch)
  player.pause();
  player.currentTime(time);
  player.addClass("timeline-frames-pulling");
}
