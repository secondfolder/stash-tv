import { describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { getFilterOptions } from "stash-ui/dist/src/models/list-filter/factory";
import { FIELD_GROUPS, groupFields } from "../../../src/features/channels/FilterEditor/field-groups";

/**
 * The filter editor lists every field Stash's own "Edit Filter" dialog does, each under one of its headings. A field
 * Stash adds would still be listed, under "Other", but this fails so it's noticed and given its place (and checked
 * that it gets the right editor).
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */

const modes = Object.keys(FIELD_GROUPS) as GQL.FilterMode[];

/** The fields Stash's "Edit Filter" dialog lists for the mode: its filter options' criteria, bar the hidden ones */
function stashDialogFields(mode: GQL.FilterMode) {
  return getFilterOptions(mode)
    .criterionOptions.filter((option) => !option.hidden)
    .map((option) => option.type as string);
}

describe("The filter editor's fields", () => {
  it("are grouped for every mode a channel can show", () => {
    expect(modes.sort()).toEqual([GQL.FilterMode.SceneMarkers, GQL.FilterMode.Scenes].sort());
  });

  it.each(modes)(
    "include every field Stash's own filter dialog lists for %s, each under a heading of its own",
    (mode) => {
      expect(stashDialogFields(mode).length).toBeGreaterThan(5);
      const grouped = new Set(FIELD_GROUPS[mode]!.flatMap((group) => group.types));
      const notGrouped = stashDialogFields(mode).filter((type) => !grouped.has(type));
      expect(notGrouped, "fields Stash lists that FIELD_GROUPS doesn't place (they'd be under \"Other\")").toEqual([]);
    },
  );

  it.each(modes)("list nothing for %s that Stash doesn't", (mode) => {
    const stashFields = new Set(stashDialogFields(mode));
    const unknown = FIELD_GROUPS[mode]!.flatMap((group) => group.types).filter((type) => !stashFields.has(type));
    expect(unknown, "fields FIELD_GROUPS places that Stash no longer has").toEqual([]);
  });

  it('puts a field that isn\'t in any group under "Other", rather than leaving it out', () => {
    const groups = groupFields(GQL.FilterMode.Scenes, ["title", "something_new"]);
    expect(groups).toEqual([
      { title: "Scene", types: ["title"] },
      { title: "Other", types: ["something_new"] },
    ]);
  });
});
