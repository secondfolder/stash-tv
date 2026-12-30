import React from "react";
import type { RatingSystemType } from "stash-ui/dist/src/utils/rating";
import {
  formatHeldWithKeys,
  formatRatingDigitSlotList,
  formatUsedWithKeys,
  type ShortcutBindings,
} from "../../../helpers/keyboard-shortcuts/definitions";
import type { ShortcutActionId } from "../../../helpers/shortcut-actions/actions";
import { formatKeyComboParts } from "../../../helpers/keyboard-shortcuts/key-combos";
import { parseKeySequence, type KeySequence } from "../../../helpers/keyboard-shortcuts/key-sequences";
import "./ShortcutKeys.scss";

/** Between keys pressed together, and between those pressed one after another: neither's a key itself */
const PLUS = <span className="shortcut-keys-joiner">+</span>;
const THEN = <span className="shortcut-keys-joiner"> then </span>;

/**
 * A shortcut's keys as the settings show them: each combo of the sequence joined by a faint "then", with the parts
 * pressed together joined by a faint `+`, e.g. `Shift+d`, `←+↑ then g`. With them are the parts that aren't the
 * shortcut's own: the keys held while pressing them (`⇧+↑`) or pressed while holding them (`⇧+{←/→}`), and the rating's
 * digits after.
 *
 * @see docs/keyboard-shortcuts.md § "Changing shortcuts"
 */
export function ShortcutKeys({ actionId, sequence, ratingSystem, bindings }: {
  actionId: ShortcutActionId;
  sequence: KeySequence;
  ratingSystem: RatingSystemType;
  bindings: ShortcutBindings;
}) {
  const heldWith = formatHeldWithKeys(actionId, bindings);
  const usedWith = formatUsedWithKeys(actionId, bindings);
  return <span className="ShortcutKeys">
    {heldWith && <>{heldWith}{PLUS}</>}
    {parseKeySequence(sequence).map((combo, comboIndex) => (
      <React.Fragment key={comboIndex}>
        {comboIndex > 0 && THEN}
        {formatKeyComboParts(combo).map((part, partIndex) => (
          <React.Fragment key={partIndex}>
            {partIndex > 0 && PLUS}
            {part}
          </React.Fragment>
        ))}
      </React.Fragment>
    ))}
    {usedWith && <>{PLUS}{usedWith}</>}
    {actionId === "rate" && formatRatingDigitSlotList(ratingSystem).map((digit, index) => (
      <React.Fragment key={index}>{THEN}{digit}</React.Fragment>
    ))}
  </span>;
}
