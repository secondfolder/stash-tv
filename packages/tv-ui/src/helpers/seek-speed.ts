import { roundTo, roundToNearest } from ".";

/**
 * Seeking through a video at a speed, for the jump menu, the arrow keys and gamepads. A speed is how many seconds of
 * the video pass per second: 1 is normal, negative is backwards. @see docs/video-player.md § "Gestures"
 */

/** Which third of the video a gesture started in */
export type GestureArea = "left" | "middle" | "right";

/** The icons the feedback overlay shows for a seek */
export type SeekIcon = "play" | "forward" | "backward" | "pause";

/** The fastest speed a video is played at: faster, its time is skipped instead */
const maxPlayedSpeed = 5;

/** How long a press has to last to be a hold, which opens the jump menu, rather than a tap */
export const holdDelay = 250;

/**
 * Rounds a speed that can be anything (a gamepad stick's) to one of the steps it's shown and seeked at: tenths around
 * normal speed, then whole numbers, then steps of 5, 15, 30 and 60
 */
export function roundSeekSpeed(speed: number): number {
  const absSpeed = Math.abs(speed);
  if (absSpeed > 120) return roundToNearest(speed, 60);
  if (absSpeed > 60) return roundToNearest(speed, 30);
  if (absSpeed > 15) return roundToNearest(speed, 15);
  if (absSpeed > 5) return roundToNearest(speed, 5);
  if (speed > 2 || speed < -1) return roundTo(speed, 0);
  return roundTo(speed, 1);
}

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

/**
 * The speed of a gamepad control bound to seeking (a stick direction or trigger) pushed or pressed `deflection` of the
 * way (negative to seek backwards, positive forwards): 1.5x either way just past the deadzone, changed by the
 * 4th power of how much further it's pushed (a quarter of the way further changes it by 1, all of the way by 256), by
 * at most a third of the video's duration. 0 in the deadzone.
 */
export function analogSeekSpeed(deflection: number, duration: number) {
  const distance = Math.abs(deflection);
  if (distance < analogDeadzone) return 0;
  const pushedFurther = Math.min(1, (distance - analogDeadzone) / (1 - analogDeadzone));
  return Math.sign(deflection) * (1.5 + Math.min(duration / 3, (pushedFurther * 4) ** 4));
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
export function seekFeedback(speed: number): { text: string, icon: SeekIcon } {
  if (!speed) return { text: "", icon: "pause" };
  return { text: formatSpeed(speed), icon: isPlayedSpeed(speed) ? "play" : speed > 0 ? "forward" : "backward" };
}
