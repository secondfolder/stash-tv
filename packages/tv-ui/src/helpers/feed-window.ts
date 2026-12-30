/**
 * How many positions `VideoScroller` lays out at once. With every position of a big channel laid out, the feed would be
 * taller than browsers allow an element to be (about 17.9 million px in Firefox, 33.5 million in Chrome and Safari).
 * It's far smaller than that needs, as the browser lays out every position in it each time the feed moves.
 *
 * @see docs/media-loading.md § "The feed's window"
 */
export const FEED_WINDOW_SIZE = 200;

/** How near the window's edge the current position can get, with more beyond it, before the window moves */
export const FEED_WINDOW_MARGIN = 50;

/** The positions to lay out, `[start, end)`, for a feed of `total` positions centred on `position` */
export function feedWindow(total: number, position: number, size: number): { start: number; end: number } {
  if (total <= size) return { start: 0, end: total };
  const start = Math.min(Math.max(0, position - Math.floor(size / 2)), total - size);
  return { start, end: start + size };
}

/** Whether `position` is too near an edge of the window `[start, end)` that has more of the feed beyond it */
export function nearWindowEdge(
  window: { start: number; end: number },
  total: number,
  position: number,
  margin: number,
): boolean {
  return (
    (window.start > 0 && position - window.start < margin) || (window.end < total && window.end - position <= margin)
  );
}
