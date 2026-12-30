import { describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { getFilterOptions } from "stash-ui/dist/src/models/list-filter/factory";
import { SORT_KINDS, sortDirections } from "../../../src/features/channels/FilterEditor/sort-directions";

/**
 * The filter editor's sort direction, in the terms of what's sorted by: "A → Z" for a name, "Newest first" for a date,
 * "Highest first" for a number.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */

const generic = { ascending: "Ascending", descending: "Descending" };
const labels = (sortBy: string) =>
  Object.fromEntries(sortDirections(sortBy, generic).map(({ direction, label }) => [direction, label]));

describe("Sort directions", () => {
  it.each([GQL.FilterMode.Scenes, GQL.FilterMode.SceneMarkers])(
    "know what kind of value each of Stash's sort fields for %s sorts by",
    (mode) => {
      const unknown = getFilterOptions(mode)
        .sortByOptions.map((option) => option.value)
        .filter((value) => !(value in SORT_KINDS));
      expect(unknown, "sort fields Stash has that SORT_KINDS doesn't (they'd say \"Ascending\")").toEqual([]);
    },
  );

  it("are put in the terms of what's sorted by", () => {
    expect(labels("title")).toEqual({ ASC: "A → Z", DESC: "Z → A" });
    expect(labels("created_at")).toEqual({ ASC: "Oldest first", DESC: "Newest first" });
    expect(labels("rating")).toEqual({ ASC: "Lowest first", DESC: "Highest first" });
    expect(labels("organized")).toEqual({ ASC: "No first", DESC: "Yes first" });
  });

  it("are ascending and descending for a field with no terms of its own, and none for random order", () => {
    expect(labels("perceptual_similarity")).toEqual({ ASC: "Ascending", DESC: "Descending" });
    expect(sortDirections("random", generic)).toEqual([]);
    expect(sortDirections("random_1234", generic)).toEqual([]);
  });
});
