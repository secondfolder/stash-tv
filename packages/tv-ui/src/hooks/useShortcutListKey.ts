import { useEffect } from "react";
import { onShortcut } from "../helpers/shortcut-actions/input";
import { openGuide } from "../helpers/open-guide";

/**
 * Open the guide at its list of keyboard shortcuts when the shortcut for it (`?` by default, like Stash's `?` for its
 * manual) is pressed. Not while typing in a text field.
 */
export function useShortcutListKey() {
  useEffect(() => onShortcut("press", (trigger) => {
    if (trigger.match(["show-shortcuts"])) openGuide("shortcuts");
  }), []);
}
