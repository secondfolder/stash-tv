import React from "react";
import { useShortcutBindings } from "../../features/input/useKeyboardShortcuts";
import { PLUS, SequenceKeys } from "../../features/input/ShortcutKeys";
import type { ShortcutActionId } from "../../features/input/shortcut-actions/actions";

/** A keyboard shortcut a note mentions: its keys are always the user's own, and it's left out if they've taken them away */
export type ShortcutHint = {
  /** More than one for a pair that go together, like faster and slower */
  actions: readonly ShortcutActionId[];
  /** What it does, after its keys: "↓ next" */
  does: string;
  /** Its key's held down, rather than pressed */
  held?: boolean;
  /** Actions whose keys have to be held down while pressing it */
  whileHolding?: readonly ShortcutActionId[];
};

/** An action's key as the user has it, or nothing if they've taken it away */
export function ShortcutKey({ action }: { action: ShortcutActionId }) {
  const [keys] = useShortcutBindings()[action];
  return keys ? <SequenceKeys sequence={keys} /> : null;
}

/** `children`, which say how to use these actions' keys, or `otherwise` if the user's taken any of the keys away */
export function WithKeys({
  actions,
  children,
  otherwise,
}: {
  actions: readonly ShortcutActionId[];
  children: React.ReactNode;
  otherwise: React.ReactNode;
}) {
  const bindings = useShortcutBindings();
  return <>{actions.every((action) => bindings[action].length) ? children : otherwise}</>;
}

/** The keyboard shortcuts that go with a note, as the user has them, or nothing if none have keys */
export function ShortcutHints({ hints }: { hints: readonly ShortcutHint[] }) {
  const bindings = useShortcutBindings();
  const shown = hints.filter(
    ({ actions, whileHolding = [] }) =>
      actions.some((action) => bindings[action].length) && whileHolding.every((action) => bindings[action].length),
  );
  if (!shown.length) return null;
  return (
    <p className="shortcuts">
      <span className="sr-only">Keyboard shortcuts: </span>
      {shown.map(({ actions, does, held, whileHolding }) => (
        <span className="shortcut" key={does}>
          {whileHolding && (
            <>
              hold{" "}
              {whileHolding.map((action) => (
                <React.Fragment key={action}>
                  <ShortcutKey action={action} />
                  {PLUS}
                </React.Fragment>
              ))}
            </>
          )}
          {held && "hold "}
          {actions
            .filter((action) => bindings[action].length)
            .map((action, i) => (
              <React.Fragment key={action}>
                {i > 0 && " "}
                <ShortcutKey action={action} />
              </React.Fragment>
            ))}{" "}
          {does}
        </span>
      ))}
    </p>
  );
}
