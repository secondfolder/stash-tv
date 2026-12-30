import React, { useEffect, useMemo } from "react";
import type { VideoJsPlayer } from "video.js";
import { useLatest } from "react-use";
import { clamp } from "../helpers";
import { analogRateIndex, holdDelay } from "../helpers/seek-speed";
import { shortestFixedJump, type JumpDirection } from "../helpers/jump-options";
import { onAnalogSeek, onCloseMenu, onJumpDirection, onShortcut } from "../helpers/shortcut-actions/input";
import { stickPressThreshold, stickReleaseThreshold } from "../helpers/gamepad/reader";
import type { JumpListDemo } from "../store/gestureDemos";
import { useGlobalState } from "../store/globalState";
import { isCloseSelected, optionCount, useJumpListState, type JumpList } from "../store/jumpListState";
import { jumpWithFeedback, type Jumps } from "./useJumps";
import type { Seeking } from "./useSeeking";

/** The feed overview's thumbnails take the seek and play keys while they're showing, to move between them */
const feedOverviewOpen = () => useGlobalState.getState().thumbnailPanel?.kind === "feed";

/** How long a seek key has to be held before it seeks rather than skips */
const keyHoldDelay = 300;
/** The rate it seeks at then */
const heldSeekRate = 2;
/** How long after letting go of a seek key the other can be pressed to carry on at the same speed the other way */
const switchDirectionDelay = 250;

/**
 * How soon after the jump list's key is pressed it has to be pressed again to be a double tap. The list also shows for at
 * least this long, so it doesn't flash off and on again between the taps.
 */
const doubleTapTime = 400;

/** How long the jump list stays open after the gamepad's stick or d-pad that opened it is let go of, for more */
const leftOpenTime = 2000;

const directionOf = (action: "seek-backwards" | "seek-forwards"): JumpDirection =>
  action === "seek-forwards" ? "forwards" : "backwards";

const getList = () => useJumpListState.getState().list;
const setList = (list: JumpList | null) => useJumpListState.setState({ list });

type ListOptions = Pick<JumpList, "mediaItemId" | "heldDirection" | "leftOpen" | "keptOpen">;

/** The list of what the video can jump by, on the shortest fixed jump */
function jumpList(jumps: Jumps, options: ListOptions): JumpList {
  const offered = jumps.options();
  const selected = offered.findIndex((jump) => jump.kind === "time" && jump.seconds === shortestFixedJump);
  return { ...options, kind: "jump", jumps: offered, selected };
}

/** The list of rates the video can be skimmed at, on the slowest, or null if it's too short for any */
function skimList(jumps: Jumps, options: ListOptions): JumpList | null {
  const rates = jumps.rates();
  return rates.length ? { ...options, kind: "skim", rates, selected: rates.length - 1 } : null;
}

/** Give a list kept open what the video now playing offers, with the same option selected if it's still there */
function updateKeptList(jumps: Jumps, mediaItemId: string) {
  const list = getList();
  if (!list?.keptOpen) return;
  const options = { ...list, mediaItemId, heldDirection: list.mediaItemId === mediaItemId ? list.heldDirection : null };
  const updated = (list.kind === "skim" && skimList(jumps, options)) || jumpList(jumps, options);
  let selected = -1;
  if (isCloseSelected(list)) selected = optionCount(updated);
  else if (list.kind === "jump" && updated.kind === "jump") {
    selected = updated.jumps.findIndex(({ id }) => id === list.jumps[list.selected].id);
  } else if (list.kind !== "jump" && updated.kind !== "jump")
    selected = updated.rates.indexOf(list.rates[list.selected]);
  setList(selected === -1 ? updated : { ...updated, selected });
}

const skimAt = (seeking: Seeking, rate: number, direction: JumpDirection) =>
  seeking.seek(direction === "forwards" ? rate : -rate);

/** The guide's way to show the lists. The list it has open is only the guide's until anything else changes it */
function createDemo(getSlide: () => { mediaItemId: string; jumps: Jumps; seeking: Seeking }): JumpListDemo {
  let shown: JumpList | null = null;
  // Whether it's the guide that's seeking, rather than the user
  let skimming = false;
  const stopSkimming = () => {
    if (skimming) getSlide().seeking.end();
    skimming = false;
  };
  const show = (list: JumpList | null) => {
    shown = list;
    setList(list);
  };
  const getShown = () => (shown && getList() === shown ? shown : null);
  return {
    open(kind) {
      const { mediaItemId, jumps } = getSlide();
      const options = { mediaItemId, heldDirection: null, leftOpen: false, keptOpen: false };
      const list = kind === "skim" ? skimList(jumps, options) : jumpList(jumps, options);
      if (list) show(list);
      return list !== null;
    },
    choose(step) {
      const list = getShown();
      if (list) show({ ...list, selected: clamp(0, list.selected + step, optionCount(list) - 1) });
    },
    use(heldDirection, { still } = { still: false }) {
      stopSkimming();
      const list = getShown();
      if (!list) return;
      show({ ...list, heldDirection });
      if (!heldDirection || still) return;
      const { jumps, seeking } = getSlide();
      if (list.kind === "jump") {
        jumpWithFeedback(jumps, list.jumps[list.selected], heldDirection);
      } else {
        skimming = true;
        skimAt(seeking, list.rates[list.selected], heldDirection);
      }
    },
    close() {
      stopSkimming();
      if (getShown()) show(null);
    },
  };
}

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
 * @see docs/video-player.md § "The jump and skim lists"
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 * @see docs/gamepad.md § "Analog seeking"
 * @see docs/gamepad.md § "Jumping with a stick or the d-pad"
 */
export function useShortcutSeeking(options: {
  mediaItemId: string;
  isCurrentVideo: boolean;
  playerRef: React.RefObject<VideoJsPlayer | null>;
  playerReady: boolean;
  jumps: Jumps;
  seeking: Seeking;
}): JumpListDemo {
  const { isCurrentVideo, playerReady } = options;
  // The listeners read the latest options rather than the ones from when they were added
  const latest = useLatest(options);
  const demo = useMemo(() => createDemo(() => latest.current), []);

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

    /** When the jump list's key was last pressed, if nothing else has been since: again soon enough is a double tap */
    let jumpKeyPressedAt: number | null = null;
    /** When the list that's open was opened */
    let openedAt = 0;
    /** Until a list that's been let go of has been open for long enough to close */
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    /** The skim list's key being held with a list kept open: since when, what it showed before, and if it's been used */
    let skimKeyHold: { since: number; from: JumpList["kind"]; used: boolean } | null = null;
    /** The one of the jump and skim lists not showing while they're kept open, to go back to it as it was */
    let otherKeptList: JumpList | null = null;

    const updateList = (changes: { selected?: number; heldDirection?: JumpDirection | null }) => {
      const list = getList();
      if (list) setList({ ...list, ...changes });
    };

    const seekAt = (rate: number, direction: JumpDirection) => skimAt(latest.current.seeking, rate, direction);

    function clearTimers() {
      clearTimeout(holdTimer);
      clearTimeout(switchTimer);
      holdTimer = undefined;
      switchTimer = undefined;
    }

    /** Stop whatever a seek key's doing, and whichever list's open */
    function stop() {
      clearTimers();
      clearTimeout(closeTimer);
      heldDirection = null;
      // (Nothing if it isn't seeking)
      latest.current.seeking.end();
      if (getList()) setList(null);
    }

    function openJumpList({ leftOpen = false } = {}) {
      setList(jumpList(latest.current.jumps, { mediaItemId, heldDirection, leftOpen, keptOpen: false }));
    }

    function openSkimList() {
      const list = skimList(latest.current.jumps, { mediaItemId, heldDirection, leftOpen: false, keptOpen: false });
      if (list) setList(list);
    }

    /** Close the list that's open now its key's been let go of, once it's been open for long enough */
    function closeSoon() {
      stopUsingList();
      clearTimeout(closeTimer);
      const timeLeft = openedAt + doubleTapTime - performance.now();
      if (timeLeft > 0) closeTimer = setTimeout(stop, timeLeft);
      else stop();
    }

    /** Stop skimming with the list that's open */
    function stopUsingList() {
      if (heldDirection) stopApplyingSelected(heldDirection);
    }

    /** The jump list's key pressed: open its list, or on a double tap keep it open, or close it if it is already */
    function pressJumpKey() {
      const now = performance.now();
      const isDoubleTap = jumpKeyPressedAt !== null && now - jumpKeyPressedAt <= doubleTapTime;
      jumpKeyPressedAt = isDoubleTap ? null : now;
      if (getList()?.keptOpen) {
        if (isDoubleTap) stop();
        return;
      }
      clearTimeout(closeTimer);
      if (!heldListOpen()) openedAt = now;
      latest.current.seeking.end();
      if (!isDoubleTap || getList()?.kind !== "jump") openJumpList();
      if (!isDoubleTap) return;
      otherKeptList = null;
      const list = getList();
      if (list) setList({ ...list, leftOpen: false, keptOpen: true });
    }

    /** Switch between the jump and skim lists while they're kept open, each as it was left */
    function showKeptList(kind: JumpList["kind"]) {
      const list = getList();
      if (!list?.keptOpen || list.kind === kind) return;
      stopUsingList();
      const options = { mediaItemId, heldDirection: null, leftOpen: false, keptOpen: true };
      const next =
        otherKeptList?.kind === kind
          ? otherKeptList
          : kind === "skim"
            ? skimList(latest.current.jumps, options)
            : jumpList(latest.current.jumps, options);
      if (!next) return;
      otherKeptList = { ...list, heldDirection: null };
      setList(next);
      // What the video offers may have changed since it was last shown
      updateKeptList(latest.current.jumps, mediaItemId);
    }

    /** The skim list's key let go of with a list kept open: a tap switches lists, and a hold only did while it lasted */
    function releaseSkimKey() {
      if (!skimKeyHold) return;
      const { since, from, used } = skimKeyHold;
      skimKeyHold = null;
      const wasTapped = !used && performance.now() - since < keyHoldDelay;
      if (!wasTapped) showKeptList(from);
      // (From the jump list it already has, when it was pressed)
      else if (from === "skim") showKeptList("jump");
    }

    /** Move the selection of the list that's open, skimming at the new rate if it's being used */
    function choose(step: 1 | -1) {
      const list = getList();
      if (!list) return;
      // The close button of a list that's kept open is after its options, but not while one's being used
      const last = list.keptOpen && !heldDirection ? optionCount(list) : optionCount(list) - 1;
      const selected = clamp(0, list.selected + step, last);
      updateList({ selected });
      if (list.kind !== "jump" && heldDirection && latest.current.seeking.isSeeking())
        seekAt(list.rates[selected], heldDirection);
    }

    /** A seek key pressed while the jump or skim list's open */
    function applySelected(direction: JumpDirection) {
      const list = getList();
      if (!list || isCloseSelected(list)) return;
      heldDirection = direction;
      updateList({ heldDirection });
      if (list.kind !== "jump") {
        seekAt(list.rates[list.selected], direction);
        return;
      }
      jumpWithFeedback(latest.current.jumps, list.jumps[list.selected], direction);
    }

    /** A seek key let go of while the jump or skim list's open */
    function stopApplyingSelected(direction: JumpDirection) {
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
        setList({
          mediaItemId,
          kind: "speed",
          rates,
          selected: Math.max(0, selected),
          heldDirection,
          leftOpen: false,
          keptOpen: false,
        });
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

    const stopPress = onShortcut(
      "press",
      (trigger) => {
        // The guide's list isn't one for the user's keys to use
        demo.close();
        if (feedOverviewOpen()) return;
        const heldList = trigger.match(["jump-list", "skim-list"]);
        if (!trigger.repeat) {
          // Something else pressed between two taps, or while the skim list's key's held, means they weren't just taps
          if (heldList !== "jump-list") jumpKeyPressedAt = null;
          if (skimKeyHold && heldList !== "skim-list") skimKeyHold.used = true;
        }
        if (heldList) {
          trigger.handled();
          // A seek key held for its own list, or about to be, carries on with that
          if (trigger.repeat || (heldDirection && !heldListOpen())) return;
          // On a keyboard the skim list's key only opens it with the jump list's held, which may have gone down last: then
          // this is the only press for either
          const list = getList();
          if (heldList === "jump-list" || (trigger.source === "keyboard" && !list?.keptOpen)) jumpListHeld = true;
          if (heldList === "jump-list") {
            pressJumpKey();
          } else if (list?.keptOpen) {
            skimKeyHold = { since: performance.now(), from: list.kind, used: false };
            showKeptList("skim");
          } else {
            clearTimeout(closeTimer);
            if (!heldListOpen()) openedAt = performance.now();
            latest.current.seeking.end();
            openSkimList();
          }
          return;
        }

        // A gamepad has no Enter, so its play/pause control presses the button instead
        const list = getList();
        const pressesButton = trigger.isEnter || (trigger.source === "gamepad" && trigger.match(["play-pause"]));
        if (list && isCloseSelected(list) && pressesButton && !trigger.repeat) {
          stop();
          trigger.handled();
          return;
        }

        const seekAction = trigger.match(["seek-backwards", "seek-forwards"]);
        // Up or down any list that's open. The faster and slower keys are those too, for a gamepad control that's one of
        // them while a seek control's held
        const step = trigger.match(["list-increase", "previous", "seek-faster"])
          ? -1
          : trigger.match(["list-decrease", "next", "seek-slower"])
            ? 1
            : null;
        const isSpeedKey = trigger.match(["seek-faster", "seek-slower"]) !== null;
        if (seekAction) {
          const direction = directionOf(seekAction);
          if (!trigger.repeat) {
            if (heldListOpen()) applySelected(direction);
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
        } else if (trigger.source === "keyboard" && heldListOpen() && !getList()?.keptOpen && !trigger.repeat) {
          // The modifier's being held for something else, like typing `?`
          stop();
        }
      },
      { capture: true },
    );

    const stopRelease = onShortcut(
      "release",
      (trigger) => {
        const heldList = trigger.match(["skim-list", "jump-list"]);
        if (heldList) {
          if (heldList === "jump-list") jumpListHeld = false;
          else releaseSkimKey();
          if (!heldListOpen()) return;
          if (getList()?.keptOpen) {
            trigger.handled();
            return;
          }
          // Letting go of the skim list's key goes back to the jump list, if that's still held
          const backToJumpList = heldList === "skim-list" && jumpListHeld;
          if (backToJumpList) {
            stop();
            openJumpList();
          } else {
            closeSoon();
          }
          trigger.handled();
          return;
        }
        const seekAction = trigger.match(["seek-backwards", "seek-forwards"]);
        if (!seekAction) return;
        if (heldListOpen()) stopApplyingSelected(directionOf(seekAction));
        else releaseSeek(directionOf(seekAction));
        trigger.handled();
      },
      { capture: true },
    );

    // Keys let go of while the page doesn't have focus never send their release
    const handleBlur = () => {
      jumpListHeld = false;
      jumpKeyPressedAt = null;
      if (getList()?.keptOpen) {
        stopUsingList();
        if (skimKeyHold) showKeptList(skimKeyHold.from);
      } else {
        stop();
      }
      skimKeyHold = null;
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
        if (heldListOpen()) stopApplyingSelected(analogPressed);
        analogPressed = null;
      }
      if (!analogPressed && heldListOpen() && Math.abs(value) >= stickPressThreshold) {
        analogPressed = direction;
        applySelected(direction);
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
    const closeOpenList = () => {
      if (getList()?.leftOpen || getList()?.keptOpen) stop();
    };
    const stopJumpDirection = onJumpDirection(({ direction, pressed }) => {
      const way = direction === "left" ? "backwards" : direction === "right" ? "forwards" : null;
      if (!pressed) {
        if (way && heldListOpen()) stopApplyingSelected(way);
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
      if (way) applySelected(way);
      else choose(direction === "up" ? -1 : 1);
    });
    const stopCloseMenu = onCloseMenu(closeOpenList);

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
      clearTimeout(closeTimer);
      // (Its seek ends itself: see useSeeking)
      const list = getList();
      // One that's kept open is taken on by the next slide
      if (list?.mediaItemId === mediaItemId && !list.keptOpen) setList(null);
    };
  }, [isCurrentVideo]);

  // What a list kept open offers depends on the video: the slide's, and what's playing in it (a marker's whole scene)
  useEffect(() => {
    if (!isCurrentVideo) return;
    const update = () => updateKeptList(latest.current.jumps, latest.current.mediaItemId);
    update();
    const player = latest.current.playerRef.current;
    if (!player) return;
    player.on("durationchange", update);
    return () => {
      if (!player.isDisposed()) player.off("durationchange", update);
    };
  }, [isCurrentVideo, playerReady]);

  return demo;
}
