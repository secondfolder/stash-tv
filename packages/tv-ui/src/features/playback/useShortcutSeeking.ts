import { useEffect, useMemo } from "react";
import { useLatest } from "react-use";
import { useGlobalState } from "../../base/globalState";
import type { JumpDirection } from "../../shared/helpers/jump-options";
import {
  onAnalogSeek,
  onCloseMenu,
  onJumpDirection,
  onShortcut,
  type ShortcutTrigger,
} from "../input/shortcut-actions/input";
import {
  initialShortcutSeekingState,
  keptListFor,
  shortcutSeeking,
  type SeekingKeys,
  type ShortcutSeekingEffect,
  type ShortcutSeekingEvent,
  type ShortcutSeekingTimer,
} from "./shortcut-seeking";
import type { JumpListDemo } from "../../base/gestureDemos";
import { useJumpListState, type JumpList } from "../../shared/state/jumpListState";
import { createJumpListDemo } from "./jump-list-demo";
import { jumpWithFeedback, type Jumps } from "./useJumps";
import { useGetPlayer, usePlayer } from "../../shared/hooks/usePlayer";
import type { Seeking } from "./useSeeking";

const getList = () => useJumpListState.getState().list;
const setList = (list: JumpList | null) => {
  if (list !== getList()) useJumpListState.setState({ list });
};

/**
 * The current slide's playback shortcuts (← → ↑ ↓, Shift and Space by default, or a gamepad's controls for them):
 * - tapping a seek key skips back or forwards, and holding one seeks at 2x either way
 * - the faster/slower keys while one's held choose its speed, from a list shown while it's held
 * - holding the jump list's or skim list's key shows that list: the increase/decrease keys (or next/previous) choose from
 *   it, and the seek keys jump that far or skim that fast
 * - double tapping the jump list's key keeps it open, until it's double tapped again or closed with its button. Tapping the
 *   skim list's key then switches between the two, and holding it shows the skim list for as long
 * - the play/pause key plays/pauses
 *
 * With the page rotated the arrows are turned with the screen (see `matchShortcut`).
 *
 * A gamepad stick or trigger bound to seeking seeks at one of the video's rates, faster the further it's pushed or pressed, or skips if it's
 * only flicked. While a list's open it's a seek key.
 *
 * A stick or d-pad used as a whole for jumping works the jump list on its own: any way it's pushed opens it, up and down
 * choose, and left and right jump.
 *
 * Returns how the guide shows the lists.
 *
 * What each of them does is worked out by `shortcutSeeking()`. This gives it what's happened and does what it says.
 *
 * @see docs/video-player.md § "The jump and skim lists"
 * @see docs/video-player.md § "How the shortcuts that seek work"
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 * @see docs/gamepad.md § "Analog seeking"
 * @see docs/gamepad.md § "Jumping with a stick or the d-pad"
 */
export function useShortcutSeeking(options: {
  mediaItemId: string;
  isCurrentVideo: boolean;
  jumps: Jumps;
  seeking: Seeking;
}): JumpListDemo {
  const { isCurrentVideo } = options;
  const player = usePlayer();
  const getPlayer = useGetPlayer();
  // The listeners read the latest options rather than the ones from when they were added
  const latest = useLatest(options);
  const demo = useMemo(() => createJumpListDemo(() => latest.current), []);

  useEffect(() => {
    if (!isCurrentVideo) return;
    const { mediaItemId } = latest.current;
    let state = initialShortcutSeekingState;
    const timers = new Map<ShortcutSeekingTimer, ReturnType<typeof setTimeout>>();

    /** Returns whether a press or release was for this */
    function send(event: ShortcutSeekingEvent): boolean {
      const { jumps, seeking } = latest.current;
      const { thumbnailPanel } = useGlobalState.getState();
      const result = shortcutSeeking(
        // Other things (a stick skimming, the next slide) can change the list too
        { ...state, list: getList() },
        event,
        {
          now: performance.now(),
          mediaItemId,
          jumps,
          isSeeking: seeking.isSeeking(),
          thumbnailPanel: thumbnailPanel?.kind ?? null,
        },
      );
      state = result.state;
      setList(state.list);
      for (const effect of result.effects) carryOut(effect);
      return result.handled;
    }

    function carryOut(effect: ShortcutSeekingEffect) {
      const { jumps, seeking } = latest.current;
      switch (effect.type) {
        case "seek":
          seeking.seek(effect.rate);
          break;
        case "stop-seeking":
          seeking.end();
          break;
        case "skip":
          jumps.skip(effect.direction);
          break;
        case "jump":
          jumpWithFeedback(jumps, effect.jump, effect.direction);
          break;
        case "toggle-play": {
          const player = getPlayer();
          // Video.js doesn't seem to play with the space bar when playing for the first time
          if (player?.paused()) player.play();
          else player?.pause();
          break;
        }
        case "start-timer":
          clearTimeout(timers.get(effect.timer));
          timers.set(
            effect.timer,
            setTimeout(() => send({ type: "timer", timer: effect.timer }), effect.ms),
          );
          break;
        case "stop-timer":
          clearTimeout(timers.get(effect.timer));
          break;
      }
    }

    // In the capture phase, so they can be stopped before reaching the video player
    const listeners = [
      onShortcut(
        "press",
        (trigger) => {
          // The guide's list isn't one for the user's keys to use
          demo.close();
          const { repeat, source } = trigger;
          if (send({ type: "press", keys: seekingKeys(trigger), repeat, source })) trigger.handled();
        },
        { capture: true },
      ),
      onShortcut(
        "release",
        (trigger) => {
          if (send({ type: "release", keys: releasedKeys(trigger) })) trigger.handled();
        },
        { capture: true },
      ),
      onAnalogSeek((value) => send({ type: "stick", value })),
      onJumpDirection(({ direction, pressed }) => send({ type: "jump-direction", direction, pressed })),
      onCloseMenu(() => send({ type: "close-menu" })),
    ];
    const handleBlur = () => send({ type: "blur" });
    window.addEventListener("blur", handleBlur);

    return () => {
      for (const stopListening of listeners) stopListening();
      window.removeEventListener("blur", handleBlur);
      for (const timer of timers.values()) clearTimeout(timer);
      // (Its seek ends itself: see useSeeking)
      const list = getList();
      // One that's kept open is taken on by the next slide
      if (list?.mediaItemId === mediaItemId && !list.keptOpen) setList(null);
    };
  }, [isCurrentVideo, demo]);

  // What a list kept open offers depends on the video: the slide's, and what's playing in it (a marker's whole scene)
  useEffect(() => {
    if (!isCurrentVideo) return;
    const update = () => {
      const list = getList();
      if (list?.keptOpen) setList(keptListFor(list, latest.current.jumps, latest.current.mediaItemId));
    };
    update();
    if (!player) return;
    player.on("durationchange", update);
    return () => {
      if (!player.isDisposed()) player.off("durationchange", update);
    };
  }, [isCurrentVideo, player]);

  return demo;
}

function seekDirection(trigger: ShortcutTrigger): JumpDirection | null {
  const action = trigger.match(["seek-backwards", "seek-forwards"]);
  return action && (action === "seek-forwards" ? "forwards" : "backwards");
}

/** What a press is for, of what matters here */
function seekingKeys(trigger: ShortcutTrigger): SeekingKeys {
  const playPause = trigger.match(["play-pause"]) !== null;
  return {
    list: trigger.match(["jump-list", "skim-list"]),
    seek: seekDirection(trigger),
    // The faster and slower keys go up and down any list too, for a gamepad control that's one of them while a seek
    // control's held
    step: trigger.match(["list-increase", "previous", "seek-faster"])
      ? -1
      : trigger.match(["list-decrease", "next", "seek-slower"])
        ? 1
        : null,
    isSpeedKey: trigger.match(["seek-faster", "seek-slower"]) !== null,
    playPause,
    // A gamepad has no Enter, so its play/pause control presses the button instead
    pressesButton: trigger.isEnter || (trigger.source === "gamepad" && playPause),
  };
}

/** What a release is for. Both lists' keys let go of at once is the skim list's, which was held on top of the other */
const releasedKeys = (trigger: ShortcutTrigger) => ({
  list: trigger.match(["skim-list", "jump-list"]),
  seek: seekDirection(trigger),
});
