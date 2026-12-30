import React, { useEffect, useState } from "react";
import cx from "classnames";
import { onShortcut } from "../../helpers/shortcut-actions/input";
import type { ShortcutActionId } from "../../helpers/shortcut-actions/actions";
import { useShortcutBindings } from "../../hooks/useKeyboardShortcuts";
import { useJumpMenuState } from "../../store/jumpMenuState";
import { ShortcutKey } from "./ShortcutHints";

const JUMP_LIST = ["jump-list"] as const;
const SKIM_LIST = ["jump-list", "skim-list"] as const;
const CHOOSE = ["list-increase", "list-decrease"] as const;
const SEEK = ["seek-backwards", "seek-forwards"] as const;
/** With `next` and `previous`, which choose from a list that's kept open */
const WATCHED: readonly ShortcutActionId[] = [...SKIM_LIST, ...CHOOSE, "previous", "next", ...SEEK];

/** Which of the lists' actions the user's holding the keys for */
function useHeldActions(): ReadonlySet<ShortcutActionId> {
  const [held, setHeld] = useState<ReadonlySet<ShortcutActionId>>(new Set());
  useEffect(() => {
    const matching = (match: (actionIds: ShortcutActionId[]) => ShortcutActionId | null) => WATCHED.filter(action => match([action]));
    const stopPress = onShortcut("press", ({ match, repeat }) => {
      const pressed = repeat ? [] : matching(match);
      if (pressed.length) setHeld(held => new Set([...held, ...pressed]));
    }, { capture: true });
    const stopRelease = onShortcut("release", ({ match }) => {
      const released = matching(match);
      // The skim list's key does nothing without the jump list's
      if (released.includes("jump-list")) released.push("skim-list");
      if (released.length) setHeld(held => new Set([...held].filter(action => !released.includes(action))));
    }, { capture: true });
    // The releases of keys let go of then are never sent
    const letGo = () => setHeld(new Set());
    const onKeyUp = ({ key }: KeyboardEvent) => { if (key === "Meta") letGo(); };
    window.addEventListener("blur", letGo);
    window.addEventListener("keyup", onKeyUp, { capture: true });
    return () => {
      stopPress();
      stopRelease();
      window.removeEventListener("blur", letGo);
      window.removeEventListener("keyup", onKeyUp, { capture: true });
    };
  }, []);
  return held;
}

/** One of two wordings, taking the room of the longer so nothing moves as they change */
const Either = ({ first, children: [a, b] }: { first: boolean, children: [React.ReactNode, React.ReactNode] }) => (
  <span className="either">
    <span className={cx({ unused: !first })}>{a}</span>
    <span className={cx({ unused: first })}>{b}</span>
  </span>
);

/**
 * How to use the jump and skim lists, with the user's own keys. Each lights up while it's held, by the
 * user or a demonstration (`demonstrated`). `otherwise` if the user's taken away the key for them.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export function QuickSeekKeys({ demonstrated, otherwise = null }: { demonstrated: readonly ShortcutActionId[], otherwise?: React.ReactNode }) {
  const bindings = useShortcutBindings();
  const byUser = useHeldActions();
  const listKind = useJumpMenuState(state => state.list?.kind);
  const keptOpen = useJumpMenuState(state => !!state.list?.keptOpen);
  const skimming = listKind === "skim";
  const isHeld = (action: ShortcutActionId) => byUser.has(action) || demonstrated.includes(action);
  const listOpen = listKind === "jump" || skimming;

  const hasKeys = (actions: readonly ShortcutActionId[]) => actions.every(action => bindings[action].length > 0);
  const key = (action: ShortcutActionId, lit = isHeld(action)) => <span className={cx("key", { lit })} data-action={action}>
    <ShortcutKey action={action} />
  </span>;
  if (!hasKeys(JUMP_LIST)) return <>{otherwise}</>;
  return <div className="quick-seek-keys" data-testid="GuideOverlay--quick-seek-keys">
    <p>Hold {key("jump-list", isHeld("jump-list") && !isHeld("skim-list"))} to seek by a specific amount</p>
    {hasKeys(SKIM_LIST) && <p>
      {/* Pressed second, only the jump list's key says it's held */}
      Hold {key("jump-list", isHeld("skim-list") && (isHeld("jump-list") || !keptOpen))} + {key("skim-list")} to
      fast forward/rewind at a specific speed
    </p>}
    {hasKeys(CHOOSE) && <p>
      Use {key("list-increase", isHeld("list-increase") || (listOpen && isHeld("previous")))} and{" "}
      {key("list-decrease", isHeld("list-decrease") || (listOpen && isHeld("next")))} to select
      the <Either first={!skimming}>{["jump amount", "speed"]}</Either>
    </p>}
    {hasKeys(SEEK) && <p>
      <Either first={!skimming}>{["Press", "Hold"]}</Either> {key("seek-backwards")} or {key("seek-forwards")} to{" "}
      <Either first={!skimming}>{["jump", "fast forward/rewind"]}</Either>
    </p>}
  </div>;
}
