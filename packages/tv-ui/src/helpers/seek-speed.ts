/**
 * Seeking through a video at a speed, for the hold list, the arrow keys and gamepads. A speed is how many seconds of
 * the video pass per second: 1 is normal, negative is backwards. @see docs/video-player.md § "Gestures"
 */

/** Which third of the video a gesture started in */
export type GestureArea = "left" | "middle" | "right";

/** The icons the feedback overlay shows for a seek */
export type SeekIcon = "play" | "forward" | "backward" | "pause";

/** The fastest speed a video is played at: faster, its time is skipped instead */
const maxPlayedSpeed = 5;

/** How long a press has to last to be a hold, which opens the hold list, rather than a tap */
export const holdDelay = 250;

/** The third of an element of the given width that a point `x` across it is in */
export function gestureArea(x: number, width: number): GestureArea {
  if (x / width < 1 / 3) return "left";
  if (x / width > 2 / 3) return "right";
  return "middle";
}

/**
 * How far a gamepad's stick has to be pushed (or trigger pressed), of the way from 0 to 1, before it counts: a stick at
 * rest rarely reads exactly 0
 */
export const analogDeadzone = 0.2;

/** How far past the edge of a rate's share of the way a control has to move for the next, so it doesn't flicker */
const analogRateLeeway = 0.02;

/**
 * Which of a video's rates (their number, fastest first) a gamepad control bound to seeking (a stick direction or
 * trigger) pushed or pressed `amount` of the way, from 0 to 1, seeks at: each has an equal share of the way past the
 * deadzone, from the slowest to the fastest. `previous` is the one it was at. Null with no rates.
 */
export function analogRateIndex(previous: number | null, amount: number, rateCount: number): number | null {
  if (!rateCount) return null;
  const indexAt = (amount: number) => {
    const pushed = Math.max(0, (amount - analogDeadzone) / (1 - analogDeadzone));
    return rateCount - 1 - Math.min(rateCount - 1, Math.floor(pushed * rateCount));
  };
  const nearPrevious =
    previous !== null &&
    [amount - analogRateLeeway, amount + analogRateLeeway].some((amount) => indexAt(amount) === previous);
  return nearPrevious ? previous : indexAt(amount);
}

/** Whether a video seeking at a speed plays at it, rather than being paused and its time skipped */
export function isPlayedSpeed(speed: number) {
  return speed >= 0.1 && speed < maxPlayedSpeed;
}

/** Whether to show the progress bar's thumbnail preview while seeking at a speed */
export function showsThumbnail(speed: number) {
  return speed > maxPlayedSpeed || speed < -2;
}

/** A speed as it's shown: "1.5x", or "−4x" for rewinding */
export function formatSpeed(speed: number): string {
  return `${speed < 0 ? "−" : ""}${Math.abs(speed)}x`;
}

/** What the feedback overlay shows while seeking at a speed: "1.5x", "−4x", or nothing at 0 */
export function seekFeedback(speed: number): { text: string; icon: SeekIcon } {
  if (!speed) return { text: "", icon: "pause" };
  return { text: formatSpeed(speed), icon: isPlayedSpeed(speed) ? "play" : speed > 0 ? "forward" : "backward" };
}
