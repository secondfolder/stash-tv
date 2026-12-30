import { rotateArrowKey, type Rotation } from "../../../base/viewport-rotation";
/**
 * Key combos: how a key press is written down for a shortcut binding, and how a key event is matched against one.
 *
 * A combo is a normalised string: any modifiers (`Ctrl`, `Alt`, `Meta`, `Shift`, in that order), then any other keys
 * held down while it's pressed (in alphabetical order), then the key, joined with `+`. E.g. `d`, `Shift+d`,
 * `Ctrl+Alt+k`, `Space`, `ArrowUp`, `?`, `ArrowLeft+ArrowUp` (↑ pressed while holding ←). Keys are
 * `KeyboardEvent.key`, so they follow the user's keyboard layout, with these rules:
 * - Letters are lower case, with Shift written explicitly (`Shift+d` rather than `D`)
 * - Other characters already say whether Shift was held (`?` rather than `Shift+/`), so Shift isn't written for them
 * - The space bar is `Space`
 * - A modifier on its own is a combo only for the actions that last while it's held (`Shift`, `Ctrl+Shift`: see
 *   `modifierComboFromEvent()`)
 *
 * @see docs/keyboard-shortcuts.md § "Key combos"
 */

export type KeyCombo = string;

const MODIFIERS = ["Ctrl", "Alt", "Meta", "Shift"] as const;
type Modifier = (typeof MODIFIERS)[number];

const MODIFIER_KEYS = new Set([
  "Control",
  "Alt",
  "AltGraph",
  "Meta",
  "Shift",
  "OS",
  "Hyper",
  "Super",
  "CapsLock",
  "Fn",
  "FnLock",
]);

const MODIFIERS_BY_KEY: Record<string, Modifier> = { Control: "Ctrl", Alt: "Alt", Meta: "Meta", Shift: "Shift" };

function isModifier(part: string): part is Modifier {
  return (MODIFIERS as readonly string[]).includes(part);
}

/** Whether a combo is just a modifier, with no other key */
export function isLoneModifier(combo: KeyCombo): boolean {
  return isModifier(combo);
}

/** The modifier an event's key is, as combos write it, or null if it's any other key */
export function modifierFromEvent(event: Pick<KeyboardEvent, "key">): string | null {
  return MODIFIERS_BY_KEY[event.key] ?? null;
}

/** Whether a key is a letter, which has upper and lower case forms */
function isLetter(key: string) {
  return key.length === 1 && key.toLowerCase() !== key.toUpperCase();
}

/** An event's key, normalised the way combos write it (without any modifiers) */
export function normaliseKey(key: string): string {
  if (key === " " || key === "Spacebar") return "Space";
  if (isLetter(key)) return key.toLowerCase();
  return key;
}

type KeyEventLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">;

/**
 * The key an event is for, normalised, and with arrow keys turned with the page when it's rotated (`viewportRotation`),
 * so → points down the feed when it's turned 90° anticlockwise: bindings are always for the unturned page. Null for a
 * modifier pressed on its own.
 */
export function keyFromEvent(
  event: Pick<KeyboardEvent, "key">,
  { viewportRotation = 0 }: { viewportRotation?: Rotation } = {},
): string | null {
  if (!event.key || MODIFIER_KEYS.has(event.key) || event.key === "Unidentified" || event.key === "Dead") return null;
  const key = normaliseKey(event.key);
  return rotateArrowKey(viewportRotation, key);
}

/**
 * The combo an event is for, given the other keys held down when it happened (as `KeyboardEvent.key`s; modifiers and
 * the event's own key are left out). Null for a modifier pressed on its own.
 */
export function comboFromEvent(
  event: KeyEventLike,
  { viewportRotation = 0, heldKeys = [] }: { viewportRotation?: Rotation; heldKeys?: Iterable<string> } = {},
): KeyCombo | null {
  const key = keyFromEvent(event, { viewportRotation });
  if (!key) return null;
  const modifiersHeld: Record<Modifier, boolean> = {
    Ctrl: event.ctrlKey,
    Alt: event.altKey,
    Meta: event.metaKey,
    // A character other than a letter already shows whether Shift was held
    Shift: event.shiftKey && (key.length > 1 || isLetter(key)),
  };
  const modifiers = MODIFIERS.filter((modifier) => modifiersHeld[modifier]);
  return [...modifiers, ...otherKeysHeld(heldKeys, viewportRotation).filter((heldKey) => heldKey !== key), key].join(
    "+",
  );
}

/** The keys held that aren't modifiers, as a combo writes them */
function otherKeysHeld(heldKeys: Iterable<string>, viewportRotation: Rotation): string[] {
  const keys = [...heldKeys].map((key) => keyFromEvent({ key }, { viewportRotation }));
  return [...new Set(keys.filter((key): key is string => key !== null))].sort();
}

/**
 * The combo a modifier pressed on its own is, with the other keys held (`Shift`, `Ctrl+Shift`, `Shift+j`), or null for
 * any other key. Modifiers held together are in the same order whichever was pressed last, so either order matches.
 */
export function modifierComboFromEvent(
  event: KeyEventLike,
  { viewportRotation = 0, heldKeys = [] }: { viewportRotation?: Rotation; heldKeys?: Iterable<string> } = {},
): KeyCombo | null {
  const pressed = modifierFromEvent(event);
  if (!pressed) return null;
  const held: Record<Modifier, boolean> = {
    Ctrl: event.ctrlKey,
    Alt: event.altKey,
    Meta: event.metaKey,
    Shift: event.shiftKey,
  };
  return [
    ...MODIFIERS.filter((modifier) => held[modifier] || modifier === pressed),
    ...otherKeysHeld(heldKeys, viewportRotation),
  ].join("+");
}

/** A combo's parts: its modifiers, the other keys held, and the key */
function parseCombo(combo: KeyCombo): { modifiers: Modifier[]; heldKeys: string[]; key: string } {
  // `+` itself is a key, written as the last part after an empty one (e.g. `Shift++` splits to "Shift", "", "")
  const endsWithPlus = combo === "+" || combo.endsWith("++");
  const parts = (endsWithPlus ? combo.slice(0, -1) : combo).split("+").filter(Boolean);
  const key = endsWithPlus ? "+" : (parts.pop() ?? "");
  return {
    modifiers: MODIFIERS.filter((modifier) => parts.includes(modifier)),
    heldKeys: parts.filter((part) => !isModifier(part)),
    key,
  };
}

/** A combo's key, without its modifiers or the other keys held */
export function keyOfCombo(combo: KeyCombo): string {
  return parseCombo(combo).key;
}

/**
 * A combo pressed while also holding a key, e.g. `Shift+g+d` for `Shift+d` held with `g`, or a modifier, e.g. `Shift+d`
 * for `d` held with `Shift`
 */
export function withHeldKey(combo: KeyCombo, heldKey: string): KeyCombo {
  const { modifiers, heldKeys, key } = parseCombo(combo);
  if (heldKey === key) return combo;
  // As `modifierComboFromEvent()` writes it
  if (isModifier(key)) {
    const parts = [...modifiers, ...heldKeys, key, heldKey];
    return [
      ...MODIFIERS.filter((modifier) => parts.includes(modifier)),
      ...parts.filter((part) => !isModifier(part)).sort(),
    ].join("+");
  }
  if (isModifier(heldKey)) {
    return [
      ...MODIFIERS.filter((modifier) => modifier === heldKey || modifiers.includes(modifier)),
      ...heldKeys,
      key,
    ].join("+");
  }
  return [...modifiers, ...[...new Set([...heldKeys, heldKey])].sort(), key].join("+");
}

/** A combo without the other keys held while it's pressed, e.g. `Shift+d` for `Shift+g+d` */
export function withoutHeldKeys(combo: KeyCombo): KeyCombo {
  const { modifiers, key } = parseCombo(combo);
  return [...modifiers, key].join("+");
}

/** A combo without some of its modifiers, e.g. `ArrowUp` for `Shift+ArrowUp` without `Shift` */
export function withoutModifiers(combo: KeyCombo, unwanted: readonly string[]): KeyCombo {
  const { modifiers, heldKeys, key } = parseCombo(combo);
  return [...modifiers.filter((modifier) => !unwanted.includes(modifier)), ...heldKeys, key].join("+");
}

/** Whether this is a Mac (or iPhone or iPad), for its modifier symbols and its default keys */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform ?? "");

const MODIFIER_LABELS: Record<Modifier, string> = isMac
  ? { Ctrl: "⌃", Alt: "⌥", Meta: "⌘", Shift: "⇧" }
  : { Ctrl: "Ctrl", Alt: "Alt", Meta: "Meta", Shift: "Shift" };

const KEY_LABELS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
};

/**
 * How a combo is shown to the user, e.g. `d`, `Shift + d`, `←`, `Space`, `← + ↑`. Letters stay lower case, as in
 * Stash's own shortcut list, so an upper case letter is never mistaken for one needing Shift.
 */
export function formatKeyCombo(combo: KeyCombo): string {
  return formatKeyComboParts(combo).join(" + ");
}

/**
 * The labels of a combo's parts, pressed together: its modifiers, the other keys held, and the key (e.g. `Shift`,
 * `d`). On a Mac, its modifiers' symbols are joined onto the part after them, as macOS shows them (`⇧d`).
 */
export function formatKeyComboParts(combo: KeyCombo): string[] {
  const { modifiers, heldKeys, key } = parseCombo(combo);
  const keys = [...heldKeys, key].map((part) =>
    isModifier(part) ? MODIFIER_LABELS[part] : (KEY_LABELS[part] ?? part),
  );
  const modifierLabels = modifiers.map((modifier) => MODIFIER_LABELS[modifier]);
  if (!isMac) return [...modifierLabels, ...keys];
  return [modifierLabels.join("") + keys[0], ...keys.slice(1)];
}

/**
 * Whether an event comes from somewhere the user is typing or adjusting a value (a text field, a select, a slider…),
 * where keys must do what they normally do there rather than trigger a shortcut. Anywhere in a command palette counts,
 * buttons included: it's where the user types, and Tab moves between its input and buttons. So does a `TitlePicker`'s
 * list, whose arrow keys, Home and End move between its items.
 */
export function isTypingTarget(event: Pick<Event, "target">): boolean {
  const target = event.target;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.getAttribute("role") === "slider" ||
        target.closest(".CommandPalette, .title-picker-list") !== null))
  );
}
