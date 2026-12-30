import videojs from "video.js";

/**
 * What Video.js's player calls on whatever's playing its video, that videojs-chromecast's tech doesn't have. Without
 * them the call throws, e.g. for changing a player's `preload` as the feed moves on.
 *
 * The setters needn't do anything: the player also keeps what's set in its options, for when it's back in the browser.
 */
const missingMethods = {
  loop: () => false,
  setLoop: () => {},
  setPreload: () => {},
  seeking: () => false,
  disablePictureInPicture: () => true,
  setDisablePictureInPicture: () => {},
};

/** Add the methods the Chromecast tech lacks. Stash's ScenePlayer has to have been imported, as it registers the tech. */
export function completeChromecastTech() {
  // (Tests' stand-in for the plugin has no tech)
  const tech = videojs.getTech("chromecast") as unknown as { prototype: object } | undefined;
  const prototype = tech?.prototype;
  if (!prototype) return;
  for (const [name, method] of Object.entries(missingMethods)) {
    if (!(name in prototype)) Object.assign(prototype, { [name]: method });
  }
}
