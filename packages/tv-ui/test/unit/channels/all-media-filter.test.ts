import { describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {
  getChannelSourceInfo,
  makeAllMediaFilter,
  type AllMediaSource,
} from "../../../src/components/channels/channel-config";

/**
 * The filter an "all" source loads: everything of its type, in random order unless it has an order of its own.
 *
 * @see docs/channels.md § "Data model"
 */

const allScenes: AllMediaSource = { type: "all", entityType: "scene" };

describe('An "all" source\'s filter', () => {
  it("is in random order without an order of its own", () => {
    expect(makeAllMediaFilter(allScenes).find_filter?.sort).toBe("random");
    expect(makeAllMediaFilter({ type: "all", entityType: "marker" }).find_filter?.sort).toBe("random");
    expect(getChannelSourceInfo(allScenes, [], false).sortedRandomly).toBe(true);
  });

  it("is in its own order when it has one", () => {
    const byTitle: AllMediaSource = {
      ...allScenes,
      filterOverride: { find_filter: { sort: "title", direction: GQL.SortDirectionEnum.Asc } },
    };
    expect(makeAllMediaFilter(byTitle).find_filter).toEqual({ sort: "title", direction: GQL.SortDirectionEnum.Asc });
    expect(getChannelSourceInfo(byTitle, [], false).sortedRandomly).toBe(false);
  });

  it("keeps a direction of its own with the random order", () => {
    const descending: AllMediaSource = {
      ...allScenes,
      filterOverride: { find_filter: { direction: GQL.SortDirectionEnum.Desc } },
    };
    expect(makeAllMediaFilter(descending).find_filter).toEqual({
      sort: "random",
      direction: GQL.SortDirectionEnum.Desc,
    });
  });
});
