import { sortMarkersByStartTime } from "./markers";

/**
 * What the jump menu and the jump and skim lists offer for a video: how far to jump, and how fast to skim.
 *
 * @see docs/video-player.md § "Jumps and skim rates"
 */

export type JumpDirection = "forwards" | "backwards";

/** A way to jump: by a length of time, by one frame, or to the next (or previous) marker */
export type JumpOption = {
  /** Unique among a video's options */
  id: string;
  /** What it's called in the lists */
  label: string;
  /** What it's called in the pie, where there's less room */
  shortLabel: string;
} & ({ kind: "time", seconds: number } | { kind: "frame", frameRate: number } | { kind: "marker" });

/** The frame rate assumed for a scene Stash doesn't know the frame rate of */
const defaultFrameRate = 30;

/** The fixed jump every video has, and the one the jump list starts on */
export const shortestFixedJump = 5;
const longerFixedJumps = [10, 30, 60];
const percentageJumps = [20, 10, 5, 1];
const slowSkimRates = [4, 2, 1.5];
/** ...and those offered up to the fastest for its length, each about 3 times the last */
const fastSkimRates = [10, 30, 100, 300, 1000, 3000];
/** How long the fastest rate takes to go through the whole video, roughly, in seconds */
const fastestSkimTime = 5;
/** How many times faster than the last a rate has to be to be worth offering */
const smallestRateStep = 1.5;

const timeOption = (seconds: number, label: string): JumpOption =>
  ({ id: label, kind: "time", seconds, label, shortLabel: label });
const fixedOption = (seconds: number) => timeOption(seconds, seconds >= 60 ? `${seconds / 60}m` : `${seconds}s`);

/**
 * The jumps to offer for a video, biggest first, as the rates are fastest first, so up is always more and down less:
 * percentages of it (only those well past the longest fixed jump), fixed lengths (only those that are a small enough
 * part of it), a frame, and the next marker if it has any.
 */
export function jumpOptions(
  duration: number,
  { frameRate, hasMarkers }: { frameRate?: number | null, hasMarkers: boolean },
): JumpOption[] {
  const fixed = [shortestFixedJump, ...longerFixedJumps.filter((seconds) => seconds <= duration / 4).slice(-2)];
  const longestFixed = fixed[fixed.length - 1];
  return [
    ...percentageJumps
      .filter((percent) => (percent / 100) * duration > 1.5 * longestFixed)
      .map((percent) => timeOption((percent / 100) * duration, `${percent}%`)),
    ...fixed.reverse().map(fixedOption),
    { id: "frame", kind: "frame", frameRate: frameRate || defaultFrameRate, label: "1 frame", shortLabel: "1f" },
    ...(hasMarkers ? [{ id: "marker", kind: "marker", label: "Marker", shortLabel: "Marker" } as const] : []),
  ];
}

/**
 * The rates to offer skimming a video at, fastest first. The fastest goes through all of it in around 5 seconds, as a
 * round number. A short one still has the slower rates it lasts at least 2 seconds at.
 */
export function skimRates(duration: number): number[] {
  const slow = slowSkimRates.filter((rate) => duration / rate >= 2);
  const fastest = roundToOneDigit(duration / fastestSkimTime);
  if (fastest < slowSkimRates[0] * smallestRateStep) return slow;
  const between = fastSkimRates.filter((rate) => rate * smallestRateStep <= fastest);
  return [fastest, ...between.reverse(), ...slow];
}

/** To one significant digit: 2880 to 3000 */
const roundToOneDigit = (value: number) => Number(value.toPrecision(1));

/**
 * The time to move to for a jump of one frame: the middle of the frame, as a time on the edge between two can show
 * either
 */
export function frameJumpTime(currentTime: number, frameRate: number, direction: JumpDirection): number {
  // (A time meant to be the start of a frame can be a hair before it)
  const currentFrame = Math.floor(currentTime * frameRate + 0.001);
  return Math.max(0, (currentFrame + (direction === "forwards" ? 1 : -1) + 0.5) / frameRate);
}

/** How long a marker has to have been playing before jumping back goes to it, rather than to the one before */
const markerGraceSeconds = 2;

/**
 * The marker a jump goes to from `currentTime`: the next one, or the one before (the one playing, once it's been
 * playing a moment), or null if there's none that way
 */
export function markerToJumpTo<Marker extends Parameters<typeof sortMarkersByStartTime>[0][number]>(
  markers: readonly Marker[],
  currentTime: number,
  direction: JumpDirection,
): Marker | null {
  const sorted = sortMarkersByStartTime(markers);
  if (direction === "forwards") return sorted.find((marker) => marker.seconds > currentTime + 0.1) ?? null;
  return sorted.reverse().find((marker) => marker.seconds < currentTime - markerGraceSeconds) ?? null;
}
