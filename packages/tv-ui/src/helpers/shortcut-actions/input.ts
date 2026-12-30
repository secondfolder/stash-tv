import { useGlobalState } from "../../base/globalState";
import { isListOpen } from "../../shared/state/jumpListState";
import { matchShortcut, matchShortcutKey, shortcutDigits } from "../../hooks/useKeyboardShortcuts";
import { isTypingTarget } from "../keyboard-shortcuts/key-combos";
import type { Direction } from "../gamepad/controls";
import type { ShortcutActionId } from "./actions";

/**
 * Shortcut actions as they're pressed and released, whatever they're pressed with: the keyboard (matched against the
 * user's keys) or a gamepad (`useGamepad()` works out which actions a control is for and sends them here). Listeners
 * handle the actions without caring which.
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 */

/** What a press or release of a key or gamepad control is for */
export type ShortcutTrigger = {
  /** Which of the given actions it's for, or null for none */
  match<Id extends ShortcutActionId>(actionIds: readonly Id[]): Id | null;
  source: "keyboard" | "gamepad";
  /** Whether it's a key repeat of a key held down (never, for a gamepad) */
  repeat: boolean;
  /** For a press completing the rating's keys, the digits typed after them (never any, for a gamepad) */
  digits(): string[];
  /**
   * Whether it's Enter, which presses the button selected in a list. Not a shortcut the user can change, as it's what
   * presses any button. Never while typing, or in a dialog, whose own buttons it's for.
   */
  isEnter: boolean;
  /** Stops the browser's default for the key (scrolling with the arrows or Space) */
  preventDefault(): void;
  /** Stops anything else (Video.js) handling the key as well */
  handled(): void;
};

/** A gamepad's actions, sent by `useGamepad()` */
export const GAMEPAD_ACTION_EVENT = "stash-tv-gamepad-action";

export type GamepadActionDetail =
  /** A control pressed or released, with the actions it's for */
  | { kind: "press" | "release"; actionIds: readonly ShortcutActionId[] }
  /** How far a stick bound to seeking is pushed, -1 (all the way back) to 1 (all the way forwards), 0 when let go */
  | { kind: "analog-seek"; value: number }
  /** Where a stick choosing a playback rate is pushed to, each way from -1 to 1 (y down), or 0, 0 when it's let go of */
  | { kind: "stick"; x: number; y: number }
  /** A stick or d-pad used as a whole for jumping pushed or pressed one way, or let go of */
  | { kind: "jump-direction"; direction: Direction; pressed: boolean }
  /** The button that closes a list left open pressed, instead of what else it does */
  | { kind: "close-menu" };

export function dispatchGamepadAction(detail: GamepadActionDetail) {
  window.dispatchEvent(new CustomEvent<GamepadActionDetail>(GAMEPAD_ACTION_EVENT, { detail }));
}

function onGamepadAction(handler: (detail: GamepadActionDetail) => void, { capture = false } = {}): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<GamepadActionDetail>).detail);
  window.addEventListener(GAMEPAD_ACTION_EVENT, listener, { capture });
  return () => window.removeEventListener(GAMEPAD_ACTION_EVENT, listener, { capture });
}

/** Calls the handler when a gamepad's used for anything, before what it's for hears of it, until the function returned is called */
export function onGamepadUse(handler: () => void): () => void {
  return onGamepadAction(
    (detail) => {
      // Letting go of something isn't using it
      const letGo =
        detail.kind === "release" ||
        (detail.kind === "analog-seek" && detail.value === 0) ||
        (detail.kind === "stick" && detail.x === 0 && detail.y === 0) ||
        (detail.kind === "jump-direction" && !detail.pressed);
      if (!letGo) handler();
    },
    { capture: true },
  );
}

const isInDialog = ({ target }: Event) =>
  target instanceof Element && target.closest("dialog, [role='dialog']") !== null;

/**
 * Calls the handler for every press (or release) of a key or gamepad control, until the function returned is called.
 * `capture` listens for keys in the capture phase, so they can be stopped before reaching the video player.
 */
export function onShortcut(
  phase: "press" | "release",
  handler: (trigger: ShortcutTrigger) => void,
  { capture = false }: { capture?: boolean } = {},
): () => void {
  const keyboardEventType = phase === "press" ? "keydown" : "keyup";
  const handleKey = (event: KeyboardEvent) => {
    // A press is never matched while typing in a text field (see `matchShortcut`), but a release has to be checked
    if (phase === "release" && isTypingTarget(event)) return;
    handler({
      match: (actionIds) => (phase === "press" ? matchShortcut(event, actionIds) : matchShortcutKey(event, actionIds)),
      source: "keyboard",
      repeat: event.repeat,
      digits: () => shortcutDigits(event),
      isEnter: event.key === "Enter" && !isTypingTarget(event) && !isInDialog(event),
      preventDefault: () => event.preventDefault(),
      handled: () => {
        event.preventDefault();
        event.stopPropagation();
      },
    });
  };
  window.addEventListener(keyboardEventType, handleKey, { capture });

  const stopGamepad = onGamepadAction((detail) => {
    if (detail.kind !== phase) return;
    // Nothing fires while a shortcut's keys are being typed in the settings, as for the keyboard (a release still
    // does, so a hold started before then ends)
    const { recordingShortcut, appHidden } = useGlobalState.getState();
    if (phase === "press" && (recordingShortcut || appHidden)) return;
    handler({
      match: (actionIds) => actionIds.find((actionId) => detail.actionIds.includes(actionId)) ?? null,
      source: "gamepad",
      repeat: false,
      digits: () => [],
      isEnter: false,
      preventDefault: () => {},
      handled: () => {},
    });
  });

  return () => {
    window.removeEventListener(keyboardEventType, handleKey, { capture });
    stopGamepad();
  };
}

/** Calls the handler whenever a stick bound to seeking moves, until the function returned is called */
export function onAnalogSeek(handler: (value: number) => void): () => void {
  return onGamepadAction((detail) => {
    if (detail.kind === "analog-seek") handler(detail.value);
  });
}

/** Calls the handler whenever a stick choosing a playback rate moves, until the function returned is called */
export function onStick(handler: (position: { x: number; y: number }) => void): () => void {
  return onGamepadAction((detail) => {
    if (detail.kind === "stick") handler(detail);
  });
}

/** Calls the handler as a stick or d-pad for jumping is pushed one way or let go of, until the function returned is called */
export function onJumpDirection(handler: (press: { direction: Direction; pressed: boolean }) => void): () => void {
  return onGamepadAction((detail) => {
    if (detail.kind === "jump-direction") handler(detail);
  });
}

/**
 * Calls the handler when Escape, or a gamepad's button for it, is pressed to close what's left open on the video, until
 * the function returned is called. Escape isn't a shortcut the user can change, as it's what closes anything, and does
 * what it otherwise would with nothing open, while typing or in a dialog.
 */
export function onCloseMenu(handler: () => void): () => void {
  const handleKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || isTypingTarget(event) || isInDialog(event) || !isListOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    handler();
  };
  window.addEventListener("keydown", handleKey, { capture: true });
  const stopGamepad = onGamepadAction((detail) => {
    if (detail.kind === "close-menu") handler();
  });
  return () => {
    window.removeEventListener("keydown", handleKey, { capture: true });
    stopGamepad();
  };
}
