import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {
  filterFromModel,
  getChangedCriteria,
  getChannelDraft,
  getEffectiveSource,
  isSameFilter,
  makeFilterModel,
  normalizeFilter,
  setChannelDraft,
} from "../../../src/features/channels/channel-drafts";
import type { ChannelConfig, TemporaryFilter } from "../../../src/features/channels/channel-config";
import { useGlobalState } from "../../../src/base/globalState";
import { resetGlobalState } from "../support/stores";
import type { CriterionValue, ModifierCriterion } from "stash-ui/dist/src/models/list-filter/criteria/criterion";

/**
 * Unsaved edits to a channel's Stash filter.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */

const favourites: TemporaryFilter = {
  mode: GQL.FilterMode.Scenes,
  name: "Favourites",
  find_filter: { sort: "date", direction: GQL.SortDirectionEnum.Desc },
  object_filter: {
    rating100: { modifier: GQL.CriterionModifier.GreaterThan, value: { value: 60, value2: undefined } },
  },
};

const savedChannel: ChannelConfig = {
  id: "channel-1",
  sources: [{ type: "stash-saved-filter", savedFilterId: "7" }],
};

/** The filter with one more criterion, edited as the editor would: through Stash's filter model */
function withOrganized(filter: TemporaryFilter): TemporaryFilter {
  const model = makeFilterModel(filter);
  const criterion = model.makeCriterion("organized") as ModifierCriterion<CriterionValue>;
  criterion.value = "true";
  model.criteria.push(criterion);
  return filterFromModel(model, filter.name);
}

// Drafts are kept in channelsState, which can't be changed until the config's loaded
beforeEach(() => useGlobalState.setState({ tvConfigLoaded: true }));
afterEach(() => resetGlobalState({ tvConfigLoaded: false }));

describe("channel drafts", () => {
  it("reads a filter back unchanged once it's been through the editor's model", () => {
    const baseline = normalizeFilter(favourites);
    expect(isSameFilter(normalizeFilter(baseline), baseline)).toBe(true);
  });

  it("reads a randomly ordered filter back the same each time, without the seed Stash's model gives it", () => {
    // As an "All scenes" channel's order is kept: Stash's model gives it a new seed every time it's read
    const shuffled = { ...favourites, find_filter: { ...favourites.find_filter, sort: "random" } };
    const baseline = normalizeFilter(shuffled);
    expect(baseline.find_filter?.sort).toBe("random");
    expect(isSameFilter(normalizeFilter(shuffled), baseline)).toBe(true);
    // And as Stash saves it, with its seed
    expect(
      normalizeFilter({ ...shuffled, find_filter: { ...shuffled.find_filter, sort: "random_1234" } }).find_filter?.sort,
    ).toBe("random");
  });

  it("keeps an edited filter as the channel's draft, and drops it once edited back to what's saved", () => {
    const baseline = normalizeFilter(favourites);
    setChannelDraft(savedChannel.id, { filter: withOrganized(baseline), baseline });
    expect(getChannelDraft(savedChannel.id)?.filter.object_filter).toHaveProperty("organized");

    setChannelDraft(savedChannel.id, { filter: normalizeFilter(favourites), baseline });
    expect(getChannelDraft(savedChannel.id)).toBeUndefined();
  });

  it("counts a renamed filter as changed", () => {
    const baseline = normalizeFilter(favourites);
    setChannelDraft(savedChannel.id, { filter: { ...baseline, name: "Best" }, baseline });
    expect(getChannelDraft(savedChannel.id)?.filter.name).toBe("Best");
  });

  it("shows a channel's draft in place of its source", () => {
    expect(getEffectiveSource(savedChannel)).toBe(savedChannel.sources[0]);

    const baseline = normalizeFilter(favourites);
    const filter = withOrganized(baseline);
    setChannelDraft(savedChannel.id, { filter, baseline });
    expect(getEffectiveSource(savedChannel)).toEqual({ type: "temporary-filter", filter });
  });

  it("shows a temporary channel's draft of a Stash filter it shows, as any channel's", () => {
    const temporary: ChannelConfig = {
      id: "temporary-1",
      sources: [{ type: "stash-saved-filter", savedFilterId: "7" }],
    };
    const baseline = normalizeFilter(favourites);
    setChannelDraft(temporary.id, { filter: withOrganized(baseline), baseline });
    expect(getEffectiveSource(temporary)).toEqual({ type: "temporary-filter", filter: withOrganized(baseline) });
  });

  it("tells which criteria have changed since the filter was saved", () => {
    const baseline = normalizeFilter(favourites);
    const model = makeFilterModel(withOrganized(baseline));
    const rating = model.criteria.find(
      (criterion) => criterion.criterionOption.type === "rating100",
    ) as ModifierCriterion<CriterionValue>;
    rating.modifier = GQL.CriterionModifier.LessThan;
    const edited = filterFromModel(model, baseline.name);

    expect(getChangedCriteria(edited, baseline)).toEqual(new Set(["organized", "rating100"]));
    expect(getChangedCriteria(baseline, baseline)).toEqual(new Set());
  });
});
