/** How long it's watched before saying, in milliseconds. Stash sends several seconds at a time, so less says little */
const watchFor = 12_000;
/** Playing this much slower than it should is more than a hiccup */
const slow = 0.8;
/** Not checked for this long, there's no telling what happened meanwhile */
const longGap = 2000;
/** What arrives within this long, in milliseconds, came together */
const together = 1500;
/** How long arrivals are gone by for, in milliseconds, and how few of them will do if that's all there were */
const recentFor = 30_000;
const fewestArrivals = 3;
/** With this much loaded, in seconds, it isn't waiting for more */
const plentyLoaded = 5;

type Progress = {
  /** Where the video is, in seconds */
  time: number;
  /** How far it's loaded, in seconds */
  loadedTo: number;
  /** How much of that it can play from where it is, in seconds */
  ahead: number;
  /** How fast it's meant to be playing */
  rate: number;
};

type Verdict = {
  fallingBehind: boolean;
  /** How many seconds of the video arrive each second, or 0 if none have since it started playing */
  speed: number;
};

/**
 * Notices when a video plays slower than it should, as it arrives slower than it plays.
 *
 * The browser needn't say it's waiting: Firefox lets the time creep on with the picture frozen, and says it has enough
 * to play. So this goes by how far the video's got.
 *
 * @see docs/video-player.md § "Videos that fall behind"
 */
export class KeepingUp {
  private checkedAt = 0;
  private firstTime: number | null = null;
  /** Where it's been over the last while, since it started playing */
  private been: { time: number; at: number }[] = [];
  private loadedTo = 0;
  /** When more arrived, and how far it had loaded before that */
  private arrivals: { at: number; before: number }[] = [];

  /** For when it's moved, paused or given another stream */
  startAfresh() {
    this.firstTime = null;
    this.been = [];
  }

  /** @returns How it's done over the last while, once it's been watched for long enough to say */
  check({ time, loadedTo, ahead, rate }: Progress, now: number): Verdict | null {
    if (now - this.checkedAt > longGap) this.startAfresh();
    this.checkedAt = now;
    this.firstTime ??= time;
    if (!this.been.length) {
      // However long it takes to start, that says nothing of how it goes on
      if (time === this.firstTime) return null;
      this.been = [{ time, at: now }];
      this.loadedTo = loadedTo;
      this.arrivals = [];
      return null;
    }
    this.noteArrival(loadedTo, now);
    this.been.push({ time, at: now });
    // The oldest kept is the last from at least that long ago
    while (now - this.been[1].at >= watchFor) this.been.shift();
    const [oldest] = this.been;
    const watched = now - oldest.at;
    if (watched < watchFor) return null;
    const played = time - oldest.time;
    const speed = this.getSpeed(now);
    const isSlow = played < (slow * rate * watched) / 1000;
    return { fallingBehind: isSlow && speed < rate && ahead < plentyLoaded, speed };
  }

  private noteArrival(loadedTo: number, now: number) {
    if (loadedTo <= this.loadedTo) return;
    const last = this.arrivals.at(-1);
    if (!last || now - last.at >= together) this.arrivals.push({ at: now, before: this.loadedTo });
    this.loadedTo = loadedTo;
    while (this.arrivals.length > fewestArrivals && now - this.arrivals[0].at > recentFor) this.arrivals.shift();
  }

  /**
   * Timed from one arrival to another, as going by what's come up to some other moment would count a part of the wait
   * for the next as none at all. But if that's been long in coming, it's slower than it was.
   */
  private getSpeed(now: number) {
    const first = this.arrivals.at(0);
    const last = this.arrivals.at(-1);
    if (!first || !last || first.at === now) return 0;
    const upToNow = ((this.loadedTo - first.before) * 1000) / (now - first.at);
    if (first === last) return upToNow;
    return Math.min(((last.before - first.before) * 1000) / (last.at - first.at), upToNow);
  }
}
