import { useSyncExternalStore } from "react";

export type SafeInsets = { top: number, right: number, bottom: number, left: number }

const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 }
let current = NO_INSETS
const listeners = new Set<() => void>()
let stop: (() => void) | undefined

/**
 * Reads the `--safe-inset-*` properties from an element padded by them, so they're in px. They're CSS, from `env()`,
 * and swap sides with forced landscape (see `useViewportRotate.css`), so they're read again on a resize and whenever
 * `<html>`'s class changes.
 */
function start() {
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position: fixed; visibility: hidden; pointer-events: none; width: 0; height: 0; "
    + "padding: var(--safe-inset-top) var(--safe-inset-right) var(--safe-inset-bottom) var(--safe-inset-left);";
  document.body.appendChild(probe);
  const read = () => {
    const style = getComputedStyle(probe);
    const px = (value: string) => parseFloat(value) || 0;
    const insets = { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
    if (insets.top === current.top && insets.right === current.right && insets.bottom === current.bottom && insets.left === current.left) return;
    current = insets;
    listeners.forEach(listener => listener());
  };
  read();
  window.addEventListener("resize", read);
  const classObserver = new MutationObserver(read);
  classObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    window.removeEventListener("resize", read);
    classObserver.disconnect();
    probe.remove();
    current = NO_INSETS;
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) stop = start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stop?.();
      stop = undefined;
    }
  };
}

/** The screen's safe-area insets in px (`--safe-inset-*`, which follow forced landscape's rotation) */
export function useSafeInsets(): SafeInsets {
  return useSyncExternalStore(subscribe, () => current);
}
