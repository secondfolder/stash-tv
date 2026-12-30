import { useEffect } from "react";
import { onShortcut } from "../features/input/shortcut-actions/input";
import { openGuide } from "../helpers/open-guide";

/**
 * Open the guide, as the settings' Show Guide button does, when the shortcut for it (`?` by default, like Stash's `?`
 * for its manual) is pressed. Not while typing in a text field.
 */
export function useGuideKey() {
  useEffect(
    () =>
      onShortcut("press", (trigger) => {
        if (trigger.match(["show-shortcuts"])) openGuide();
      }),
    [],
  );
}
