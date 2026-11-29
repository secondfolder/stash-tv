type VisibilityEntry = Pick<IntersectionObserverEntry, "target" | "intersectionRatio">;

/**
 * The index of the most visible slide in a batch of IntersectionObserver entries, or undefined if none of them is
 * visible.
 *
 * A batch can hold several entries for one slide when the observer's callback runs a few frames late (e.g. when the
 * feed is moved quickly with the arrow keys), oldest first. Only the latest says how visible the slide is now, so
 * earlier ones are ignored. Otherwise a slide that was fully visible a frame ago could win over the one now on screen.
 */
export function getMostVisibleIndex(
  entries: readonly VisibilityEntry[],
  indexOf: (target: Element) => number | undefined,
): { index: number, visibility: number } | undefined {
  const latestRatios = new Map<Element, number>();
  for (const entry of entries) {
    latestRatios.set(entry.target, entry.intersectionRatio);
  }

  let mostVisible: { index: number, visibility: number } | undefined;
  for (const [target, visibility] of latestRatios) {
    const index = indexOf(target);
    if (index === undefined || visibility <= 0) continue;
    if (!mostVisible || visibility > mostVisible.visibility) {
      mostVisible = { index, visibility };
    }
  }
  return mostVisible;
}
