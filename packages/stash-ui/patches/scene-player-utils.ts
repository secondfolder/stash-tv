import type { VideoJsPlayer } from "video.js";

/**
 * Replaces Stash's `ScenePlayer/util.ts`, which finds the player by a fixed id, as Stash only ever has one. Stash TV has
 * one per slide, so it says which is current with `setCurrentPlayer()`. Every export of Stash's own file has to be here.
 */

let currentPlayer: VideoJsPlayer | null = null;

/** The id Stash's own player component gives its player, and finds it by */
export let VIDEO_PLAYER_ID = "";

/** Set which player Stash's components act on (e.g. the marker form, starting a marker at its current time) */
export const setCurrentPlayer = (player: VideoJsPlayer | null) => {
  currentPlayer = player;
  VIDEO_PLAYER_ID = player?.id() ?? "";
};

export const getPlayer = () => (currentPlayer && !currentPlayer.isDisposed() ? currentPlayer : undefined);

export const getPlayerPosition = () => getPlayer()?.currentTime();

export type AbLoopOptions = {
  start: number;
  end: number | false;
  enabled?: boolean;
};

export type AbLoopPluginApi = {
  getOptions: () => AbLoopOptions;
  setOptions: (options: AbLoopOptions) => void;
};

export const getAbLoopPlugin = () => {
  const player = getPlayer();
  if (!player) return null;
  const { abLoopPlugin } = player as VideoJsPlayer & {
    abLoopPlugin?: AbLoopPluginApi;
  };
  return abLoopPlugin ?? null;
};
