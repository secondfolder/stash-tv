/** By now, some of what's there has come over even a slow connection, if that's what it's waiting for */
export const slowSeekAfter = 4000;
/** `progress` events come about three times a second while anything's arriving */
const stillArriving = 4;
/** What's loaded to get to a place can start this much before it, in seconds, at the keyframe it's decoded from */
const leadUp = 15;
/** This close to a place, in seconds, is as good as there */
export const nearby = 1;

/**
 * Whether it's the browser that's slow to get to a place in the original, rather than what's there being slow to load:
 * either it has what it needs and still isn't there, or more keeps arriving and none of it's for there.
 *
 * @param arrivals How many times more of the video has arrived during this wait
 * @see docs/video-player.md § "Videos that are slow to seek"
 */
export function isSlowSeek(
  element: Pick<HTMLVideoElement, "seeking" | "currentTime" | "buffered" | "networkState">,
  waited: number,
  arrivals: number,
): boolean {
  const { seeking, currentTime: place, buffered, networkState } = element;
  if (!seeking || place <= nearby || waited < slowSeekAfter) return false;
  const hasNear = Array.from({ length: buffered.length }).some(
    (_, i) => buffered.start(i) <= place + nearby && buffered.end(i) >= place - leadUp,
  );
  return hasNear ? networkState === HTMLMediaElement.NETWORK_IDLE : arrivals >= stillArriving;
}
