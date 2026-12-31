/**
 * How fast the connection to Stash has been lately, noted from the videos played, for the whole feed.
 *
 * @see docs/video-player.md § "How fast the connection is"
 */

export type ConnectionVerdict = "fast-enough" | "slow" | "unknown";

type NotedSpeed = {
  bitsPerSecond: number;
  /** Whether it may be faster than this: a browser that's loaded enough of a video stops, however fast it could go */
  atLeast: boolean;
  notedAt: number;
};

const recentFor = 5 * 60 * 1000;

let noted: NotedSpeed | null = null;

function getRecent(now: number) {
  return noted && now - noted.notedAt <= recentFor ? noted : null;
}

export function noteConnectionSpeed(speed: Omit<NotedSpeed, "notedAt">, now = performance.now()) {
  const recent = getRecent(now);
  // Having gone faster lately says more than going at least this fast
  if (speed.atLeast && recent && recent.bitsPerSecond > speed.bitsPerSecond) return;
  noted = { ...speed, notedAt: now };
}

export function forgetConnectionSpeed() {
  noted = null;
}

/** Whether the connection is fast enough for a video needing this speed, in bits a second */
export function judgeConnection(neededBitsPerSecond: number | null, now = performance.now()): ConnectionVerdict {
  const recent = getRecent(now);
  if (!recent || !neededBitsPerSecond) return "unknown";
  if (recent.bitsPerSecond >= neededBitsPerSecond) return "fast-enough";
  return recent.atLeast ? "unknown" : "slow";
}

let watching = false;

/** Forgets the speed when the browser says the network's changed. (Safari only says when it's gone) */
export function watchForNetworkChanges() {
  if (watching) return;
  watching = true;
  window.addEventListener("offline", forgetConnectionSpeed);
  if ("connection" in navigator && navigator.connection instanceof EventTarget) {
    let type = getNetworkType();
    // It also changes whenever the browser revises its estimate of the speed
    navigator.connection.addEventListener("change", () => {
      if (getNetworkType() === type) return;
      type = getNetworkType();
      forgetConnectionSpeed();
    });
  }
}

function getNetworkType(): unknown {
  const connection: unknown = "connection" in navigator ? navigator.connection : null;
  return typeof connection === "object" && connection !== null && "type" in connection ? connection.type : undefined;
}
