import { getLogger } from "@logtape/logtape";

const logger = getLogger(["stash-tv", "fullscreen"]);

/** False where the browser can't make a page fullscreen (e.g. on iPhones) */
export function isFullscreenSupported() {
  return "exitFullscreen" in document;
}

/**
 * Whether the page is fullscreen now. The browser is the source of truth, as it can leave fullscreen without the app
 * (e.g. on Esc), so never keep a copy of this in a store. To render from it, use `useFullscreenActive()`.
 *
 * @see docs/state-and-config.md § "Fullscreen"
 */
export function isFullscreenActive() {
  return !!document.fullscreenElement;
}

/**
 * Must be called directly from a user gesture handler (click, keypress), as browsers refuse to go fullscreen otherwise.
 * If it's refused the error is logged.
 */
export async function toggleFullscreen() {
  if (!isFullscreenSupported()) return;
  try {
    if (isFullscreenActive()) {
      await document.exitFullscreen();
    } else {
      await document.scrollingElement?.requestFullscreen();
    }
  } catch (error) {
    logger.warn("Failed to toggle fullscreen: {errorMessage} {*}", { errorMessage: String(error), error });
  }
}
