/**
 * A frame from a scene's sprite sheet: when it's from, and where it is in the sprite.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
export type SpriteFrame = {
  /** Seconds into the scene */
  start: number
  end: number
  /** The sprite sheet's URL */
  image: string
  x: number
  y: number
  width: number
  height: number
}

function seconds(timestamp: string): number | undefined {
  const parts = timestamp.trim().split(":").map(Number)
  if (parts.some(part => isNaN(part))) return undefined
  return parts.reduce((total, part) => total * 60 + part, 0)
}

/**
 * The frames in a thumbnails VTT, as Stash generates for a scene's sprite (`paths.vtt`): each cue a time range and a
 * part of the sprite (`sprite.jpg#xywh=x,y,w,h`). The sprite's URL is resolved against the VTT's own.
 */
export function parseThumbnailsVtt(text: string, vttUrl: string): SpriteFrame[] {
  const frames: SpriteFrame[] = []
  for (const cue of text.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = cue.split("\n").map(line => line.trim()).filter(Boolean)
    const timingIndex = lines.findIndex(line => line.includes("-->"))
    const target = lines[timingIndex + 1]
    if (timingIndex < 0 || !target) continue
    const [from, to] = lines[timingIndex].split("-->").map(part => seconds(part.trim().split(/\s+/)[0]))
    const match = target.match(/^(.*)#xywh=(\d+),(\d+),(\d+),(\d+)$/)
    if (from === undefined || to === undefined || !match) continue
    let image: string
    try {
      image = new URL(match[1], vttUrl).toString()
    } catch {
      continue
    }
    frames.push({ start: from, end: to, image, x: Number(match[2]), y: Number(match[3]), width: Number(match[4]), height: Number(match[5]) })
  }
  return frames
}

/** The size of the sprite sheet the frames come from, as far as they cover it */
export function spriteSize(frames: readonly SpriteFrame[]): { width: number, height: number } {
  return {
    width: Math.max(0, ...frames.map(frame => frame.x + frame.width)),
    height: Math.max(0, ...frames.map(frame => frame.y + frame.height)),
  }
}

/** The frame showing `time` (seconds into the scene): the last one starting at or before it */
export function frameIndexAt(frames: readonly SpriteFrame[], time: number): number {
  let found = 0
  frames.forEach((frame, index) => { if (frame.start <= time) found = index })
  return found
}
