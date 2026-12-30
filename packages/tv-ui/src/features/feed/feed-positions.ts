import type { MediaItemRef } from "../../shared/helpers/mediaItem";

/**
 * A position in the feed that shows nothing: a marker that can't be played (it starts after its scene ends), or an item
 * already loaded in another position (the server's list changed under the feed, as sorts by play count do while you
 * watch). It keeps the feed's positions lined up with the server's.
 *
 * @see docs/media-loading.md § "Collapsed positions"
 */
export type CollapsedEntry = { collapsed: "unplayable" | "duplicate" };

export type FeedEntry = MediaItemRef | CollapsedEntry;

/** The feed's positions, mirroring the server's list. `undefined` is a position not loaded yet. */
export type FeedPositions = readonly (FeedEntry | undefined)[];

export function isCollapsed(entry: FeedEntry | undefined): entry is CollapsedEntry {
  return !!entry && "collapsed" in entry;
}

export function isLoadedItem(entry: FeedEntry | undefined): entry is MediaItemRef {
  return !!entry && !("collapsed" in entry);
}

/** An item in a fetched page: one to show, or a marker that can't be played */
export type PageItem = { ref: MediaItemRef } | { unplayable: true };

/**
 * Where an item the server returned at `position` is now, after the deletes made since the request was sent (each the
 * position deleted, in the order they were made). `undefined` if the item itself was deleted.
 */
export function positionAfterDeletes(position: number, deletesSince: readonly number[]): number | undefined {
  let adjusted = position;
  for (const deleted of deletesSince) {
    if (deleted === adjusted) return undefined;
    if (deleted < adjusted) adjusted--;
  }
  return adjusted;
}

/**
 * The feed's positions with a fetched page placed in them.
 *
 * - The list grows to the server's `total`, or shrinks to it, but never past its last loaded item.
 * - A position that already has something keeps it: the same item, or something else if the server's list changed.
 * - An item already loaded in another position keeps that one, and this position collapses.
 *
 * Returns the new positions and the items newly added (for the caller to retain in the Apollo cache).
 */
export function placePage(
  positions: FeedPositions,
  page: { offset: number; items: readonly PageItem[]; total: number },
  deletesSince: readonly number[] = [],
): { positions: (FeedEntry | undefined)[]; added: MediaItemRef[] } {
  const totalNow = Math.max(0, page.total - deletesSince.length);
  let lastLoaded = -1;
  positions.forEach((entry, index) => {
    if (entry) lastLoaded = index;
  });
  const length = Math.max(totalNow, lastLoaded + 1);
  const next: (FeedEntry | undefined)[] = positions.slice(0, length);
  while (next.length < length) next.push(undefined);

  const loadedAt = new Map<string, number>();
  next.forEach((entry, index) => {
    if (isLoadedItem(entry)) loadedAt.set(entry.id, index);
  });

  const added: MediaItemRef[] = [];
  page.items.forEach((item, i) => {
    const position = positionAfterDeletes(page.offset + i, deletesSince);
    if (position === undefined || position >= length || next[position] !== undefined) return;
    if ("unplayable" in item) {
      next[position] = { collapsed: "unplayable" };
      return;
    }
    if (loadedAt.has(item.ref.id)) {
      next[position] = { collapsed: "duplicate" };
      return;
    }
    next[position] = item.ref;
    loadedAt.set(item.ref.id, position);
    added.push(item.ref);
  });
  return { positions: next, added };
}

/** The pages (numbered from 1, `pageSize` long) holding positions in `from`…`to` that aren't loaded yet */
export function missingPages(positions: FeedPositions, from: number, to: number, pageSize: number): number[] {
  const pages = new Set<number>();
  for (let position = Math.max(0, from); position <= Math.min(to, positions.length - 1); position++) {
    if (positions[position] === undefined) pages.add(Math.floor(position / pageSize) + 1);
  }
  return [...pages];
}

/**
 * The position to move to when asked for `target`, coming from `from`: the nearest one that isn't collapsed, looking
 * further on in the direction of travel first. Staying put (`target === from`) looks forwards first.
 */
export function nearestShownPosition(positions: FeedPositions, from: number, target: number): number {
  if (!positions.length) return 0;
  const clamped = Math.min(Math.max(target, 0), positions.length - 1);
  if (!isCollapsed(positions[clamped])) return clamped;
  const direction = target < from ? -1 : 1;
  for (const step of [direction, -direction]) {
    for (let position = clamped + step; position >= 0 && position < positions.length; position += step) {
      if (!isCollapsed(positions[position])) return position;
    }
  }
  return clamped;
}
