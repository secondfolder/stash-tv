import { useSyncExternalStore } from "react";
import { isFullscreenActive } from "../helpers/fullscreen";

function subscribe(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

/** Whether the page is fullscreen, however it came to be or stopped being (e.g. leaving it with Esc) */
export function useFullscreenActive() {
  return useSyncExternalStore(subscribe, isFullscreenActive);
}
