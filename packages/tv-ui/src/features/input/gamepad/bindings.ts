import { LIST_CHOICE_ACTION_IDS } from "../keyboard-shortcuts/definitions";
import { getShortcutAction, SHORTCUT_ACTION_IDS, type ShortcutActionId } from "../shortcut-actions/actions";
import {
  CONTROL_IDS,
  DIRECTION_GROUP_IDS,
  directionOf,
  isAnalogControl,
  type ControlId,
  type Direction,
  type DirectionGroupId,
} from "./controls";
import { GAMEPAD_PRESETS, type GamepadPresetId } from "./presets";

/**
 * What a gamepad's controls do: shortcut actions, or, for a control whose range can be read (a stick direction or a
 * trigger), seeking at a speed set by how far it's pushed or pressed.
 *
 * @see docs/gamepad.md § "Bindings"
 */

/**
 * The shortcut actions a gamepad doesn't have: rating, as that's the rating key followed by the rating's digits, which it
 * can't type, and choosing from the jump and skim lists, as its previous and next controls do that
 */
const KEYBOARD_ONLY_ACTION_IDS: readonly ShortcutActionId[] = ["rate", ...LIST_CHOICE_ACTION_IDS];

/** The shortcut actions a control can be given */
export const GAMEPAD_ACTION_IDS: readonly ShortcutActionId[] = SHORTCUT_ACTION_IDS.filter(
  (actionId) => !KEYBOARD_ONLY_ACTION_IDS.includes(actionId),
);

/** What a control whose range can be read can do with it */
export type AnalogAction = "analog-seek-forwards" | "analog-seek-backwards";
export const ANALOG_ACTIONS: readonly AnalogAction[] = ["analog-seek-forwards", "analog-seek-backwards"];

/** What a stick or the d-pad can do used as a whole: play or rewind at a rate, work the jump list, or change media */
export type GroupAction = "playback-rate" | "jump" | "next-previous";
export const GROUP_ACTIONS: Record<GroupAction, { title: string; shortTitle: string }> = {
  "playback-rate": { title: "Playback rate", shortTitle: "Speed" },
  jump: { title: "Jump", shortTitle: "Jump" },
  "next-previous": { title: "Next/previous video", shortTitle: "Next/prev" },
};

/** The d-pad has no angle to choose a rate by, so it does what the arrow keys do: hold a side, then up and down */
const dpadRateActions: Record<Direction, ShortcutActionId> = {
  up: "seek-faster",
  right: "seek-forwards",
  down: "seek-slower",
  left: "seek-backwards",
};

export type GamepadBindings = {
  /**
   * Each control's actions: at most one plain one, and at most one with `heldWith` (done instead while a control for
   * one of those actions is held, as a key pressed while holding another is a chord)
   */
  buttons: Partial<Record<ControlId, readonly ShortcutActionId[]>>;
  /** Controls read as how far they're pushed or pressed, for seeking. They're not buttons then. */
  analog: Partial<Record<ControlId, AnalogAction>>;
  /**
   * Sticks (and the d-pad) used as a whole, rather than each direction for something of its own, and what they do (null
   * for nothing). What their directions do is kept, for if they're used separately again. Missing from a mapping saved
   * before there were any.
   */
  groups?: Partial<Record<DirectionGroupId, GroupAction | null>>;
};

/** The user's choice: one of the presets, or their own (kept when they go back to a preset, in case they return) */
export type GamepadMapping = {
  preset: GamepadPresetId | "custom";
  custom: GamepadBindings | null;
};

/**
 * The bindings to use. Anything the app no longer has, or a gamepad can't do (an action or control from another version,
 * as the mapping is synced), is left out.
 */
export function resolveGamepadBindings(mapping: GamepadMapping): GamepadBindings {
  const bindings: GamepadBindings =
    mapping.preset === "custom"
      ? (mapping.custom ?? GAMEPAD_PRESETS.standard.bindings)
      : (GAMEPAD_PRESETS[mapping.preset] ?? GAMEPAD_PRESETS.standard).bindings;
  const buttons: GamepadBindings["buttons"] = {};
  const analog: GamepadBindings["analog"] = {};
  for (const controlId of CONTROL_IDS) {
    const analogAction = bindings.analog?.[controlId];
    if (analogAction && isAnalogControl(controlId) && ANALOG_ACTIONS.includes(analogAction)) {
      analog[controlId] = analogAction;
      continue;
    }
    const actions = bindings.buttons?.[controlId]?.filter((actionId) => GAMEPAD_ACTION_IDS.includes(actionId));
    if (actions?.length) buttons[controlId] = actions;
  }
  const groups: GamepadBindings["groups"] = {};
  for (const groupId of DIRECTION_GROUP_IDS) {
    const action = bindings.groups?.[groupId];
    if (action === null || (action && action in GROUP_ACTIONS)) groups[groupId] = action;
  }
  return { buttons, analog, ...(Object.keys(groups).length && { groups }) };
}

/**
 * For a direction of a stick or d-pad used as a whole, what that does (null for nothing). Undefined for a control that
 * does something of its own.
 */
export function wholeGroupAction(bindings: GamepadBindings, controlId: ControlId): GroupAction | null | undefined {
  const groupId = directionOf(controlId)?.groupId;
  return groupId && bindings.groups?.[groupId];
}

const isHeldWithAction = (actionId: ShortcutActionId) => Boolean(getShortcutAction(actionId).heldWith);

/** The shortcut actions a control's for, whether they're its own or come from what it's a direction of */
function actionsOf(bindings: GamepadBindings, controlId: ControlId): readonly ShortcutActionId[] {
  const groupAction = wholeGroupAction(bindings, controlId);
  if (groupAction === undefined) return bindings.buttons[controlId] ?? [];
  const direction = directionOf(controlId);
  if (!direction) return [];
  if (groupAction === "next-previous") {
    return direction.direction === "up" ? ["previous"] : direction.direction === "down" ? ["next"] : [];
  }
  return groupAction === "playback-rate" && direction.groupId === "dpad" ? [dpadRateActions[direction.direction]] : [];
}

/** A control's plain action, and the one it has for while a `heldWith` action's control is held */
export function controlActions(
  bindings: GamepadBindings,
  controlId: ControlId,
): {
  plain: ShortcutActionId | null;
  heldWith: ShortcutActionId | null;
} {
  const actions = actionsOf(bindings, controlId);
  return {
    plain: actions.find((actionId) => !isHeldWithAction(actionId)) ?? null,
    heldWith: actions.find(isHeldWithAction) ?? null,
  };
}

/** The bindings with a control given just one action (or none), in place of whatever it had */
export function withControlAction(
  bindings: GamepadBindings,
  controlId: ControlId,
  actionId: ShortcutActionId | null,
): GamepadBindings {
  const { [controlId]: _previous, ...buttons } = bindings.buttons;
  const { [controlId]: _previousAnalog, ...analog } = bindings.analog;
  return { ...bindings, buttons: actionId ? { ...buttons, [controlId]: [actionId] } : buttons, analog };
}

/** The bindings with a control (one whose range can be read) seeking, in place of whatever it had */
export function withAnalogAction(
  bindings: GamepadBindings,
  controlId: ControlId,
  action: AnalogAction,
): GamepadBindings {
  const { [controlId]: _previous, ...buttons } = bindings.buttons;
  return { ...bindings, buttons, analog: { ...bindings.analog, [controlId]: action } };
}

/**
 * The bindings with a stick or the d-pad used as a whole, for an action or nothing (null), or its directions separately
 * (undefined)
 */
export function withGroupAction(
  bindings: GamepadBindings,
  groupId: DirectionGroupId,
  action: GroupAction | null | undefined,
): GamepadBindings {
  const { [groupId]: _previous, ...groups } = bindings.groups ?? {};
  return { ...bindings, groups: action === undefined ? groups : { ...groups, [groupId]: action } };
}

/**
 * The actions a control's press is for, given the other controls held down: its `heldWith` action if a control for
 * one of the actions it's held with is held (d-pad ↑ while holding d-pad ← speeds up the rewind), otherwise its plain
 * action. Nothing for a control read for seeking.
 */
export function resolveControlPress(
  bindings: GamepadBindings,
  controlId: ControlId,
  heldControls: Iterable<ControlId>,
): ShortcutActionId[] {
  if (wholeGroupAction(bindings, controlId) === undefined && bindings.analog[controlId]) return [];
  const { plain, heldWith } = controlActions(bindings, controlId);
  if (heldWith) {
    const heldActions = new Set<ShortcutActionId>();
    for (const held of heldControls) {
      if (held !== controlId) actionsOf(bindings, held).forEach((actionId) => heldActions.add(actionId));
    }
    if (getShortcutAction(heldWith).heldWith?.some((actionId) => heldActions.has(actionId))) return [heldWith];
  }
  return plain ? [plain] : [];
}
