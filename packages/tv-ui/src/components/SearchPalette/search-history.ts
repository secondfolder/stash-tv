import { getSourceTargetKey, type ChannelSource } from "../../features/channels/channel-config";

/**
 * Something picked in the search, to pick again: a saved channel, by its id so changes to it are followed, or anything
 * else as what the temporary channel showing it shows (temporary channels themselves are gone once Stash TV closes)
 *
 * @see docs/search.md § "Recent searches"
 */
export type RecentSearch = { channelId: string } | { source: ChannelSource };

/** How many searches are remembered */
export const MAX_RECENT_SEARCHES = 10;

/** A key the same for two searches that show the same thing */
export function getRecentSearchKey(search: RecentSearch) {
  return "channelId" in search ? `channel:${search.channelId}` : getSourceTargetKey(search.source);
}

/** The recent searches with another, the latest first. One made before moves to the front rather than being listed twice */
export function addRecentSearch(searches: RecentSearch[], search: RecentSearch): RecentSearch[] {
  const key = getRecentSearchKey(search);
  return [search, ...searches.filter((other) => getRecentSearchKey(other) !== key)].slice(0, MAX_RECENT_SEARCHES);
}
