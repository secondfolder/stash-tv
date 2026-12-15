import { describe, expect, it, vi } from "vitest";
import { addIds, moveId } from "../../../src/components/channels/item-lists";
import { getSourceTargetKey, type ItemListSource } from "../../../src/components/channels/channel-config";
import { fetchByIdsSkippingMissing, missingIdIn } from "../../../src/helpers/fetch-by-ids";

/**
 * Lists of scenes or markers: changing their ids, and fetching them when some are no longer in Stash.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

describe("addIds", () => {
  it("adds each id once, after the rest, leaving out those already there", () => {
    expect(addIds(["a", "b"], ["c", "a", "c", "d"])).toEqual(["a", "b", "c", "d"]);
  });

  it("adds them at an index", () => {
    expect(addIds(["a", "b", "c"], ["x"], 1)).toEqual(["a", "x", "b", "c"]);
  });
});

describe("moveId", () => {
  it("moves an id to the index, the others closing up behind it", () => {
    expect(moveId(["a", "b", "c", "d"], "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveId(["a", "b", "c", "d"], "d", 0)).toEqual(["d", "a", "b", "c"]);
  });
});

describe("a list's target key", () => {
  const list: ItemListSource = { type: "item-list", entityType: "scene", name: "Picks", ids: ["1", "2"] };

  it("changes with its ids and their order, but not its name", () => {
    expect(getSourceTargetKey({ ...list, ids: ["2", "1"] })).not.toBe(getSourceTargetKey(list));
    expect(getSourceTargetKey({ ...list, entityType: "marker" })).not.toBe(getSourceTargetKey(list));
    expect(getSourceTargetKey({ ...list, name: "Renamed" })).toBe(getSourceTargetKey(list));
  });
});

describe("fetchByIdsSkippingMissing", () => {
  /** Fails as Stash does for the first id it doesn't have */
  function stashFindMany(existing: string[]) {
    return vi.fn(async (ids: string[]) => {
      const missing = ids.find((id) => !existing.includes(id));
      if (missing) throw Object.assign(new Error("Response not successful"), {
        graphQLErrors: [{ message: `scene with id ${missing} not found` }],
      });
      return ids.map((id) => ({ id }));
    });
  }

  it("fetches them all at once when they're all there", async () => {
    const fetch = stashFindMany(["1", "2"]);
    const { found, missing } = await fetchByIdsSkippingMissing(["1", "2"], fetch);
    expect([...found.keys()]).toEqual(["1", "2"]);
    expect(missing.size).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("leaves out each one Stash says isn't there, fetching the rest again", async () => {
    const { found, missing } = await fetchByIdsSkippingMissing(["1", "9", "2", "8"], stashFindMany(["1", "2"]));
    expect([...found.keys()]).toEqual(["1", "2"]);
    expect([...missing]).toEqual(["9", "8"]);
  });

  it("fetches nothing for no ids, as Stash would give everything", async () => {
    const fetch = stashFindMany([]);
    expect((await fetchByIdsSkippingMissing([], fetch)).found.size).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails for any other error", async () => {
    await expect(fetchByIdsSkippingMissing(["1"], async () => { throw new Error("Network down") })).rejects.toThrow("Network down");
  });

  it("reads the id from a marker's error too", () => {
    expect(missingIdIn(new Error("scene marker with id 12 not found"))).toBe("12");
  });
});
