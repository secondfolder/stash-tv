/**
 * How much converting Stash's server turned out to manage when it couldn't keep up, for the whole feed, so that the next
 * video's started with something easier.
 *
 * @see docs/video-player.md § "Videos that fall behind"
 */

/** It may only have been busy */
const recentFor = 60 * 60 * 1000;

let noted: { managed: number; notedAt: number } | null = null;

/** @param managed In weak servers' worth (see `shareOfTime()`) */
export function noteServerSpeed(managed: number, now = performance.now()) {
  noted = { managed, notedAt: now };
}

export function getServerSpeed(now = performance.now()): number | null {
  return noted && now - noted.notedAt <= recentFor ? noted.managed : null;
}

export function forgetServerSpeed() {
  noted = null;
}
