import React from "react";
import { Button } from "react-bootstrap";
import { useShortcutBindings } from "../../hooks/useKeyboardShortcuts";
import { useGlobalState } from "../../store/globalState";
import { shortcutHelp } from "./help-text";
import "./KeyboardShortcutsList.css";

/**
 * Every keyboard shortcut, with the user's own keys, and a button to change them: the guide's Shortcuts page.
 *
 * @see docs/keyboard-shortcuts.md § "Help text"
 */
export function KeyboardShortcutsList({ onEdit }: { onEdit: () => void }) {
  const bindings = useShortcutBindings();
  const ratingSystem = useGlobalState((state) => state.ratingSystem);

  return (
    <section className="KeyboardShortcutsList" aria-label="Keyboard Shortcuts">
      <div className="list">
        {shortcutHelp(bindings, ratingSystem).map(({ group, note, rows }) => (
          <section key={group} aria-label={group}>
            <h2>{group}</h2>
            {note && <p>{note}</p>}
            <table>
              <thead>
                <tr>
                  <th scope="col">Keys</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([keys, description], index) => (
                  <tr key={index}>
                    <td>{keys}</td>
                    <td>{description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <Button variant="secondary" onClick={onEdit}>
        Edit shortcuts
      </Button>
    </section>
  );
}
