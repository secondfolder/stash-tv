import type { Direction } from "../../helpers/gamepad/controls";
import { stickPressThreshold, stickReleaseThreshold } from "../../helpers/gamepad/reader";
import { shortestFixedJump, type JumpDirection, type JumpOption } from "../../shared/helpers/jump-options";
import { analogRateIndex, holdDelay } from "./seek-speed";
import { clamp } from "../../helpers";
import { isCloseSelected, optionCount, type JumpList } from "../../shared/state/jumpListState";

/**
 * What the shortcuts that seek do, as a state machine: `shortcutSeeking()` takes how things are and what's happened, and
 * gives how they are now and what to do about it. It does nothing itself: `useShortcutSeeking()` turns keys, gamepads and
 * timers into its events, and carries out its effects.
 *
 * @see docs/video-player.md § "The jump and skim lists"
 * @see docs/video-player.md § "How the shortcuts that seek work"
 */

/** How long a seek key has to be held before it seeks rather than skips */
const KEY_HOLD_DELAY = 300;
/** The rate it seeks at then */
const HELD_SEEK_RATE = 2;
/** How long after letting go of a seek key the other can be pressed to carry on at the same speed the other way */
const SWITCH_DIRECTION_DELAY = 250;
/**
 * How soon after the jump list's key is pressed it has to be pressed again to be a double tap. The list also shows for at
 * least this long, so it doesn't flash off and on again between the taps.
 */
const DOUBLE_TAP_TIME = 400;
/** How long the jump list stays open after the gamepad's stick or d-pad that opened it is let go of, for more */
const LEFT_OPEN_TIME = 2000;

/* ---------------------------------- State --------------------------------- */

export type ShortcutSeekingState = {
  /** The list that's open, if any */
  list: JumpList | null;
  /** The way of the seek key held down, if one is, by a key or by a stick being one for a list */
  heldDirection: JumpDirection | null;
  /** Whether it's yet to be held long enough to seek: let go of now, it skips */
  holdPending: boolean;
  /** Whether the jump list's key is held, to go back to it from the skim list */
  jumpListHeld: boolean;
  /** When the jump list's key was last pressed, if nothing else has been since: again soon enough is a double tap */
  jumpKeyPressedAt: number | null;
  /** When the list that's open was opened */
  openedAt: number;
  /** The skim list's key being held with a list kept open: since when, what it showed before, and if it's been used */
  skimKeyHold: { since: number; from: JumpList["kind"]; used: boolean } | null;
  /** The one of the jump and skim lists not showing while they're kept open, to go back to it as it was */
  otherKeptList: JumpList | null;
  /** What a stick or trigger bound to seeking is doing */
  stick: StickState;
};

type StickState =
  | { kind: "idle" }
  /** Pushed, but let go of now it's a flick, which skips */
  | { kind: "pending"; value: number }
  /** Seeking at the rate with this index of those the video offers */
  | { kind: "seeking"; rate: number | null }
  /** Used as a seek key, as a list was open, until it's let go of: the way it's pressed, if it's far enough */
  | { kind: "key"; pressed: JumpDirection | null };

export const initialShortcutSeekingState: ShortcutSeekingState = {
  list: null,
  heldDirection: null,
  holdPending: false,
  jumpListHeld: false,
  jumpKeyPressedAt: null,
  openedAt: 0,
  skimKeyHold: null,
  otherKeptList: null,
  stick: { kind: "idle" },
};

/* ---------------------------------- Events -------------------------------- */

export type ShortcutSeekingTimer =
  /** A seek key's been held long enough to seek */
  | "hold"
  /** It's too late to switch direction */
  | "switch-direction"
  /** A list let go of has been open for long enough to close */
  | "close-list"
  /** A list left open by a gamepad has been for long enough */
  | "close-left-open"
  /** A stick's been pushed long enough to seek */
  | "stick-hold";

/** What a press of a key or gamepad control is for: it can be more than one of these */
export type SeekingKeys = {
  list: "jump-list" | "skim-list" | null;
  seek: JumpDirection | null;
  /** Up (-1) or down (1) a list */
  step: -1 | 1 | null;
  /** Whether that's from one of the faster and slower keys, which open the list of speeds */
  isSpeedKey: boolean;
  playPause: boolean;
  /** Whether it presses the button selected in a list */
  pressesButton: boolean;
};

export type ShortcutSeekingEvent =
  | { type: "press"; keys: SeekingKeys; repeat: boolean; source: "keyboard" | "gamepad" }
  | { type: "release"; keys: Pick<SeekingKeys, "list" | "seek"> }
  /** A stick or trigger bound to seeking moved: how far it's pushed, from -1 to 1, or 0 when it's let go of */
  | { type: "stick"; value: number }
  /** A stick or d-pad used as a whole for jumping pushed one way, or let go of */
  | { type: "jump-direction"; direction: Direction; pressed: boolean }
  | { type: "timer"; timer: ShortcutSeekingTimer }
  /** What closes a list left open pressed */
  | { type: "close-menu" }
  /** The page lost focus: keys let go of without it never send their release */
  | { type: "blur" };

/** How things are outside the state machine */
export type ShortcutSeekingContext = {
  now: number;
  mediaItemId: string;
  /** What the video offers */
  jumps: { options(): JumpOption[]; rates(): number[] };
  /** Whether the video's being seeked, by this or anything else */
  isSeeking: boolean;
  thumbnailPanel: "feed" | "timeline" | null;
};

/* --------------------------------- Effects -------------------------------- */

export type ShortcutSeekingEffect =
  /** Seek at a rate, negative for backwards */
  | { type: "seek"; rate: number }
  | { type: "stop-seeking" }
  | { type: "skip"; direction: JumpDirection }
  | { type: "jump"; jump: JumpOption; direction: JumpDirection }
  | { type: "toggle-play" }
  /** Starts a timer, over again if it's going */
  | { type: "start-timer"; timer: ShortcutSeekingTimer; ms: number }
  | { type: "stop-timer"; timer: ShortcutSeekingTimer };

/* ---------------------------------- Lists --------------------------------- */

type ListOptions = Pick<JumpList, "mediaItemId" | "heldDirection" | "leftOpen" | "keptOpen">;
type Offered = ShortcutSeekingContext["jumps"];

/** The list of what the video can jump by, on the shortest fixed jump */
export function jumpList(offered: Offered, options: ListOptions): JumpList {
  const jumps = offered.options();
  const selected = jumps.findIndex((jump) => jump.kind === "time" && jump.seconds === shortestFixedJump);
  return { ...options, kind: "jump", jumps, selected };
}

/** The list of rates the video can be skimmed at, on the slowest, or null if it's too short for any */
export function skimList(offered: Offered, options: ListOptions): JumpList | null {
  const rates = offered.rates();
  return rates.length ? { ...options, kind: "skim", rates, selected: rates.length - 1 } : null;
}

/** A list kept open, with what the video now playing offers, and the same option selected if it's still there */
export function keptListFor(list: JumpList, offered: Offered, mediaItemId: string): JumpList {
  const options = { ...list, mediaItemId, heldDirection: list.mediaItemId === mediaItemId ? list.heldDirection : null };
  const updated = (list.kind === "skim" && skimList(offered, options)) || jumpList(offered, options);
  let selected = -1;
  if (isCloseSelected(list)) selected = optionCount(updated);
  else if (list.kind === "jump" && updated.kind === "jump") {
    selected = updated.jumps.findIndex(({ id }) => id === list.jumps[list.selected].id);
  } else if (list.kind !== "jump" && updated.kind !== "jump")
    selected = updated.rates.indexOf(list.rates[list.selected]);
  return selected === -1 ? updated : { ...updated, selected };
}

/** Whether a list that's open is one with a key of its own, which the seek keys use */
const hasOwnKey = (list: JumpList | null) => list !== null && list.kind !== "speed";

/* --------------------------------- Machine -------------------------------- */

export const signedRate = (rate: number, direction: JumpDirection) => (direction === "forwards" ? rate : -rate);
const directionOf = (value: number): JumpDirection => (value > 0 ? "forwards" : "backwards");

export type ShortcutSeekingResult = {
  state: ShortcutSeekingState;
  effects: ShortcutSeekingEffect[];
  /** Whether a press or release was for this, so nothing else should have it */
  handled: boolean;
};

export function shortcutSeeking(
  before: ShortcutSeekingState,
  event: ShortcutSeekingEvent,
  { now, mediaItemId, jumps, isSeeking, thumbnailPanel }: ShortcutSeekingContext,
): ShortcutSeekingResult {
  /** Changed as the event's worked through, never the state it's a copy of */
  const state = { ...before };
  const effects: ShortcutSeekingEffect[] = [];
  let seeking = isSeeking;

  /* ---- What it can do ---- */

  function seekAt(rate: number, direction: JumpDirection) {
    effects.push({ type: "seek", rate: signedRate(rate, direction) });
    seeking = true;
  }

  function stopSeeking() {
    if (seeking) effects.push({ type: "stop-seeking" });
    seeking = false;
  }

  const startTimer = (timer: ShortcutSeekingTimer, ms: number) => effects.push({ type: "start-timer", timer, ms });
  const stopTimer = (timer: ShortcutSeekingTimer) => effects.push({ type: "stop-timer", timer });

  function stopKeyTimers() {
    state.holdPending = false;
    stopTimer("hold");
    stopTimer("switch-direction");
  }

  /** Stop whatever a seek key's doing, and close whichever list's open */
  function stop() {
    stopKeyTimers();
    stopTimer("close-list");
    state.heldDirection = null;
    stopSeeking();
    state.list = null;
  }

  /* ---- The lists ---- */

  function openList(kind: "jump" | "skim", { leftOpen = false } = {}) {
    const options = { mediaItemId, heldDirection: state.heldDirection, leftOpen, keptOpen: false };
    state.list = kind === "jump" ? jumpList(jumps, options) : (skimList(jumps, options) ?? state.list);
  }

  /** Close the list that's open now its key's been let go of, once it's been open for long enough */
  function closeSoon() {
    stopApplyingSelected();
    const timeLeft = state.openedAt + DOUBLE_TAP_TIME - now;
    if (timeLeft > 0) startTimer("close-list", timeLeft);
    else stop();
  }

  /** The jump list's key pressed: open its list, or on a double tap keep it open, or close it if it is already */
  function pressJumpKey() {
    const isDoubleTap = state.jumpKeyPressedAt !== null && now - state.jumpKeyPressedAt <= DOUBLE_TAP_TIME;
    state.jumpKeyPressedAt = isDoubleTap ? null : now;
    if (state.list?.keptOpen) {
      if (isDoubleTap) stop();
      return;
    }
    stopTimer("close-list");
    if (!hasOwnKey(state.list)) state.openedAt = now;
    stopSeeking();
    if (!isDoubleTap || state.list?.kind !== "jump") openList("jump");
    if (!isDoubleTap || !state.list) return;
    state.otherKeptList = null;
    state.list = { ...state.list, leftOpen: false, keptOpen: true };
  }

  /** The skim list's key pressed: show its list, for as long as it's held if a list's kept open */
  function pressSkimKey() {
    if (state.list?.keptOpen) {
      state.skimKeyHold = { since: now, from: state.list.kind, used: false };
      showKeptList("skim");
      return;
    }
    stopTimer("close-list");
    if (!hasOwnKey(state.list)) state.openedAt = now;
    stopSeeking();
    openList("skim");
  }

  /** The skim list's key let go of with a list kept open: a tap switches lists, and a hold only did while it lasted */
  function releaseSkimKey() {
    if (!state.skimKeyHold) return;
    const { since, from, used } = state.skimKeyHold;
    state.skimKeyHold = null;
    const wasTapped = !used && now - since < KEY_HOLD_DELAY;
    if (!wasTapped) showKeptList(from);
    // (From the jump list it already has, when it was pressed)
    else if (from === "skim") showKeptList("jump");
  }

  /** Switch between the jump and skim lists while they're kept open, each as it was left */
  function showKeptList(kind: JumpList["kind"]) {
    if (!state.list?.keptOpen || state.list.kind === kind) return;
    stopApplyingSelected();
    const options = { mediaItemId, heldDirection: null, leftOpen: false, keptOpen: true };
    const next =
      state.otherKeptList?.kind === kind
        ? state.otherKeptList
        : kind === "skim"
          ? skimList(jumps, options)
          : jumpList(jumps, options);
    if (!next) return;
    state.otherKeptList = { ...state.list, heldDirection: null };
    // What the video offers may have changed since it was last shown
    state.list = keptListFor(next, jumps, mediaItemId);
  }

  /** Move the selection of the list that's open, skimming at the new rate if it's being used */
  function choose(step: 1 | -1) {
    const { list, heldDirection } = state;
    if (!list) return;
    // The close button of a list that's kept open is after its options, but not while one's being used
    const last = list.keptOpen && !heldDirection ? optionCount(list) : optionCount(list) - 1;
    const selected = clamp(0, list.selected + step, last);
    state.list = { ...list, selected };
    if (list.kind !== "jump" && heldDirection && seeking) seekAt(list.rates[selected], heldDirection);
  }

  /** A seek key pressed while the jump or skim list's open */
  function applySelected(direction: JumpDirection) {
    const { list } = state;
    if (!list || isCloseSelected(list)) return;
    state.heldDirection = direction;
    state.list = { ...list, heldDirection: direction };
    if (list.kind === "jump") effects.push({ type: "jump", jump: list.jumps[list.selected], direction });
    else seekAt(list.rates[list.selected], direction);
  }

  /** A seek key (the one held, unless it's said which) let go of while the jump or skim list's open */
  function stopApplyingSelected(direction = state.heldDirection) {
    // (Unless the other one's been pressed since)
    if (!direction || state.heldDirection !== direction) return;
    state.heldDirection = null;
    stopSeeking();
    if (state.list) state.list = { ...state.list, heldDirection: null };
  }

  /* ---- The seek keys, with no list of their own ---- */

  function pressSeek(direction: JumpDirection) {
    stopKeyTimers();
    state.heldDirection = direction;
    if (state.list?.kind === "speed") {
      // Pressed before letting go of the other, or just after: the other way at the same speed
      state.list = { ...state.list, heldDirection: direction };
      seekAt(state.list.rates[state.list.selected], direction);
      return;
    }
    state.holdPending = true;
    startTimer("hold", KEY_HOLD_DELAY);
  }

  function releaseSeek(direction: JumpDirection) {
    if (state.heldDirection !== direction) return;
    state.heldDirection = null;
    if (state.holdPending) {
      stopKeyTimers();
      effects.push({ type: "skip", direction });
    } else if (state.list?.kind === "speed") {
      startTimer("switch-direction", SWITCH_DIRECTION_DELAY);
    } else {
      stopSeeking();
    }
  }

  /** A faster/slower key pressed while a seek key's held: open the list of speeds, or choose from it */
  function changeSpeed(step: 1 | -1, direction: JumpDirection) {
    stopKeyTimers();
    if (state.list?.kind !== "speed") {
      // 1x is only here: going back to normal speed while holding
      const rates = [...jumps.rates(), 1];
      const selected = Math.max(0, rates.indexOf(HELD_SEEK_RATE));
      state.list = {
        mediaItemId,
        kind: "speed",
        rates,
        selected,
        heldDirection: direction,
        leftOpen: false,
        keptOpen: false,
      };
      // Before it's started seeking too, as if it had
      seekAt(HELD_SEEK_RATE, direction);
    }
    choose(step);
  }

  /* ---- Events ---- */

  /** Returns whether the press is for this */
  function press({ keys, repeat, source }: Extract<ShortcutSeekingEvent, { type: "press" }>): boolean {
    if (!repeat) {
      // Something else pressed between two taps, or while the skim list's key's held, means they weren't just taps
      if (keys.list !== "jump-list") state.jumpKeyPressedAt = null;
      if (state.skimKeyHold && keys.list !== "skim-list") state.skimKeyHold = { ...state.skimKeyHold, used: true };
    }
    if (keys.list) {
      // A seek key held for its own list, or about to be, carries on with that
      if (repeat || (state.heldDirection && !hasOwnKey(state.list))) return true;
      // On a keyboard the skim list's key only opens it with the jump list's held, which may have gone down last: then
      // this is the only press for either
      if (keys.list === "jump-list" || (source === "keyboard" && !state.list?.keptOpen)) state.jumpListHeld = true;
      if (keys.list === "jump-list") pressJumpKey();
      else pressSkimKey();
      return true;
    }
    if (state.list && isCloseSelected(state.list) && keys.pressesButton && !repeat) {
      stop();
      return true;
    }
    if (keys.seek) {
      if (repeat) return true;
      if (hasOwnKey(state.list)) applySelected(keys.seek);
      else pressSeek(keys.seek);
      return true;
    }
    if (keys.step && hasOwnKey(state.list)) {
      choose(keys.step);
      return true;
    }
    if (keys.step && state.heldDirection && (keys.isSpeedKey || state.list)) {
      changeSpeed(keys.step, state.heldDirection);
      return true;
    }
    if (keys.playPause) {
      effects.push({ type: "toggle-play" });
      return true;
    }
    // The modifier's being held for something else, like typing `?`
    if (source === "keyboard" && hasOwnKey(state.list) && !state.list?.keptOpen && !repeat) stop();
    return false;
  }

  /** Returns whether the release is for this */
  function release({ keys }: Extract<ShortcutSeekingEvent, { type: "release" }>): boolean {
    if (keys.list) {
      if (keys.list === "jump-list") state.jumpListHeld = false;
      else releaseSkimKey();
      if (!hasOwnKey(state.list)) return false;
      if (state.list?.keptOpen) return true;
      if (keys.list === "skim-list" && state.jumpListHeld) {
        // Back to the jump list, as that's still held
        stop();
        openList("jump");
      } else {
        closeSoon();
      }
      return true;
    }
    if (!keys.seek) return false;
    if (hasOwnKey(state.list)) stopApplyingSelected(keys.seek);
    else releaseSeek(keys.seek);
    return true;
  }

  function seekWithStick(value: number, previousRate: number | null) {
    const rates = jumps.rates();
    const rate = analogRateIndex(previousRate, Math.abs(value), rates.length);
    if (rate !== null) seekAt(rates[rate], directionOf(value));
    state.stick = { kind: "seeking", rate };
  }

  /** The stick's pressed as a seek key once it's pushed far enough, and let go of once it's most of the way back */
  function pressWithStick(value: number, pressedBefore: JumpDirection | null) {
    const direction = directionOf(value);
    let pressed = pressedBefore;
    if (pressed && (pressed !== direction || Math.abs(value) < stickReleaseThreshold)) {
      if (hasOwnKey(state.list)) stopApplyingSelected(pressed);
      pressed = null;
    }
    if (!pressed && hasOwnKey(state.list) && Math.abs(value) >= stickPressThreshold) {
      pressed = direction;
      applySelected(direction);
    }
    // Until it's let go of, even if the list's gone by then
    state.stick = value === 0 ? { kind: "idle" } : { kind: "key", pressed };
  }

  /** A stick or trigger: flicked (let go of before the hold delay) it skips, like a tap; held, its speed follows it */
  function moveStick(value: number) {
    const { stick } = state;
    if (stick.kind === "key") {
      pressWithStick(value, stick.pressed);
    } else if (stick.kind === "idle") {
      if (hasOwnKey(state.list)) {
        pressWithStick(value, null);
      } else if (value !== 0 && thumbnailPanel !== "feed") {
        state.stick = { kind: "pending", value };
        startTimer("stick-hold", holdDelay);
      }
    } else if (value !== 0) {
      if (stick.kind === "seeking") seekWithStick(value, stick.rate);
      else state.stick = { kind: "pending", value };
    } else {
      if (stick.kind === "pending") {
        stopTimer("stick-hold");
        effects.push({ type: "skip", direction: directionOf(stick.value) });
      } else {
        stopSeeking();
      }
      state.stick = { kind: "idle" };
    }
  }

  function jumpDirection({ direction, pressed }: Extract<ShortcutSeekingEvent, { type: "jump-direction" }>) {
    const way = direction === "left" ? "backwards" : direction === "right" ? "forwards" : null;
    if (!pressed) {
      if (way && hasOwnKey(state.list)) stopApplyingSelected(way);
      startTimer("close-left-open", LEFT_OPEN_TIME);
      return;
    }
    if (thumbnailPanel) return;
    if (!hasOwnKey(state.list)) {
      // Something else is seeking, or about to
      if (state.heldDirection || seeking) return;
      openList("jump", { leftOpen: true });
    }
    stopTimer("close-left-open");
    if (way) applySelected(way);
    else choose(direction === "up" ? -1 : 1);
  }

  function timerRanOut(timer: ShortcutSeekingTimer) {
    switch (timer) {
      case "hold":
        state.holdPending = false;
        if (state.heldDirection) seekAt(HELD_SEEK_RATE, state.heldDirection);
        break;
      case "stick-hold":
        if (state.stick.kind === "pending") seekWithStick(state.stick.value, null);
        break;
      case "close-left-open":
        if (state.list?.leftOpen) stop();
        break;
      case "switch-direction":
      case "close-list":
        stop();
        break;
    }
  }

  let handled = false;
  switch (event.type) {
    case "press":
      // The feed overview's thumbnails take the seek and play keys while they're showing, to move between them
      if (thumbnailPanel !== "feed") handled = press(event);
      break;
    case "release":
      handled = release(event);
      break;
    case "stick":
      moveStick(event.value);
      break;
    case "jump-direction":
      jumpDirection(event);
      break;
    case "timer":
      timerRanOut(event.timer);
      break;
    case "close-menu":
      if (state.list?.leftOpen || state.list?.keptOpen) stop();
      break;
    case "blur":
      state.jumpListHeld = false;
      state.jumpKeyPressedAt = null;
      if (state.list?.keptOpen) {
        stopApplyingSelected();
        if (state.skimKeyHold) showKeptList(state.skimKeyHold.from);
      } else {
        stop();
      }
      state.skimKeyHold = null;
      break;
  }
  return { state, effects, handled };
}
