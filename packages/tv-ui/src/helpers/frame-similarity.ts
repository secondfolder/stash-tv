/**
 * How alike a video's frames (from its sprite) look, worked out in the browser, to show the most distinct of them, or
 * the scenes they fall into.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
import type { SpriteFrame } from "./thumbnails-vtt"

/** Each frame is compared shrunk to this, which also smooths out the sprite's JPEG noise */
const SIGNATURE_WIDTH = 16
const SIGNATURE_HEIGHT = 9

/**
 * How different the frames of a scene can look from its first (from 0, the same, to 1): frames further apart than
 * this start a new one. Frames of one shot are usually under about 0.06 apart, and a cut over 0.15
 */
export const SCENE_DIFFERENCE = 0.12

/** A frame shrunk to `SIGNATURE_WIDTH` by `SIGNATURE_HEIGHT`, its red, green and blue from 0 to 1 */
export type FrameSignature = Float32Array

/**
 * Each frame's signature, read from its sprite sheet(s), or nothing if they can't be read: a canvas can't read an
 * image from another origin unless it's sent with CORS headers, so it's tried without them (the browser likely has it
 * cached already, from the progress bar's preview) and then with.
 */
export async function frameSignatures(frames: readonly SpriteFrame[]): Promise<FrameSignature[] | undefined> {
  if (!frames.length || typeof document === "undefined") return undefined
  const canvas = document.createElement("canvas")
  canvas.width = SIGNATURE_WIDTH
  canvas.height = SIGNATURE_HEIGHT
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) return undefined
  const images = new Map<string, HTMLImageElement | undefined>()
  for (const url of new Set(frames.map(frame => frame.image))) {
    images.set(url, await readableImage(url))
  }
  const signatures: FrameSignature[] = []
  for (const frame of frames) {
    const image = images.get(frame.image)
    if (!image) return undefined
    context.drawImage(image, frame.x, frame.y, frame.width, frame.height, 0, 0, SIGNATURE_WIDTH, SIGNATURE_HEIGHT)
    const { data } = context.getImageData(0, 0, SIGNATURE_WIDTH, SIGNATURE_HEIGHT)
    const signature = new Float32Array(SIGNATURE_WIDTH * SIGNATURE_HEIGHT * 3)
    for (let pixel = 0; pixel < SIGNATURE_WIDTH * SIGNATURE_HEIGHT; pixel++) {
      for (let channel = 0; channel < 3; channel++) signature[pixel * 3 + channel] = data[pixel * 4 + channel] / 255
    }
    signatures.push(signature)
  }
  return signatures
}

/**
 * The image at `url`, if its pixels can be read. ⚠️ Each way is tried on a canvas of its own: once a canvas has had an
 * unreadable image drawn on it, it can never be read again
 */
async function readableImage(url: string): Promise<HTMLImageElement | undefined> {
  for (const crossOrigin of [null, "anonymous"]) {
    const image = new Image()
    if (crossOrigin) image.crossOrigin = crossOrigin
    image.src = url
    try {
      await image.decode()
      const probe = document.createElement("canvas").getContext("2d")
      probe?.drawImage(image, 0, 0, 1, 1)
      probe?.getImageData(0, 0, 1, 1)
      if (probe) return image
    } catch {
      // Not loaded, or another origin's without CORS headers (the canvas is tainted): try the next way
    }
  }
  return undefined
}

/** How different two frames look: the mean difference of their pixels' colours, from 0 (the same) to 1 */
export function frameDifference(a: FrameSignature, b: FrameSignature): number {
  let total = 0
  for (let index = 0; index < a.length; index++) total += Math.abs(a[index] - b[index])
  return a.length ? total / a.length : 0
}

/** How different each frame looks from each other one */
export function frameDifferences(signatures: readonly FrameSignature[]): number[][] {
  const differences = signatures.map(() => new Array<number>(signatures.length).fill(0))
  for (let a = 0; a < signatures.length; a++) {
    for (let b = a + 1; b < signatures.length; b++) {
      differences[a][b] = differences[b][a] = frameDifference(signatures[a], signatures[b])
    }
  }
  return differences
}

/**
 * Runs of frames that look alike, as where each starts, `count` of them: its first frame is the one shown, standing
 * for the rest. They're the runs leaving, all together, the least difference between each run's first frame and the
 * frames it stands for, worked out exactly (dynamic programming, over every way of splitting them).
 * Splits leaving as little difference (frames that look the same) have runs as even in length as they can be, so the
 * frames shown are spread evenly through a stretch that looks the same.
 */
export function mostDistinctRuns(differences: readonly (readonly number[])[], count: number): number[] {
  const frames = differences.length
  const runs = Math.max(1, Math.min(count, frames))
  if (frames === 0) return []
  // How far the frames from `start` up to `end` (not included) are from `start`'s, all together, plus a nudge towards
  // even lengths far too small to outweigh any frames looking different
  const runCost = differences.map((fromStart, start) => {
    const costs = new Array<number>(frames + 1).fill(Infinity)
    let total = 0
    for (let end = start + 1; end <= frames; end++) {
      total += fromStart[end - 1]
      costs[end] = total + EVEN_LENGTHS * (end - start) ** 2
    }
    return costs
  })
  // best[k][end]: the least cost of the frames up to `end` in `k` runs, and where the last of them starts
  const best = Array.from({ length: runs + 1 }, () => new Array<number>(frames + 1).fill(Infinity))
  const lastStart = Array.from({ length: runs + 1 }, () => new Array<number>(frames + 1).fill(0))
  best[0][0] = 0
  for (let k = 1; k <= runs; k++) {
    for (let end = k; end <= frames - (runs - k); end++) {
      for (let start = k - 1; start < end; start++) {
        const cost = best[k - 1][start] + runCost[start][end]
        if (cost < best[k][end]) {
          best[k][end] = cost
          lastStart[k][end] = start
        }
      }
    }
  }
  const starts: number[] = []
  for (let k = runs, end = frames; k > 0; k--) {
    const start = lastStart[k][end]
    starts.unshift(start)
    end = start
  }
  return starts
}

/** How much more an uneven split costs than an even one (per frame squared): only enough to choose between equals */
const EVEN_LENGTHS = 1e-9

/**
 * The scenes frames fall into, as where each starts: a frame looking more than `maxDifference` different from its
 * scene's first starts a new one. As few as there can be, so a slow pan or fade is split only where it's drifted too
 * far from where it started.
 */
export function sceneRuns(differences: readonly (readonly number[])[], maxDifference: number): number[] {
  const starts: number[] = []
  for (let index = 0; index < differences.length; index++) {
    if (!starts.length || differences[starts[starts.length - 1]][index] > maxDifference) starts.push(index)
  }
  return starts
}

/** The frames starting each run (`starts`, in order), each standing for the run: lasting until its last frame ends */
export function framesStartingRuns<Frame extends SpriteFrame>(frames: readonly Frame[], starts: readonly number[]): Frame[] {
  return starts.map((start, index) => {
    const last = frames[(starts[index + 1] ?? frames.length) - 1]
    return { ...frames[start], end: last.end }
  })
}
