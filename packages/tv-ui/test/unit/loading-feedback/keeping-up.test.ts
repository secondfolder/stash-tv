import { describe, expect, it } from "vitest";
import { KeepingUp } from "../../../src/features/playback/LoadingFeedback/keeping-up";

/** @see docs/video-player.md § "Videos that fall behind" */

/** Plays it, checking every half a second, and gives the last verdict */
function watch(
  seconds: number,
  at: (second: number) => { time: number; loadedTo: number; rate?: number },
  keepingUp = new KeepingUp(),
) {
  let last: ReturnType<KeepingUp["check"]> = null;
  for (let second = 0; second <= seconds; second += 0.5) {
    last =
      keepingUp.check(
        { rate: 1, ahead: at(second).loadedTo - at(second).time, ...at(second) },
        10_000 + second * 1000,
      ) ?? last;
  }
  return last;
}

describe("Whether a video keeps up", () => {
  it("isn't known until it's been watched for 12 seconds", () => {
    expect(watch(11, (s) => ({ time: s * 0.5, loadedTo: s * 0.5 }))).toBeNull();
    expect(watch(13, (s) => ({ time: s * 0.5, loadedTo: s * 0.5 }))).toMatchObject({ fallingBehind: true });
  });

  it("gives how fast it arrives, though that's a few seconds at a time", () => {
    const verdict = watch(13, (s) => ({ time: s * 0.5, loadedTo: Math.floor((s * 0.5) / 2) * 2 + 2 }));
    expect(verdict?.fallingBehind).toBe(true);
    expect(verdict?.speed).toBeCloseTo(0.5, 0);
  });

  // As Firefox had it with a server that managed about 0.7
  it("isn't taken in by blocks that came close together at first", () => {
    const blocks = [0, 0, 2, 14, 24, 34, 48];
    const loadedTo = (s: number) => blocks.filter((at) => at <= s).length * 8.3;
    const at = (s: number) => ({ time: Math.min(s, loadedTo(s) - 8.3), loadedTo: loadedTo(s), ahead: 0 });
    const verdict = watch(47, at);
    expect(verdict?.fallingBehind).toBe(true);
    expect(verdict?.speed).toBeGreaterThan(0.6);
    expect(verdict?.speed).toBeLessThan(0.85);
  });

  it("doesn't count how long it took to start", () => {
    const play = (s: number) => Math.max(0, s - 10);
    expect(watch(24, (s) => ({ time: play(s), loadedTo: play(s) + 1 }))).toMatchObject({ fallingBehind: false });
  });

  it("goes by how fast it's meant to play", () => {
    const at = (s: number) => ({ time: s, loadedTo: s + 0.5 });
    expect(watch(13, at)).toMatchObject({ fallingBehind: false });
    expect(watch(13, (s) => ({ ...at(s), rate: 2 }))).toMatchObject({ fallingBehind: true });
  });

  it("isn't behind if there's plenty loaded, as it isn't that it's waiting for", () => {
    expect(watch(13, (s) => ({ time: s * 0.5, loadedTo: 60 }))).toMatchObject({ fallingBehind: false });
  });
});
