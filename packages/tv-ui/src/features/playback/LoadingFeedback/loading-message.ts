import type { ChunkVerdict } from "./chunk-timings";
import type { ConnectionVerdict } from "./connection-speed";
import type { FailureCause } from "./failure-cause";
import { slowSeekAfter } from "./slow-seek";
import type { StreamWork } from "./stream-work";

/**
 * What to tell the user about a video that isn't playing, from what's known about it. Each message is only as definite
 * as what's behind it.
 *
 * @see docs/video-player.md § "Loading messages"
 */

export type LoadingButton =
  "skip" | "lower-quality" | "another-version" | "try-again" | "reload-page" | "keep-place" | "from-start";

export type LoadingMessage = {
  text: string;
  /** Said in smaller text under it */
  detail?: string;
  buttons: LoadingButton[];
  /** Whether the user can close it: one that stays while the video plays */
  dismissible?: boolean;
};

export type LoadingSituation = {
  /** How long the video has been meant to be playing but hasn't moved, in milliseconds. 0 if it's playing */
  waited: number;
  /** Whether it keeps stopping */
  keepsStopping: boolean;
  /** Whether it's been playing slower than it should for a while, as it arrives too slowly */
  fallingBehind: boolean;
  /** How much is loaded past where the video is, in seconds */
  bufferedAhead: number;
  /** Whether it's on its way to another place in the original */
  seeking: boolean;
  /** Where it's going, such as "9:00", if the browser's slow to get there */
  slowSeekTo: string | null;
  /** Where it's playing from, such as "9:00", if the browser's shown no picture since */
  noPictureFrom: string | null;
  /** Where it's going, if it's been switched to a stream that should get there sooner */
  keepingPlace: string | null;
  /** Whether it's been switched to a lower quality as the one before fell behind */
  loweringToKeepUp: boolean;
  /** Whether it's playing a stream it was switched to as the original was slow to seek */
  insteadOfOriginal: boolean;
  work: StreamWork;
  chunks: ChunkVerdict;
  connection: ConnectionVerdict;
  /** Why the original can't be played, if it needs converting for a reason we know */
  conversionReason: string | null;
  heavyToConvert: boolean;
  /** What could be done about it */
  hasLowerQuality: boolean;
  hasAnotherVersion: boolean;
  canKeepPlace: boolean;
  /** Whether there's any point in going back to the start */
  canStartOver: boolean;
  failure: FailureCause | null;
  /** Whether the browser says there's no network */
  offline: boolean;
};

export const messageAfter = 3000;
export const buttonsAfter = 5000;
export const longWaitAfter = 10_000;
/** However slow the connection is, the start may be worth having instead by now */
export const startOverAfter = 12_000;
/** With this much loaded, in seconds, it isn't loading that's holding the video up */
const plentyBuffered = 5;

export function getLoadingMessage(situation: LoadingSituation): LoadingMessage | null {
  const message =
    getFailureMessage(situation) ??
    getKeepsStoppingMessage(situation) ??
    getNoPictureMessage(situation) ??
    getSwitchingMessage(situation) ??
    getWaitingMessage(situation) ??
    null;
  if (!message) return null;
  return { ...message, buttons: message.buttons.filter((button) => isButtonUsable(button, situation)) };
}

function isButtonUsable(button: LoadingButton, situation: LoadingSituation) {
  if (button === "lower-quality") return situation.hasLowerQuality;
  if (button === "another-version") return situation.hasAnotherVersion;
  if (button === "keep-place") return situation.canKeepPlace;
  if (button === "from-start") return situation.canStartOver;
  return true;
}

function getFailureMessage({ failure, offline }: LoadingSituation): LoadingMessage | null {
  switch (failure) {
    case null:
      return null;
    case "missing-file":
      return { text: "Stash can't find this video's file", buttons: ["skip"] };
    case "conversion-timed-out":
      return {
        text: "Stash took too long to convert this video",
        buttons: ["try-again", "lower-quality", "skip"],
      };
    case "conversion-failed":
      return { text: "Stash couldn't convert this video", buttons: ["try-again", "skip"] };
    case "no-cache-folder":
      return {
        text: "Stash can't convert this video to this format because its cache folder isn't set",
        buttons: ["another-version", "skip"],
      };
    case "not-converting":
      return { text: "Stash isn't able to convert videos at the moment", buttons: ["try-again", "skip"] };
    case "refused":
      return {
        text: "Stash refused to send this video",
        detail: "You may need to log in again",
        buttons: ["reload-page"],
      };
    case "unreachable":
      return {
        text: "Can't reach Stash",
        ...(offline ? { detail: "You may be offline" } : {}),
        buttons: ["try-again"],
      };
    case "stopped-loading":
      return { text: "This video stopped loading", buttons: ["try-again", "skip"] };
    case "picked-stream":
      return { text: "This version of the video wouldn't play", buttons: ["another-version", "skip"] };
    case "unplayable":
      return {
        text: "This video wouldn't play",
        detail: "It may be damaged, or in a format your browser can't play",
        buttons: ["try-again", "skip"],
      };
    case "preview":
      return { text: "This preview wouldn't play", buttons: ["skip"] };
  }
}

/**
 * What's slow, as far as we can tell. The connection comes first: it's only called slow having been seen to be, while a
 * video that's being converted may be waiting for anything.
 */
function getSlowPart({ work, chunks, connection }: LoadingSituation): "connection" | "server" | null {
  if (chunks === "connection" || chunks === "both" || connection === "slow") return "connection";
  if (work !== "none" && (chunks === "server" || connection === "fast-enough")) return "server";
  return null;
}

/** Skip, and a lower quality only if that may help. A video that's only repackaged would have to be re-encoded for one */
function getWaitingButtons(situation: LoadingSituation, first: "skip" | "lower-quality"): LoadingButton[] {
  const lowerMayHelp = situation.work === "re-encode" || getSlowPart(situation) === "connection";
  if (!lowerMayHelp) return ["skip"];
  return first === "skip" || situation.heavyToConvert ? ["skip", "lower-quality"] : ["lower-quality", "skip"];
}

function getKeepsStoppingMessage(situation: LoadingSituation): LoadingMessage | null {
  if (!situation.keepsStopping && !situation.fallingBehind) return null;
  const buttons = getWaitingButtons(situation, "lower-quality");
  // The original plays well from its start, whatever's slow
  if (situation.insteadOfOriginal) buttons.splice(-1, 0, "from-start");
  // A few stops could be anything, however fast the connection is, unless Stash's chunks were seen to be slow
  const isServer =
    situation.chunks === "server" ||
    (situation.fallingBehind && situation.chunks === "unknown" && situation.connection === "fast-enough");
  if (situation.work !== "none" && isServer) {
    return {
      text: "Stash doesn't seem able to convert this video fast enough",
      ...(situation.conversionReason ? { detail: situation.conversionReason } : {}),
      buttons,
      dismissible: true,
    };
  }
  if (situation.chunks !== "both" && getSlowPart(situation) === "connection") {
    return {
      text: "This video is arriving too slowly for this quality",
      detail: "It may be your connection",
      buttons,
      dismissible: true,
    };
  }
  return { text: "This video is loading too slowly to play smoothly", buttons, dismissible: true };
}

function getNoPictureMessage({ noPictureFrom }: LoadingSituation): LoadingMessage | null {
  if (!noPictureFrom) return null;
  return {
    text: `Your browser isn't showing a picture from ${noPictureFrom} in this video`,
    buttons: ["keep-place", "from-start", "skip"],
    dismissible: true,
  };
}

function getSwitchingMessage({
  waited,
  slowSeekTo,
  keepingPlace,
  loweringToKeepUp,
}: LoadingSituation): LoadingMessage | null {
  const detail = waited >= longWaitAfter ? { detail: "This is taking a while" } : {};
  if (slowSeekTo) {
    return {
      text: `Your browser is slow to get to ${slowSeekTo} in this video`,
      ...detail,
      buttons: ["keep-place", "from-start", "skip"],
    };
  }
  if (!keepingPlace && !loweringToKeepUp) return null;
  const buttons: LoadingButton[] = waited >= buttonsAfter ? ["skip"] : [];
  return {
    text: `Lowering the quality to ${loweringToKeepUp ? "play this video smoothly" : `get to ${keepingPlace} sooner`}`,
    ...detail,
    buttons: waited >= startOverAfter ? ["from-start", ...buttons] : buttons,
  };
}

function getWaitingMessage(situation: LoadingSituation): LoadingMessage | null {
  // By the second of these it's known whether it's the seeking that's slow
  if (situation.waited < (situation.seeking ? slowSeekAfter : messageAfter)) return null;
  if (!situation.seeking && situation.bufferedAhead >= plentyBuffered) {
    return { text: "Your device seems to be struggling to play this video", buttons: ["lower-quality", "skip"] };
  }
  const details: string[] = [];
  const slowPart = getSlowPart(situation);
  let text = "This video is still loading…";
  if (slowPart === "connection") {
    text = "Your connection to Stash seems slow";
  } else if (slowPart === "server") {
    text = `Stash is probably still ${situation.work === "re-encode" ? "converting" : "preparing"} this video`;
    if (situation.conversionReason) details.push(situation.conversionReason);
  }
  if (situation.waited >= longWaitAfter) details.unshift("This is taking a while");
  return {
    text,
    ...(details.length ? { detail: details.join(". ") } : {}),
    buttons: [
      ...(situation.waited >= buttonsAfter ? getWaitingButtons(situation, "skip") : []),
      ...(situation.waited >= startOverAfter ? (["from-start"] as const) : []),
    ],
  };
}
