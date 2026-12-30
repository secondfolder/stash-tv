import React from "react";
import cx from "classnames";
import type { RatingSystemType } from "stash-ui/dist/src/utils/rating";
import {
  formatRatingDigitSlotList,
  heldWithKeys,
  usedWithKeys,
  type ShortcutBindings,
} from "../../helpers/keyboard-shortcuts/definitions";
import type { ShortcutActionId } from "../../helpers/shortcut-actions/actions";
import { formatKeyCombo, formatKeyComboParts, type KeyCombo } from "../../helpers/keyboard-shortcuts/key-combos";
import { parseKeySequence, type KeySequence } from "../../helpers/keyboard-shortcuts/key-sequences";
import "./ShortcutKeys.scss";

/** A key on the keyboard */
export const Key = ({ children }: { children: React.ReactNode }) => <kbd className="Key">{children}</kbd>;

const Joiner = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className={cx("key-joiner", className)}>{children}</span>
);

/** Between keys pressed together, and between those pressed one after another: fainter, as neither's a key itself */
export const PLUS = <Joiner className="plus">+</Joiner>;
export const THEN = <Joiner className="then"> then </Joiner>;
const EITHER = <Joiner className="either-key">/</Joiner>;

function joined(items: readonly React.ReactNode[], joiner: React.ReactNode) {
  return items.map((item, index) => (
    <React.Fragment key={index}>
      {index > 0 && joiner}
      {item}
    </React.Fragment>
  ));
}

const comboKeys = (combo: KeyCombo) =>
  joined(
    formatKeyComboParts(combo).map((part) => <Key>{part}</Key>),
    PLUS,
  );
const sequenceKeys = (sequence: KeySequence) => joined(parseKeySequence(sequence).map(comboKeys), THEN);
const anyKey = (combos: readonly KeyCombo[]) =>
  joined(
    combos.map((combo) => <Key>{formatKeyCombo(combo)}</Key>),
    EITHER,
  );

/** The keys of a sequence, and nothing else pressed with them: `Shift+d`, `g then i` */
export const SequenceKeys = ({ sequence }: { sequence: KeySequence }) => (
  <span className="ShortcutKeys">{sequenceKeys(sequence)}</span>
);

/**
 * One of an action's shortcuts, in full: its own keys, with the parts that aren't its own. Those are the keys held while
 * pressing them (`⇧+↑`) or pressed while holding them (`⇧+←/→`), and the rating's digits after (`r then 1-5`).
 *
 * `plain` shows its keys as only text, for inside something that's a box itself.
 *
 * This and what it's made of are how keys are shown everywhere: the settings, the guide's notes and its shortcut list.
 *
 * @see docs/keyboard-shortcuts.md § "Showing keys"
 */
export function ShortcutKeys({
  actionId,
  sequence,
  ratingSystem,
  bindings,
  plain,
}: {
  actionId: ShortcutActionId;
  sequence: KeySequence;
  ratingSystem: RatingSystemType;
  bindings: ShortcutBindings;
  plain?: boolean;
}) {
  const heldWith = heldWithKeys(actionId, bindings);
  const usedWith = usedWithKeys(actionId, bindings);
  return (
    <span className={cx("ShortcutKeys", { plain })}>
      {!!heldWith?.length && (
        <>
          {anyKey(heldWith)}
          {PLUS}
        </>
      )}
      {sequenceKeys(sequence)}
      {!!usedWith?.length && (
        <>
          {PLUS}
          {anyKey(usedWith)}
        </>
      )}
      {actionId === "rate" &&
        formatRatingDigitSlotList(ratingSystem).map((digits, index) => (
          // Braces are how it's written in text, where nothing else says it's a choice of keys
          <React.Fragment key={index}>
            {THEN}
            <Key>{digits.replace(/[{}]/g, "")}</Key>
          </React.Fragment>
        ))}
    </span>
  );
}
