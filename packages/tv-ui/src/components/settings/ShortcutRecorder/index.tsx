import React, { useEffect, useRef, useState } from "react";
import type { RatingSystemType } from "stash-ui/dist/src/utils/rating";
import { CommandPalette, CommandPaletteToken } from "../../CommandPalette";
import { useGlobalState } from "../../../store/globalState";
import { useTvConfig } from "../../../store/tvConfig";
import {
  findClashingBindings,
  formatHeldWithKeys,
  heldWithKeys,
  formatRatingDigitSlotList,
  formatShortcut,
  formatUsedWithKeys,
  shortcutPatterns,
  usedWithKeys,
  type ShortcutBindings,
  type ShortcutClash,
} from "../../../helpers/keyboard-shortcuts/definitions";
import { getShortcutAction, type ShortcutActionId } from "../../../helpers/shortcut-actions/actions";
import {
  comboFromEvent,
  formatKeyCombo,
  isLoneModifier,
  keyFromEvent,
  keyOfCombo,
  modifierFromEvent,
  withoutHeldKeys,
  withoutModifiers,
  type KeyCombo,
} from "../../../helpers/keyboard-shortcuts/key-combos";
import { joinKeySequence, parseKeySequence, type KeySequence } from "../../../helpers/keyboard-shortcuts/key-sequences";
import "./ShortcutRecorder.scss";

/**
 * Why a binding clashing with one being given to an action is (or will be) taken away, e.g. `The "p" shortcut for
 * "Toggle picture-in-picture" will be removed as it starts with the same key.`
 */
export function describeClashRemoval(
  clash: ShortcutClash,
  binding: { actionId: ShortcutActionId, sequence: KeySequence },
  ratingSystem: RatingSystemType,
  bindings: ShortcutBindings,
  tense: "will" | "was",
) {
  const title = getShortcutAction(clash.actionId).title;
  const removed = `The "${formatShortcut(clash.actionId, clash.sequence, ratingSystem, bindings)}" shortcut for "${title}" ${tense === "will" ? "will be" : "was"} removed`;
  // The keys they share: all of the shorter one's (the rating's digits included)
  const length = (b: { actionId: ShortcutActionId, sequence: KeySequence }) =>
    shortcutPatterns(b.actionId, b.sequence, ratingSystem, bindings)[0]?.length ?? 0;
  const shared = Math.min(length(clash), length(binding));
  const keys = shared === 1 ? "key" : "keys";
  return clash.clash === "same"
    ? `${removed} as it uses the same ${keys}.`
    : `${removed} as it starts with the same ${keys}.`;
}

/**
 * An action's title continuing a sentence: in lower case, unless it starts with an acronym (e.g. "CRT"), so a sentence
 * using it stays in sentence case
 */
function midSentence(title: string) {
  const firstWord = title.split(/[\s/(]/)[0];
  const isAcronym = firstWord.length > 1 && firstWord === firstWord.toUpperCase();
  return isAcronym ? title : title.charAt(0).toLowerCase() + title.slice(1);
}

/** Between keys pressed together, and between those typed one after another */
const PLUS = <span className="shortcut-recorder-joiner">+</span>;
const THEN = <span className="shortcut-recorder-joiner"> then </span>;

/**
 * What's always pressed after an action's own keys, if anything: each key as it's shown, what joins it to what's before
 * it, and a placeholder saying it's coming, as it isn't shown until a key's been typed
 */
function fixedSuffix(actionId: ShortcutActionId, ratingSystem: RatingSystemType, bindings: ShortcutBindings) {
  const usedWith = formatUsedWithKeys(actionId, bindings);
  if (usedWith) return { keys: [usedWith], joiner: PLUS, placeholder: `Type shortcut to hold while pressing ${usedWith}` };
  if (actionId !== "rate") return null;
  const keys = formatRatingDigitSlotList(ratingSystem);
  const digits = keys.length === 1 ? `a ${keys[0]} number key` : `${keys.join(" ")} number keys`;
  return { keys, joiner: THEN, placeholder: `Type shortcut to press before the rating (${digits})` };
}

/**
 * A command palette recording the keys of one of an action's shortcuts: every key typed is added to the sequence,
 * except Escape (which closes it) and Tab (which moves to its buttons). A key pressed while holding another is a chord
 * with it (← + ↑). A modifier pressed and let go of on its own is a key only for an action that lasts while it's held (the
 * jump list). A key typed is removed by clicking it, but the fixed parts of a shortcut can't be. Clashes with other
 * shortcuts are shown as keys are typed, but nothing changes until Done.
 *
 * @see docs/keyboard-shortcuts.md § "Changing shortcuts"
 */
export function ShortcutRecorder({
  actionId,
  initial,
  bindings,
  ratingSystem,
  onSave,
  onClose,
}: {
  actionId: ShortcutActionId;
  /** The sequence being changed, or null for a new one */
  initial: KeySequence | null;
  bindings: ShortcutBindings;
  ratingSystem: RatingSystemType;
  onSave: (sequence: KeySequence) => void;
  onClose: () => void;
}) {
  const viewportRotation = useTvConfig((state) => state.viewportRotation);
  const [combos, setCombos] = useState<KeyCombo[]>(() => initial ? parseKeySequence(initial) : []);
  const { title, held: canBeModifier } = getShortcutAction(actionId);

  // No shortcut fires while it's open
  useEffect(() => {
    const { set } = useGlobalState.getState();
    set("recordingShortcut", true);
    return () => set("recordingShortcut", false);
  }, []);

  // The keys held down in the palette, so a key pressed while holding another is recorded as a chord (← + ↑)
  const heldKeys = useRef(new Set<string>());
  // The modifier held down with nothing else pressed since: for an action that lasts while its key's held, that's its
  // key once it's let go of (until then it may be the start of a combo)
  const loneModifier = useRef<string | null>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    // Escape closes the palette, and Tab moves to its buttons, so neither can be recorded
    if (event.key === "Escape" || event.key === "Tab") return;
    // Nothing else happens with the key, e.g. Space scrolling
    event.preventDefault();
    if (event.repeat) return;
    // Pressing the fixed part after these keys too, as when using the shortcut, doesn't record it, and what's held for it
    // is still a modifier on its own
    if (usedWithKeys(actionId, bindings)?.includes(keyFromEvent(event, { viewportRotation }) ?? "")) return;
    loneModifier.current = canBeModifier ? modifierFromEvent(event) : null;
    // Arrow keys are recorded as they are in portrait, so they do what they were pressed for in either orientation. Keys
    // held that are the fixed part held with these keys (a seek key, for the seek speed) aren't part of them
    const fixedHeld = heldWithKeys(actionId, bindings) ?? [];
    const held = [...heldKeys.current].filter((key) => !fixedHeld.includes(keyFromEvent({ key }, { viewportRotation }) ?? ""));
    const typed = comboFromEvent(event.nativeEvent, { viewportRotation, heldKeys: held });
    const combo = typed && withoutModifiers(typed, fixedHeld);
    heldKeys.current.add(event.key);
    // A modifier pressed on its own is the start of a combo, and a fixed held key is only being held
    if (!combo || fixedHeld.includes(combo)) return;
    setCombos((previous) => {
      // Nothing follows a modifier on its own
      if (previous.some(isLoneModifier)) return [combo];
      // Pressed while holding the key just typed: it becomes a chord with it, in its place
      const last = previous[previous.length - 1];
      const held = [...heldKeys.current].map((key) => keyFromEvent({ key }, { viewportRotation }));
      return last !== undefined && combo !== withoutHeldKeys(combo) && held.includes(keyOfCombo(last))
        ? [...previous.slice(0, -1), combo]
        : [...previous, combo];
    });
  };

  const handleKeyUp = (event: React.KeyboardEvent<HTMLElement>) => {
    heldKeys.current.delete(event.key);
    const modifier = modifierFromEvent(event);
    if (!modifier || modifier !== loneModifier.current) return;
    loneModifier.current = null;
    if (!(heldWithKeys(actionId, bindings) ?? []).includes(modifier)) setCombos([modifier]);
  };

  // The fixed parts of the shortcut, which aren't its own keys: the keys held while pressing them (a seek key, for the
  // seek speed), always shown before them, and those pressed after them (the rating's digits, or a seek key for
  // the jump list), shown once there are any
  const heldWith = formatHeldWithKeys(actionId, bindings);
  const suffix = fixedSuffix(actionId, ratingSystem, bindings);

  const sequence = joinKeySequence(combos);
  const otherBindings = { ...bindings, [actionId]: bindings[actionId].filter((other) => other !== initial) };
  const alreadyHas = combos.length > 0 && otherBindings[actionId].includes(sequence);
  const clashes = combos.length && !alreadyHas
    ? findClashingBindings({ ...otherBindings, [actionId]: [...otherBindings[actionId], sequence] }, ratingSystem, actionId, sequence)
    : [];

  return <CommandPalette
    show
    onClose={onClose}
    className="ShortcutRecorder"
    label={`Shortcut for "${title}"`}
    placeholder={suffix?.placeholder ?? `Type shortcut for "${title}"`}
    inputContentBefore={heldWith && <>
      <CommandPaletteToken className="shortcut-recorder-key">{heldWith}</CommandPaletteToken>
      {/* Held while pressing the keys, rather than typed before them */}
      {PLUS}
    </>}
    inputContent={combos.map((combo, index) => (
      <React.Fragment key={index}>
        {index > 0 && THEN}
        <CommandPaletteToken
          className="shortcut-recorder-key"
          removeLabel={`Remove ${formatKeyCombo(combo)}`}
          onRemove={() => setCombos((previous) => previous.filter((_, other) => other !== index))}
        >
          {formatKeyCombo(combo)}
        </CommandPaletteToken>
      </React.Fragment>
    ))}
    inputContentAfter={combos.length > 0 && suffix?.keys.map((key, index) => (
      <React.Fragment key={index}>
        {suffix.joiner}
        <CommandPaletteToken className="shortcut-recorder-key">{key}</CommandPaletteToken>
      </React.Fragment>
    ))}
    onInputKeyDown={handleKeyDown}
    onInputKeyUp={handleKeyUp}
    status={alreadyHas
      ? <span className="text-muted">Already one of this shortcut's keys.</span>
      : clashes.map((clash) => (
        <span key={`${clash.actionId} ${clash.sequence}`} className="shortcut-recorder-warning text-warning">
          {describeClashRemoval(clash, { actionId, sequence }, ratingSystem, bindings, "will")}
        </span>
      ))}
    actions={[
      { label: "Cancel", onClick: onClose },
      // In the warnings' colour when Done will take keys from other shortcuts
      { label: "Done", variant: clashes.length ? "warning" : "primary", onClick: () => onSave(sequence), disabled: !combos.length },
    ]}
  />;
}
