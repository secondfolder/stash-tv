import videojs from "video.js";

/**
 * Replaces Stash's `ScenePlayer/vrmode.ts`, leaving VR out of Stash TV along with the libraries it needs (videojs-vr,
 * three.js and a WebVR polyfill). Stash's `ScenePlayer` turns on a `vrMenu` plugin and calls it for every scene, so there
 * has to be one, but this one does nothing.
 */

// biome-ignore lint/complexity/noBannedTypes: no options, as there's nothing to set
export type VRMenuOptions = {};

class VRMenuPlugin extends videojs.getPlugin("plugin") {
  /** Stash calls this with whether the scene has its "VR tag" */
  public setShowButton(_showButton: boolean) {}
}

videojs.registerPlugin("vrMenu", VRMenuPlugin);

declare module "video.js" {
  interface VideoJsPlayer {
    vrMenu: () => VRMenuPlugin;
  }
  interface VideoJsPlayerPluginOptions {
    vrMenu?: VRMenuOptions;
  }
}

export default VRMenuPlugin;
