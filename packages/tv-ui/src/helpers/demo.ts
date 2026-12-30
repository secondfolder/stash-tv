import { DEMO_RESET_EVENT } from "../base/constants";
import { stashConfigWritesSettled } from "../config/stash-config-storage";

/** Where the demo sends people to install Stash TV (its Help settings) */
export const INSTALL_URL = "https://github.com/secondfolder/stash-tv#installation";
/** The website's credits for the demo's videos, beside the demo */
export const CREDITS_URL = "../credits/";

/**
 * Puts the website's demo back as a new visitor finds it: clears everything it keeps in the browser (the in-page mock
 * Stash's data, and the app's own settings kept on the device), then reloads. The site is only the demo, so all of
 * the origin's storage is the demo's.
 *
 * @see docs/website.md § "Saving and resetting"
 */
export async function resetDemo() {
  // A config write still on its way would otherwise land in the mock's data after this
  await stashConfigWritesSettled();
  // The demo's entry stops saving its mock's data, which would otherwise bring it back
  window.dispatchEvent(new Event(DEMO_RESET_EVENT));
  localStorage.clear();
  sessionStorage.clear();
  window.location.reload();
}
