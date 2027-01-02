type Size = { width: number; height: number };

/** A video with this much of what the screen can show looks as good on it, so 720p will do for a screen 768 high */
const closeEnough = 0.85;

/** The screen's size in its own pixels, or null if the browser doesn't say */
function getScreenSize(): Size | null {
  // Less than 1 is the page being zoomed out, which doesn't change the screen
  const scale = Math.max(window.devicePixelRatio || 1, 1);
  const { width, height } = window.screen;
  return width && height ? { width: width * scale, height: height * scale } : null;
}

/**
 * The most lines a video's shorter side can usefully have: the smallest of these sizes that fills the screen, or
 * Infinity if none does, or the screen's size isn't known.
 *
 * It's for whichever way up the video is bigger, as a phone can be turned, and so can the page.
 *
 * @see docs/video-player.md § "Streams and the screen's size"
 */
export function getSharpestUseful(sizes: number[], file: Size, screen = getScreenSize()): number {
  if (!screen || !file.width || !file.height) return Infinity;
  const [screenShort, screenLong] = [screen.width, screen.height].sort((a, b) => a - b);
  const [short, long] = [file.width, file.height].sort((a, b) => a - b);
  const shown = short * Math.min(screenShort / short, screenLong / long);
  return Math.min(...sizes.filter((size) => size >= shown * closeEnough));
}
