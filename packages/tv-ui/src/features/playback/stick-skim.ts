import type { JumpDirection } from "../../shared/helpers/jump-options";

/**
 * Skimming with a gamepad's stick by its angle: to the right plays and to the left rewinds, faster the higher up it
 * points.
 *
 * @see docs/gamepad.md § "Playback rates with a stick"
 */

/** How far a stick has to be pushed to skim, and how far back it has to come to stop */
const stickPushAt = 0.5;
const stickReleaseAt = 0.3;
/** How far past the edge of a rate's slice it has to turn for the next, so it doesn't flicker between them, in degrees */
const rateLeeway = 3;
/** How far past straight up (or down) it has to turn to go the other way: up there it's between the fastest each way */
const directionLeeway = 10;

/** What a stick's skimming at: a rate, by its index in those offered, and which way */
export type StickSkim = { direction: JumpDirection; index: number };

/**
 * What a stick pushed to `x`, `y` (each from -1 to 1, down being positive) skims at, of `rateCount` rates, fastest
 * first, or null for nothing. `previous` is what it was skimming at.
 */
export function stickSkim(
  previous: StickSkim | null,
  { x, y }: { x: number; y: number },
  rateCount: number,
): StickSkim | null {
  const amount = Math.hypot(x, y);
  if (!rateCount || amount < (previous ? stickReleaseAt : stickPushAt)) return null;
  // On its way back to the middle, where its angle means little
  if (previous && amount < stickPushAt) return previous;

  // From the horizontal on the side it's skimming to: -90 is straight up, 90 straight down, and past those the other side
  const sign = (previous?.direction ?? (x >= 0 ? "forwards" : "backwards")) === "forwards" ? 1 : -1;
  const angle = (Math.atan2(y, x * sign) * 180) / Math.PI;
  const direction =
    previous && Math.abs(angle) <= 90 + directionLeeway ? previous.direction : x >= 0 ? "forwards" : "backwards";
  const fromSide =
    direction === previous?.direction
      ? Math.max(-90, Math.min(90, angle))
      : (Math.atan2(y, Math.abs(x)) * 180) / Math.PI;
  const index = Math.min(rateCount - 1, Math.floor((fromSide + 90) / (180 / rateCount)));
  if (previous?.direction === direction && previous.index !== index) {
    const sliceSize = 180 / rateCount;
    const middle = -90 + sliceSize * (previous.index + 0.5);
    if (Math.abs(fromSide - middle) < sliceSize / 2 + rateLeeway) return previous;
  }
  return { direction, index };
}
