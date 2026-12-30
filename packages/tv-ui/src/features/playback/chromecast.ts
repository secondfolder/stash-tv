import type { VideoJsPlayer } from "video.js";

/** The parts of videojs-chromecast's tech (what plays a player's video on the TV) we use */
type ChromecastTech = {
  currentTime: () => number;
  trigger: (event: string) => void;
  triggerReady: () => void;
  /** Calls off ending the session, which it otherwise does 10s after a video ends */
  _clearSessionTimeout: () => void;
};

type ChromecastLoadRequest = { currentTime: number; autoplay: boolean };

type PlayerWithChromecast = VideoJsPlayer & {
  /** Added by videojs-chromecast once the player's ready and there's a Cast API */
  chromecastSessionManager?: { hasAvailableDevices: () => boolean; _reloadTech?: () => void };
  options_: {
    techOrder: string[];
    loop?: boolean;
    chromecast?: {
      muted?: boolean;
      modifyLoadRequestFn?: (request: ChromecastLoadRequest) => ChromecastLoadRequest;
    };
  };
  techName_: string;
  cache_: { currentTime: number };
  middleware_: { setTech?: (tech: unknown) => void }[];
  changingSrc_: boolean;
  src_: (source: unknown) => void;
};

/** The player whose video is on the Chromecast. There's one Chromecast session for the page, so only one can use it. */
let castingPlayer: PlayerWithChromecast | null = null;
/** Whether its video is to play once the Chromecast has loaded it, until it does */
let startingToPlay = false;

export function getChromecastSessionManager(player: VideoJsPlayer) {
  return (player as PlayerWithChromecast).chromecastSessionManager;
}

function getChromecastTech(player: PlayerWithChromecast) {
  return player.techName_ === "Chromecast" ? (player.tech(true) as unknown as ChromecastTech) : null;
}

function getVideoElement(player: VideoJsPlayer) {
  const element = player.tech(true)?.el();
  return element instanceof HTMLVideoElement ? element : null;
}

/** Whether the player has a source that it's finished setting, so it can be moved on or off the Chromecast */
export function canMoveToChromecast(videoJsPlayer: VideoJsPlayer) {
  const player = videoJsPlayer as PlayerWithChromecast;
  return !!player.currentSource()?.src && !player.changingSrc_ && !!player.chromecastSessionManager;
}

/**
 * Load the player's source again with whatever its `techOrder` now has play it.
 *
 * ⚠️ Not `player.src()`, which changes over a moment later. Until it has, pausing a player that's let go of the
 * Chromecast pauses the TV. This also leaves Stash's middleware knowing where a transcoded stream was started from.
 */
function reloadTech(player: PlayerWithChromecast) {
  player.src_(player.currentSource());
  // What now plays it was made with the source, but Video.js counts it as still changing for a moment, which can be past
  // the last event a `play()` waiting for it tries again on, so it never played
  player.changingSrc_ = false;
  for (const middleware of player.middleware_) middleware.setTech?.(player.tech(true));
}

/**
 * Let the player's next source load on the Chromecast, starting from `start` (seconds into the scene, whatever clip of
 * it the player plays), rather than in the browser.
 */
function allowChromecast(player: PlayerWithChromecast, { start, play }: { start: number; play: boolean }) {
  if (castingPlayer && castingPlayer !== player) releaseChromecast(castingPlayer);
  castingPlayer = player;
  startingToPlay = play;
  let first = true;
  player.options_.techOrder = ["chromecast", "html5"];
  player.options_.chromecast = {
    ...player.options_.chromecast,
    muted: player.muted(),
    modifyLoadRequestFn: (request) => {
      // Later loads (e.g. playing again after it ended) are from a time in the player's clip
      request.currentTime = first ? start : (player.startOffset?.() ?? 0) + request.currentTime;
      if (first) request.autoplay = play;
      first = false;
      return request;
    },
  };
  player.one("dispose", () => {
    if (castingPlayer !== player) return;
    getChromecastTech(player)?._clearSessionTimeout();
    castingPlayer = null;
  });
}

/**
 * Move the Chromecast to the player's video, from whichever has it.
 *
 * @param defaultStart - Where to start (seconds into the scene) if the video hasn't got anywhere yet
 * @see docs/video-player.md § "Chromecast following the feed"
 */
export function takeChromecast(
  videoJsPlayer: VideoJsPlayer,
  { defaultStart, play }: { defaultStart: number; play: boolean },
) {
  const player = videoJsPlayer as PlayerWithChromecast;
  if (castingPlayer === player) return;
  // An unloaded video would otherwise still be waiting to be loaded again, into an element that's gone
  player.enableLoading?.();
  const start = getVideoElement(player)?.currentTime || defaultStart;
  allowChromecast(player, { start, play });
  // Where the player says it is until the Chromecast has loaded
  player.cache_.currentTime = start;
  reloadTech(player);
}

/**
 * Have the player play in the browser again, without stopping what's on the Chromecast: that carries on until another
 * player takes it. Has to be done before pausing the player, which would otherwise pause the Chromecast.
 */
export function releaseChromecast(videoJsPlayer: VideoJsPlayer) {
  const player = videoJsPlayer as PlayerWithChromecast;
  if (castingPlayer !== player) return;
  castingPlayer = null;
  player.options_.techOrder = ["html5"];
  const tech = getChromecastTech(player);
  if (!tech) return;
  // Once disconnected the Chromecast may no longer say, so where the player last was (in its clip)
  const time = tech.currentTime() || (player.startOffset?.() ?? 0) + player.cache_.currentTime;
  tech._clearSessionTimeout();
  reloadTech(player);
  // If it was still loading it hears how that went later, and would trigger events on what's been disposed of
  tech.trigger = () => {};
  tech.triggerReady = () => {};
  const video = getVideoElement(player);
  if (video) video.currentTime = time;
}

/**
 * Move the player's video on to a Chromecast when it connects to one, and back to the browser when it's disconnected.
 */
export function trackChromecastConnection(videoJsPlayer: VideoJsPlayer, onChange: (connected: boolean) => void) {
  const player = videoJsPlayer as PlayerWithChromecast;
  // We move the player's video ourselves: the plugin's way changes over a moment after it's asked to play again, leaving
  // it stopped, and on disconnecting reloads every player's video, though only one was on the Chromecast
  const stopPluginReloading = () => {
    if (player.chromecastSessionManager) player.chromecastSessionManager._reloadTech = () => {};
  };
  // Its state as last heard, as the Chromecast's own is gone once it's disconnected
  const isPlaying = () => player.hasClass("vjs-playing") || (castingPlayer === player && startingToPlay);
  const onStartedOrPaused = () => {
    if (castingPlayer === player) startingToPlay = false;
  };
  player.on(["playing", "pause"], onStartedOrPaused);
  const onConnected = () => {
    stopPluginReloading();
    const play = isPlaying();
    // (Already on one, if it's changing to another)
    releaseChromecast(player);
    takeChromecast(player, { defaultStart: player.startOffset?.() ?? 0, play });
    onChange(true);
  };
  const onDisconnected = () => {
    stopPluginReloading();
    const play = isPlaying();
    if (castingPlayer === player) {
      releaseChromecast(player);
      if (play) void player.play();
    }
    onChange(false);
  };
  // The Chromecast doesn't loop, and the plugin would disconnect it 10s after the video ended
  const onEnded = () => {
    if (castingPlayer === player && player.options_.loop) void player.play();
  };
  player.on("ended", onEnded);
  player.on("chromecastConnected", onConnected);
  player.on("chromecastDisconnected", onDisconnected);
  return () => {
    if (player.isDisposed()) return;
    player.off(["playing", "pause"], onStartedOrPaused);
    player.off("ended", onEnded);
    player.off("chromecastConnected", onConnected);
    player.off("chromecastDisconnected", onDisconnected);
  };
}
