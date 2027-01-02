import { getLogger } from "@logtape/logtape";
import { APP_PATH, SHORT_APP_PATH } from "../base/constants";

const logger = getLogger(["stash-tv", "reloadFromServer"]);

/**
 * Reloads the app, first making the browser fetch the page from Stash again so the reload (and the next launch from
 * the home screen, which opens the manifest's start URL) doesn't get the old version from the browser's cache.
 *
 * @see docs/app-updates.md
 */
export async function reloadFromServer() {
  const { pathname, search, origin } = window.location;
  // At the short address the page is Stash's, which sends the browser on to the app's own
  const pageUrl = new URL((pathname === SHORT_APP_PATH ? APP_PATH : pathname) + search, origin);
  const startUrl = new URL("./", pageUrl);
  const pageUrls = new Set([pageUrl.href, startUrl.href]);
  try {
    await Promise.all([...pageUrls].map((url) => fetch(url, { cache: "reload", credentials: "include" })));
  } catch (error) {
    logger.warn("Couldn't refresh the cached page before reloading: {error}", { error });
  }
  window.location.reload();
}
