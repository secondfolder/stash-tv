import React, { useEffect } from "react";
import { type VideoJsPlayer } from "video.js";
import { useLatest } from "react-use";
import { clamp } from "../helpers";
import { analogRateIndex, holdDelay } from "../helpers/seek-speed";
import { shortestFixedJump, type JumpDirection } from "../helpers/jump-options";
import { onAnalogSeek, onCloseMenu, onJumpDirection, onShortcut } from "../helpers/shortcut-actions/input";
import { stickPressThreshold, stickReleaseThreshold } from "../helpers/gamepad/reader";
import { useFeedback } from "../components/FeedbackOverlay";
import { useGlobalState } from "../store/globalState";
import { useJumpMenuState, type JumpList } from "../store/jumpMenuState";
import { jumpFeedback, type Jumps } from "./useJumps";
import { type Seeking } from "./useSeeking";

/** The feed overview's thumbnails take the seek and play keys while they're showing, to move between them */
const feedOverviewOpen = () => useGlobalState.getState().thumbnailPanel?.kind === "feed";

/** How long a seek key has to be held before it seeks rather than skips */
const keyHoldDelay = 300;
/** The rate it seeks at then */
const heldSeekRate = 2;
/** How long after letting go of a seek key the other can be pressed to carry on at the same speed the other way */
const switchDirectionDelay = 250;

/** How long the jump list stays open after the gamepad's stick or d-pad that opened it is let go of, for more */
const leftOpenTime = 2000;

const directionOf = (action: "seek-backwards" | "seek-forwards"): JumpDirection =>
  action === "seek-forwards" ? "forwards" : "backwards";

/**
 * The current slide's playback shortcuts (← → ↑ ↓, Shift and Space by default, or a gamepad's controls for them):
 * - tapping a seek key skips back or forwards, and holding one seeks at 2x either way
 * - the faster/slower keys while one's held choose its speed, from a list shown while it's held
 * - holding the jump list's or skim list's key shows that list: the next/previous keys choose from it, and the seek keys
 *   jump that far or skim that fast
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
 * @see docs/video-player.md § "The jump and skim lists"
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 * @see docs/gamepad.md § "Analog seeking"
 * @see docs/gamepad.md § "Jumping with a stick or the d-pad"
 */
export function useShortcutSeeking(options: {
  mediaItemId: string,
  isCurrentVideo: boolean,
  playerRef: React.RefObject<VideoJsPlayer | null>,
  jumps: Jumps,
  seeking: Seeking,
}) {
  const { isCurrentVideo } = options;
  // The listeners read the latest options rather than the ones from when they were added
  const latest = useLatest(options);

  useEffect(() => {
    if (!isCurrentVideo) return;
    const { mediaItemId } = latest.current;

    /** The way of the seek key held down, if one is */
    let heldDirection: JumpDirection | null = null;
    /** Until it's been held long enough to seek */
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    /** After it's let go of, until it's too late to switch direction */
    let switchTimer: ReturnType<typeof setTimeout> | undefined;
    /** Whether the jump list's key is held, to go back to it from the skim list */
    let jumpListHeld = false;

    const getList = () => useJumpMenuState.getState().list;
    const setList = (list: JumpList | null) => useJumpMenuState.setState({ list });
    const updateList = (changes: { selected?: number, heldDirection?: JumpDirection | null }) => {
      const list = getList();
      if (list) setList({ ...list, ...changes });
    };

    function seekAt(rate: number, direction: JumpDirection) {
      latest.current.seeking.seek(direction === "forwards" ? rate : -rate);
    }

    function clearTimers() {
      clearTimeout(holdTimer);
      clearTimeout(switchTimer);
      holdTimer = undefined;
      switchTimer = undefined;
    }

    /** Stop whatever a seek key's doing, and whichever list's open */
    function stop() {
      clearTimers();
      heldDirection = null;
      // (Nothing if it isn't seeking)
      latest.current.seeking.end();
      if (getList()) setList(null);
    }

    function openJumpList({ leftOpen = false } = {}) {
      const jumps = latest.current.jumps.options();
      const selected = jumps.findIndex((jump) => jump.kind === "time" && jump.seconds === shortestFixedJump);
      setList({ mediaItemId, kind: "jump", jumps, selected, heldDirection, leftOpen });
    }

    function openSkimList() {
      const rates = latest.current.jumps.rates();
      // Starting on the slowest
      if (rates.length) setList({ mediaItemId, kind: "skim", rates, selected: rates.length - 1, heldDirection, leftOpen: false });
    }

    /** Move the selection of the list that's open, skimming at the new rate if it's being used */
    function choose(step: 1 | -1) {
      const list = getList();
      if (!list) return;
      const last = (list.kind === "jump" ? list.jumps : list.rates).length - 1;
      const selected = clamp(0, list.selected + step, last);
      updateList({ selected });
      if (list.kind !== "jump" && heldDirection && latest.current.seeking.isSeeking()) seekAt(list.rates[selected], heldDirection);
    }

    /** A seek key pressed while the jump or skim list's open */
    function useSelected(direction: JumpDirection) {
      const list = getList();
      if (!list) return;
      heldDirection = direction;
      updateList({ heldDirection });
      if (list.kind !== "jump") {
        seekAt(list.rates[list.selected], direction);
        return;
      }
      const { jumps } = latest.current;
      const jump = list.jumps[list.selected];
      const { name } = jumps.target(jump, direction);
      jumps.jump(jump, direction);
      useFeedback.getState().setFeedback(jumpFeedback(jump, direction, name));
    }

    /** A seek key let go of while the jump or skim list's open */
    function stopUsingSelected(direction: JumpDirection) {
      // The other one's been pressed since
      if (heldDirection !== direction) return;
      heldDirection = null;
      latest.current.seeking.end();
      updateList({ heldDirection });
    }

    /** Whether the list that's open is one with a key of its own, which the seek keys use */
    const heldListOpen = () => getList() !== null && getList()?.kind !== "speed";

    /** A faster/slower key pressed while a seek key's held: open the list of speeds, or choose from it */
    function changeSpeed(step: 1 | -1, direction: JumpDirection) {
      clearTimers();
      if (getList()?.kind !== "speed") {
        // 1x is only here: going back to normal speed while holding
        const rates = [...latest.current.jumps.rates(), 1];
        // Before it's started seeking too, as if it had
        const selected = rates.indexOf(heldSeekRate);
        setList({ mediaItemId, kind: "speed", rates, selected: Math.max(0, selected), heldDirection, leftOpen: false });
        // `choose()` only seeks if it's seeking already
        seekAt(heldSeekRate, direction);
      }
      choose(step);
    }

    function pressSeek(direction: JumpDirection) {
      clearTimers();
      heldDirection = direction;
      const list = getList();
      if (list?.kind === "speed") {
        // Pressed before letting go of the other, or just after: the other way at the same speed
        updateList({ heldDirection });
        seekAt(list.rates[list.selected], direction);
        return;
      }
      holdTimer = setTimeout(() => {
        holdTimer = undefined;
        seekAt(heldSeekRate, direction);
      }, keyHoldDelay);
    }

    function releaseSeek(direction: JumpDirection) {
      if (heldDirection !== direction) return;
      heldDirection = null;
      if (holdTimer) {
        // Released before it was held: a skip
        clearTimers();
        latest.current.jumps.skip(direction);
      } else if (getList()?.kind === "speed") {
        switchTimer = setTimeout(stop, switchDirectionDelay);
      } else {
        latest.current.seeking.end();
      }
    }

    const stopPress = onShortcut("press", (trigger) => {
      if (feedOverviewOpen()) return;
      const heldList = trigger.match(["jump-list", "skim-list"]);
      if (heldList) {
        trigger.handled();
        // A seek key held for its own list, or about to be, carries on with that
        if (trigger.repeat || (heldDirection && !heldListOpen())) return;
        // On a keyboard the skim list's key only opens it with the jump list's held, which may have gone down last: then
        // this is the only press for either
        if (heldList === "jump-list" || trigger.source === "keyboard") jumpListHeld = true;
        latest.current.seeking.end();
        if (heldList === "jump-list") openJumpList();
        else openSkimList();
        return;
      }

      const seekAction = trigger.match(["seek-backwards", "seek-forwards"]);
      // Up or down any list that's open. The faster and slower keys are those too, for a gamepad control that's one of
      // them while a seek control's held
      const step = trigger.match(["previous", "seek-faster"]) ? -1 : trigger.match(["next", "seek-slower"]) ? 1 : null;
      const isSpeedKey = trigger.match(["seek-faster", "seek-slower"]) !== null;
      if (seekAction) {
        const direction = directionOf(seekAction);
        if (!trigger.repeat) {
          if (heldListOpen()) useSelected(direction);
          else pressSeek(direction);
        }
        trigger.handled();
      } else if (step && heldListOpen()) {
        choose(step);
        trigger.handled();
      } else if (step && heldDirection && (isSpeedKey || getList())) {
        changeSpeed(step, heldDirection);
        trigger.handled();
      } else if (trigger.match(["play-pause"])) {
        const { playerRef } = latest.current;
        // Video.js doesn't seem to play with the space bar when playing for the first time
        if (playerRef.current?.paused()) playerRef.current.play();
        else playerRef.current?.pause();
        trigger.handled();
      } else if (trigger.source === "keyboard" && heldListOpen() && !trigger.repeat) {
        // The modifier's being held for something else, like typing `?`
        stop();
      }
    }, { capture: true });

    const stopRelease = onShortcut("release", (trigger) => {
      const heldList = trigger.match(["skim-list", "jump-list"]);
      if (heldList) {
        if (heldList === "jump-list") jumpListHeld = false;
        if (!heldListOpen()) return;
        // Letting go of the skim list's key goes back to the jump list, if that's still held
        const backToJumpList = heldList === "skim-list" && jumpListHeld;
        stop();
        if (backToJumpList) openJumpList();
        trigger.handled();
        return;
      }
      const seekAction = trigger.match(["seek-backwards", "seek-forwards"]);
      if (!seekAction) return;
      if (heldListOpen()) stopUsingSelected(directionOf(seekAction));
      else releaseSeek(directionOf(seekAction));
      trigger.handled();
    }, { capture: true });

    // Keys let go of while the page doesn't have focus never send their release
    const handleBlur = () => {
      jumpListHeld = false;
      stop();
    };
    window.addEventListener("blur", handleBlur);

    // A stick or trigger: flicked (let go of before the hold delay) it skips, like a tap; held, its speed follows it
    let analogTimer: ReturnType<typeof setTimeout> | undefined;
    let analogValue = 0;
    let analogSeeking = false;
    /** While a list's open it's used as a seek key instead: whether it's been pushed since then, and the way it's pressed */
    let analogUsedList = false;
    let analogPressed: JumpDirection | null = null;
    /** The rate it's seeking at, by its index in those offered */
    let analogRate: number | null = null;
    const seekAtAnalog = () => {
      const rates = latest.current.jumps.rates();
      analogRate = analogRateIndex(analogRate, Math.abs(analogValue), rates.length);
      if (analogRate !== null) seekAt(rates[analogRate], analogValue > 0 ? "forwards" : "backwards");
    };
    const pressAnalog = (value: number) => {
      const direction = value > 0 ? "forwards" : "backwards";
      if (analogPressed && (analogPressed !== direction || Math.abs(value) < stickReleaseThreshold)) {
        if (heldListOpen()) stopUsingSelected(analogPressed);
        analogPressed = null;
      }
      if (!analogPressed && heldListOpen() && Math.abs(value) >= stickPressThreshold) {
        analogPressed = direction;
        useSelected(direction);
      }
    };
    const stopAnalog = onAnalogSeek((value) => {
      if (analogUsedList || (heldListOpen() && !analogSeeking && !analogTimer)) {
        // Until it's let go of, even if the list's gone by then
        analogUsedList = value !== 0;
        pressAnalog(value);
        return;
      }
      if (value === 0) {
        if (analogTimer) {
          clearTimeout(analogTimer);
          analogTimer = undefined;
          latest.current.jumps.skip(analogValue > 0 ? "forwards" : "backwards");
        } else if (analogSeeking) {
          latest.current.seeking.end();
        }
        analogSeeking = false;
        analogValue = 0;
        analogRate = null;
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

    let leftOpenTimer: ReturnType<typeof setTimeout> | undefined;
    const closeLeftOpen = () => {
      if (getList()?.leftOpen) stop();
    };
    const stopJumpDirection = onJumpDirection(({ direction, pressed }) => {
      const way = direction === "left" ? "backwards" : direction === "right" ? "forwards" : null;
      if (!pressed) {
        if (way && heldListOpen()) stopUsingSelected(way);
        clearTimeout(leftOpenTimer);
        leftOpenTimer = setTimeout(closeLeftOpen, leftOpenTime);
        return;
      }
      if (useGlobalState.getState().thumbnailPanel) return;
      if (!heldListOpen()) {
        // Something else is seeking, or about to
        if (heldDirection || latest.current.seeking.isSeeking()) return;
        openJumpList({ leftOpen: true });
      }
      clearTimeout(leftOpenTimer);
      if (way) useSelected(way);
      else choose(direction === "up" ? -1 : 1);
    });
    const stopCloseMenu = onCloseMenu(closeLeftOpen);

    return () => {
      stopPress();
      stopRelease();
      stopAnalog();
      stopJumpDirection();
      stopCloseMenu();
      window.removeEventListener("blur", handleBlur);
      clearTimers();
      clearTimeout(analogTimer);
      clearTimeout(leftOpenTimer);
      // (Its seek ends itself: see useSeeking)
      if (getList()?.mediaItemId === mediaItemId) setList(null);
    };
  }, [isCurrentVideo]);
}
