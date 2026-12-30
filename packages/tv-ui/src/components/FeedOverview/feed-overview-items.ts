import { objectTitle } from "stash-ui/dist/src/core/files";
import type { MediaItem } from "../../helpers/mediaItem";
import { type FeedPositions, isCollapsed } from "../../helpers/feed-positions";

/** What a thumbnail shows for an item: its screenshot, its title, and the short clip played while it's held */
export function mediaItemThumbnail(item: MediaItem): {
  image: string | undefined;
  title: string;
  preview: string | undefined;
} {
  if (item.entityType === "scene") {
    return {
      image: item.entity.paths.screenshot ?? undefined,
      title: objectTitle(item.entity),
      preview: item.entity.paths.preview ?? undefined,
    };
  }
  return {
    image: item.entity.screenshot,
    title: item.entity.title || item.entity.primary_tag.name,
    preview: item.entity.preview,
  };
}

/**
 * The positions that have something to show, in order. The overview counts and lays out only these, as collapsed
 * positions have no slide.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */
export function shownPositions(positions: FeedPositions): number[] {
  const shown: number[] = [];
  positions.forEach((entry, position) => {
    if (!isCollapsed(entry)) shown.push(position);
  });
  return shown;
}

/** The shown index of a position: its own, or the nearest shown one before it */
export function shownIndexOf(shown: readonly number[], position: number): number {
  let low = 0;
  let high = shown.length - 1;
  let found = 0;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (shown[middle] <= position) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}
