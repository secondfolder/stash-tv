/**
 * Stash's VR player is left out of Stash TV, but Stash's ScenePlayer still turns on and calls its `vrMenu` plugin.
 *
 * @see docs/video-player.md § "Known Stash ScenePlayer Quirks & Our Workarounds"
 */

import { afterEach, expect, it } from "vitest";
import videojs, { type VideoJsPlayer } from "video.js";
import "stash-ui/dist/src/components/ScenePlayer/ScenePlayer";

let player: VideoJsPlayer;

afterEach(() => player.dispose());

it("has a vrMenu plugin for Stash's ScenePlayer that adds no VR button, and no VR player", () => {
  const element = document.createElement("video");
  document.body.append(element);
  player = videojs(element, { plugins: { vrMenu: {} } });

  player.vrMenu().setShowButton(true);

  expect(player.el().querySelector(".vjs-vr-selector")).toBeNull();
  expect(videojs.getPlugin("vr")).toBeUndefined();
});
