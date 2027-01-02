import { APP_PATH, SHORT_APP_PATH } from "../base/constants";

/** Whether the app was opened from the home screen, or as an app installed by the browser, rather than in a tab */
function isInstalledApp() {
  // Only Safari on iOS has `standalone`, so the types don't
  const iosStandalone = "standalone" in navigator && navigator.standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

/**
 * Shows the app's short address, `/tv`, in place of the one Stash serves it from. Only when it's at that one, so not in
 * the dev server or the website's demo, which have no `/tv`, and not in an installed app, whose scope `/tv` is outside.
 *
 * @see docs/plugin.md § "The short address"
 */
export function showShortAddress() {
  if (window.location.pathname !== APP_PATH || isInstalledApp()) return;
  // The page's links are relative, and at `/tv` its manifest would be Stash's, so Chrome would install Stash
  for (const link of document.querySelectorAll<HTMLLinkElement>("link[href]")) link.setAttribute("href", link.href);
  const { search, hash } = window.location;
  window.history.replaceState(window.history.state, "", SHORT_APP_PATH + search + hash);
}
