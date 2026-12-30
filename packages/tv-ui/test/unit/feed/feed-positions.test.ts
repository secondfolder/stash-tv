import { describe, expect, it } from "vitest";
import {
  type FeedEntry,
  missingPages,
  nearestShownPosition,
  placePage,
  positionAfterDeletes,
} from "../../../src/features/feed/feed-positions";
import type { MediaItemRef } from "../../../src/shared/helpers/mediaItem";

const ref = (id: string): MediaItemRef => ({ id: `scene:${id}`, entityType: "scene", cacheId: `Scene:${id}` });
const ids = (positions: readonly (FeedEntry | undefined)[]) =>
  positions.map((entry) =>
    entry === undefined ? "_" : "collapsed" in entry ? `(${entry.collapsed})` : entry.id.replace("scene:", ""),
  );

/** @see docs/media-loading.md § "A feed with gaps" */
describe("placePage", () => {
  it("places a page by its offset, leaving the positions before it unloaded", () => {
    const { positions, added } = placePage([], { offset: 4, items: [{ ref: ref("e") }, { ref: ref("f") }], total: 8 });
    expect(ids(positions)).toEqual(["_", "_", "_", "_", "e", "f", "_", "_"]);
    expect(added.map((item) => item.id)).toEqual(["scene:e", "scene:f"]);
  });

  it("leaves a position already holding the same item as it is", () => {
    const { positions, added } = placePage([ref("a"), undefined], {
      offset: 0,
      items: [{ ref: ref("a") }, { ref: ref("b") }],
      total: 2,
    });
    expect(ids(positions)).toEqual(["a", "b"]);
    expect(added.map((item) => item.id)).toEqual(["scene:b"]);
  });

  /** @see docs/media-loading.md § "Collapsed positions" */
  it("collapses a position whose item is already loaded elsewhere, keeping it where it was first", () => {
    const { positions, added } = placePage([ref("a"), undefined, undefined], {
      offset: 1,
      items: [{ ref: ref("a") }, { ref: ref("c") }],
      total: 3,
    });
    expect(ids(positions)).toEqual(["a", "(duplicate)", "c"]);
    expect(added.map((item) => item.id)).toEqual(["scene:c"]);
  });

  /** @see docs/media-loading.md § "Collapsed positions" */
  it("collapses the position of a marker that can't be played", () => {
    const { positions } = placePage([], {
      offset: 0,
      items: [{ ref: ref("a") }, { unplayable: true }, { ref: ref("c") }],
      total: 3,
    });
    expect(ids(positions)).toEqual(["a", "(unplayable)", "c"]);
  });

  it("places a page requested before a delete where its items are now", () => {
    // Position 1 was deleted while the page for 2-3 was in flight: its items are now at 1-2
    const { positions } = placePage(
      [ref("a"), undefined, undefined],
      { offset: 2, items: [{ ref: ref("c") }, { ref: ref("d") }], total: 4 },
      [1],
    );
    expect(ids(positions)).toEqual(["a", "c", "d"]);
  });

  it("drops an item from a page requested before it was deleted", () => {
    const { positions } = placePage(
      [ref("a"), undefined],
      { offset: 1, items: [{ ref: ref("b") }, { ref: ref("c") }], total: 3 },
      [1],
    );
    expect(ids(positions)).toEqual(["a", "c"]);
  });

  it("grows the feed when the server has more items than before", () => {
    const { positions } = placePage([ref("a"), undefined], { offset: 0, items: [{ ref: ref("a") }], total: 4 });
    expect(ids(positions)).toEqual(["a", "_", "_", "_"]);
  });

  it("shrinks the feed when the server has fewer items, but never past an item already loaded", () => {
    const { positions } = placePage([ref("a"), undefined, ref("c"), undefined, undefined], {
      offset: 0,
      items: [{ ref: ref("a") }],
      total: 1,
    });
    expect(ids(positions)).toEqual(["a", "_", "c"]);
  });
});

describe("positionAfterDeletes", () => {
  it("moves a position back one for each delete before it, in the order they were made", () => {
    expect(positionAfterDeletes(5, [1, 1, 7])).toBe(3);
  });

  it("gives nothing for a position that was itself deleted", () => {
    expect(positionAfterDeletes(5, [2, 4])).toBeUndefined();
  });
});

describe("missingPages", () => {
  it("lists the pages holding unloaded positions in a range, once each", () => {
    const positions = [ref("a"), undefined, undefined, ref("d"), undefined, undefined];
    expect(missingPages(positions, 0, 5, 2)).toEqual([1, 2, 3]);
    expect(missingPages(positions, 3, 3, 2)).toEqual([]);
  });

  it("ignores positions past the end of the feed", () => {
    expect(missingPages([undefined, undefined], -3, 10, 2)).toEqual([1]);
  });
});

/** @see docs/media-loading.md § "Collapsed positions" */
describe("nearestShownPosition", () => {
  const positions = [
    ref("a"),
    { collapsed: "unplayable" as const },
    { collapsed: "duplicate" as const },
    ref("d"),
    undefined,
  ];

  it("steps over collapsed positions in the direction of travel", () => {
    expect(nearestShownPosition(positions, 0, 1)).toBe(3);
    expect(nearestShownPosition(positions, 3, 2)).toBe(0);
  });

  it("counts an unloaded position as shown, as it has a placeholder", () => {
    expect(nearestShownPosition(positions, 3, 4)).toBe(4);
  });

  it("looks back when there's nothing shown further on", () => {
    expect(nearestShownPosition([ref("a"), { collapsed: "duplicate" as const }], 0, 1)).toBe(0);
  });

  it("keeps a target past either end within the feed", () => {
    expect(nearestShownPosition(positions, 3, 99)).toBe(4);
    expect(nearestShownPosition(positions, 3, -5)).toBe(0);
  });
});
