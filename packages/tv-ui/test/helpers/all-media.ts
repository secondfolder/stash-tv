import type { AllMediaSource, ChannelConfig } from "../../src/components/channels/channel-config";

/**
 * "All" sources and channels in a fixed order, for every tier of tests (it imports nothing but types, so E2E tests can
 * use it too).
 *
 * An "all" source is shuffled unless it's given an order of its own, so a test expecting what comes first gives it one:
 * Stash's own default for its type (scenes by date, markers by title), the order the fixtures are written for. Only a
 * test of the random order an "all" source has by default leaves it out.
 *
 * @see docs/channels.md § "Data model"
 */
export function allMediaInFixedOrder(entityType: AllMediaSource["entityType"]): AllMediaSource {
  return {
    type: "all",
    entityType,
    filterOverride: { find_filter: { sort: entityType === "scene" ? "date" : "title" } },
  };
}

/** The channel new users start with ("All scenes"), in a fixed order */
export const allScenesChannel: ChannelConfig = { id: "all-scenes", sources: [allMediaInFixedOrder("scene")] };

/** An "All markers" channel, in a fixed order */
export const allMarkersChannel: ChannelConfig = { id: "all-markers", sources: [allMediaInFixedOrder("marker")] };
