import { getLogger } from "@logtape/logtape";

const logger = getLogger(["stash-tv", "thumbnails-vtt"]);

/**
 * A frame from a scene's sprite sheet: when it's from, and where it is in the sprite.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
export type SpriteFrame = {
  /** Seconds into the scene */
  start: number;
  end: number;
  /** The sprite sheet's URL */
  image: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

function seconds(timestamp: string): number | undefined {
  const parts = timestamp.trim().split(":").map(Number);
  if (parts.some((part) => isNaN(part))) return undefined;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/**
 * The frames in a thumbnails VTT, as Stash generates for a scene's sprite (`paths.vtt`): each cue a time range and a
 * part of the sprite (`sprite.jpg#xywh=x,y,w,h`). The sprite's URL is resolved against the VTT's own.
 */
export function parseThumbnailsVtt(text: string, vttUrl: string): SpriteFrame[] {
  const frames: SpriteFrame[] = [];
  for (const cue of text.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = cue
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    const target = lines[timingIndex + 1];
    if (timingIndex < 0 || !target) continue;
    const [from, to] = lines[timingIndex].split("-->").map((part) => seconds(part.trim().split(/\s+/)[0]));
    const match = target.match(/^(.*)#xywh=(\d+),(\d+),(\d+),(\d+)$/);
    if (from === undefined || to === undefined || !match) continue;
    let image: string;
    try {
      image = new URL(match[1], vttUrl).toString();
    } catch {
      continue;
    }
    frames.push({
      start: from,
      end: to,
      image,
      x: Number(match[2]),
      y: Number(match[3]),
      width: Number(match[4]),
      height: Number(match[5]),
    });
  }
  return frames;
}

/** The size of the sprite sheet the frames come from, as far as they cover it */
export function spriteSize(frames: readonly SpriteFrame[]): { width: number; height: number } {
  return {
    width: Math.max(0, ...frames.map((frame) => frame.x + frame.width)),
    height: Math.max(0, ...frames.map((frame) => frame.y + frame.height)),
  };
}

/** The frame showing `time` (seconds into the scene): the last one starting at or before it */
export function frameIndexAt(frames: readonly SpriteFrame[], time: number): number {
  let found = 0;
  frames.forEach((frame, index) => {
    if (frame.start <= time) found = index;
  });
  return found;
}

/**
 * The steps through `count` frames (showing every one, every second...) up to `maxStep` that each show a different
 * number of them: the smallest step for each number, from every frame (1) up. Showing every ninth or every tenth of 81
 * frames shows 9 either way, so only every ninth is one.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
export function frameSteps(count: number, maxStep: number): number[] {
  const steps: number[] = [];
  let shown = Infinity;
  for (let step = 1; step <= maxStep; step++) {
    const showing = Math.ceil(Math.max(1, count) / step);
    if (showing < shown) steps.push(step);
    shown = showing;
  }
  return steps;
}

/**
 * The step of `steps` (from `frameSteps()`) that shows as many frames of `count` as `step` does, or the nearest it
 * can: a saved step may show the same number as a smaller one, for this video
 */
export function frameStepFor(steps: readonly number[], count: number, step: number): number {
  const showing = Math.ceil(Math.max(1, count) / step);
  return (
    steps.find((candidate) => Math.ceil(Math.max(1, count) / candidate) <= showing) ?? steps[steps.length - 1] ?? 1
  );
}

/** Every `step`th frame, each standing for those it skips: from its start to the last one's end */
export function everyNthFrame<Frame extends SpriteFrame>(frames: readonly Frame[], step: number): Frame[] {
  if (step <= 1) return [...frames];
  const shown: Frame[] = [];
  for (let index = 0; index < frames.length; index += step) {
    const last = frames[Math.min(frames.length, index + step) - 1];
    shown.push({ ...frames[index], end: last.end });
  }
  return shown;
}

const frameCache = new Map<string, Promise<SpriteFrame[]>>();

/**
 * A scene's sprite frames, asked for once. Stash gives `paths.vtt` even with no sprite generated, answering it with a
 * 404: then there are none. Any other failure isn't remembered, so they're asked for again the next time.
 */
export function loadSpriteFrames(vttUrl: string): Promise<SpriteFrame[]> {
  let frames = frameCache.get(vttUrl);
  if (!frames) {
    frames = fetch(vttUrl)
      .then((response) => {
        if (response.status === 404) return "";
        if (!response.ok) throw new Error(`Stash answered with ${response.status}`);
        return response.text();
      })
      .then((text) => parseThumbnailsVtt(text, vttUrl))
      .catch((error) => {
        logger.warn("Couldn't load the scene's thumbnails VTT {*}", { vttUrl, error });
        frameCache.delete(vttUrl);
        return [];
      });
    frameCache.set(vttUrl, frames);
  }
  return frames;
}
