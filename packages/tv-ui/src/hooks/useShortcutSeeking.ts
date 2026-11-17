import React, { useEffect } from "react";
import { type VideoJsPlayer } from "video.js";
import { useLatest } from "react-use";
import { holdDelay, analogSeekSpeed, toDiscreteSeekSpeed, stashSeekIntervals } from "../helpers/seek-speed";
import { type Seeking } from "./useSeeking";
import { onAnalogSeek, onShortcut } from "../helpers/shortcut-actions/input";
import { useGlobalState } from "../store/globalState";

/** The feed overview's thumbnails take the seek and play keys while they're showing, to move between them */
const feedOverviewOpen = () => useGlobalState.getState().thumbnailPanel?.kind === "feed";

/** How long a seek key has to be held before it seeks rather than skips */
const keyHoldDelay = 300;

/** The jump actions of Stash's amounts, and which way and how far they jump */
const JUMP_ACTION_DETAILS = {
  "seek-backwards-short": [-1, "short"],
  "seek-forwards-short": [1, "short"],
  "seek-backwards-long": [-1, "long"],
  "seek-forwards-long": [1, "long"],
} as const;
const JUMP_ACTIONS = Object.keys(JUMP_ACTION_DETAILS) as (keyof typeof JUMP_ACTION_DETAILS)[];

/**
 * The current slide's playback shortcuts (← → ↑ ↓ and Space by default, or a gamepad's controls for them): tapping a
 * seek key skips back or forwards, holding one seeks at 2x either way, and the faster/slower keys change the speed
 * while one's held (by a step, or by one for each repeat while held). The play/pause key plays/pauses. In forced
 * landscape the arrows are turned with the screen (see `matchShortcut`).
 *
 * With "Use Stash Seek Intervals" on, tapping a seek key jumps 10 seconds rather than an amount from the video's length,
 * and the short/long jump keys (Shift/Ctrl/Alt with the arrows by default) jump 5 and 60 seconds, as Stash's own player
 * does. With it off those keys are left alone.
 *
 * A gamepad stick or trigger bound to seeking seeks at a speed set by how far it's pushed or pressed, or skips if it's
 * only flicked.
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 * @see docs/gamepad.md § "Analog seeking"
 */
export function useShortcutSeeking(options: {
  isCurrentVideo: boolean,
  useStashSeekIntervals: boolean,
  playerRef: React.RefObject<VideoJsPlayer | null>,
  seeking: Seeking,
  /** Jumps forwards, by the given number of seconds or else an amount from the video's length */
  seekForwards: (seconds?: number) => void,
  /** Jumps backwards, by the given number of seconds or else an amount from the video's length */
  seekBackwards: (seconds?: number) => void,
}) {
  const { isCurrentVideo } = options;
  // The listeners read the latest options rather than the ones from when they were added
  const latest = useLatest(options);

  useEffect(() => {
    if (!isCurrentVideo) return;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    // The speed of a held key's seek, while there is one
    let speed: number | null = null;

    const stopPress = onShortcut("press", (trigger) => {
      if (feedOverviewOpen()) return;
      const { seeking, playerRef } = latest.current;
      const seekAction = trigger.match(["seek-backwards", "seek-forwards"]);
      const jumpAction = trigger.match(JUMP_ACTIONS);
      const speedAction = speed !== null ? trigger.match(["seek-faster", "seek-slower"]) : null;
      if (seekAction) {
        if (!trigger.repeat) {
          clearTimeout(holdTimer);
          const direction = seekAction === "seek-forwards" ? 1 : -1;
          holdTimer = setTimeout(() => {
            holdTimer = undefined;
            speed = 2 * direction;
            seeking.seek(speed);
          }, keyHoldDelay);
        }
        trigger.handled();
      } else if (jumpAction) {
        // Left to the player's own hotkeys (which jump by Stash's amounts too, when it has focus) unless it's ours
        if (!latest.current.useStashSeekIntervals) return;
        const [direction, size] = JUMP_ACTION_DETAILS[jumpAction];
        const seconds = stashSeekIntervals[size];
        if (direction === 1) latest.current.seekForwards(seconds);
        else latest.current.seekBackwards(seconds);
        trigger.handled();
      } else if (speedAction && speed !== null) {
        const faster = speedAction === "seek-faster";
        speed = trigger.repeat
          ? speed + (faster ? 1 : -1)
          : toDiscreteSeekSpeed(speed)[faster ? "faster" : "slower"];
        seeking.seek(speed);
        trigger.handled();
      } else if (trigger.match(["play-pause"])) {
        // Video.js doesn't seem to play with the space bar when playing for the first time
        if (playerRef.current?.paused()) playerRef.current.play();
        else playerRef.current?.pause();
        trigger.handled();
      }
    }, { capture: true });

    const stopRelease = onShortcut("release", (trigger) => {
      const seekAction = trigger.match(["seek-backwards", "seek-forwards"]);
      if (!seekAction) return;
      const { seeking, seekBackwards, seekForwards, useStashSeekIntervals } = latest.current;
      if (holdTimer) {
        // Released before it was held: a skip
        clearTimeout(holdTimer);
        holdTimer = undefined;
        const seconds = useStashSeekIntervals ? stashSeekIntervals.default : undefined;
        if (seekAction === "seek-forwards") seekForwards(seconds);
        else seekBackwards(seconds);
      } else if (speed !== null) {
        speed = null;
        seeking.seek(null);
      } else {
        // The release of a key that was pressed for a short/long jump, which has already jumped
        return;
      }
      trigger.handled();
    }, { capture: true });

    // A stick or trigger: flicked (let go of before the hold delay) it skips, like a tap; held, its speed follows it
    let analogTimer: ReturnType<typeof setTimeout> | undefined;
    let analogValue = 0;
    let analogSeeking = false;
    const seekAtAnalog = () => {
      const { seeking, playerRef } = latest.current;
      seeking.seek(analogSeekSpeed(analogValue, playerRef.current?.duration() || Infinity));
    };
    const stopAnalog = onAnalogSeek((value) => {
      const { seeking, seekBackwards, seekForwards } = latest.current;
      if (value === 0) {
        if (analogTimer) {
          clearTimeout(analogTimer);
          analogTimer = undefined;
          if (analogValue > 0) seekForwards();
          else seekBackwards();
        } else if (analogSeeking) {
          seeking.seek(null);
        }
        analogSeeking = false;
        analogValue = 0;
        return;
      }
      if (feedOverviewOpen() && !analogSeeking && !analogTimer) return;
      analogValue = value;
      if (analogSeeking) {
        seekAtAnalog();
      } else if (!analogTimer) {
        analogTimer = setTimeout(() => {
          analogTimer = undefined;
          analogSeeking = true;
          seekAtAnalog();
        }, holdDelay);
      }
    });

    return () => {
      stopPress();
      stopRelease();
      stopAnalog();
      clearTimeout(holdTimer);
      clearTimeout(analogTimer);
    };
  }, [isCurrentVideo]);
}
