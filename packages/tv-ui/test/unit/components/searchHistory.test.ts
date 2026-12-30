/**
 * What the search remembers of what's been picked in it.
 *
 * @see docs/search.md § "Recent searches"
 */

import { describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {
  addRecentSearch,
  MAX_RECENT_SEARCHES,
  type RecentSearch,
} from "../../../src/components/SearchPalette/search-history";
import { inRandomOrder, makeEntityFilter, makeSearchFilter } from "../../../src/components/channels/temporary-filter";

const textSearch = (
  text: string,
  mode: GQL.FilterMode.Scenes | GQL.FilterMode.SceneMarkers = GQL.FilterMode.Scenes,
): RecentSearch => ({ source: { type: "temporary-filter", filter: makeSearchFilter(mode, text) } });
const performer = (id: string, name: string): RecentSearch => ({
  source: { type: "temporary-filter", filter: inRandomOrder(makeEntityFilter("performer", { id, name })) },
});

describe("addRecentSearch", () => {
  it("moves a search made before to the front rather than listing it twice", () => {
    const searches = [textSearch("beach"), { channelId: "alpha" }, performer("1", "Carol Chase")];

    expect(addRecentSearch(searches, performer("1", "Carol Chase"))).toEqual([
      performer("1", "Carol Chase"),
      textSearch("beach"),
      { channelId: "alpha" },
    ]);
    expect(addRecentSearch(searches, { channelId: "alpha" })).toEqual([
      { channelId: "alpha" },
      textSearch("beach"),
      performer("1", "Carol Chase"),
    ]);
  });

  it("keeps searches of scenes and of markers for the same text apart", () => {
    const markers = textSearch("beach", GQL.FilterMode.SceneMarkers);

    expect(addRecentSearch([textSearch("beach")], markers)).toEqual([markers, textSearch("beach")]);
  });

  it("forgets the oldest once there are too many", () => {
    const searches = Array.from({ length: MAX_RECENT_SEARCHES }, (_, index) => textSearch(`search ${index}`));

    expect(addRecentSearch(searches, textSearch("another"))).toEqual([textSearch("another"), ...searches.slice(0, -1)]);
  });
});
