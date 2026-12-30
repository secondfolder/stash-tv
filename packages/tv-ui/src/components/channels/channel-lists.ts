import { useMemo } from "react";
import { useTvConfig } from "../../store/tvConfig";
import { useGlobalState } from "../../store/globalState";
import { generateConfigId } from "../../helpers/config-ids";
import { discardChannelDraft, draftKey } from "./channel-drafts";
import { type ChannelConfig, type ChannelSource, type ChannelSourceTarget, getSourceTargetKey } from "./channel-config";

/**
 * The two lists of channels: the saved ones (tvConfig's `channels`, persisted in Stash) and the temporary ones
 * (globalState's `temporaryChannels`, kept in memory until Stash TV closes), listed after them. A channel's id is
 * unique across both, so it's found by id whichever it's in.
 *
 * @see docs/channels.md § "Temporary channels"
 */

/** Every channel, the saved ones then the temporary ones */
export function getAllChannels(): ChannelConfig[] {
  return [...useTvConfig.getState().channels, ...useGlobalState.getState().temporaryChannels];
}

/** Every channel, the saved ones then the temporary ones */
export function useAllChannels(): ChannelConfig[] {
  const saved = useTvConfig((state) => state.channels);
  const temporary = useGlobalState((state) => state.temporaryChannels);
  return useMemo(() => [...saved, ...temporary], [saved, temporary]);
}

/** The channel with the id, saved or temporary */
export function findChannel(channelId: string | null | undefined): ChannelConfig | undefined {
  if (!channelId) return undefined;
  return getAllChannels().find((channel) => channel.id === channelId);
}

/** The channel with the id, saved or temporary, and whether it's temporary */
export function useChannel(channelId: string | null | undefined) {
  const saved = useTvConfig((state) => state.channels.find((channel) => channel.id === channelId));
  const temporary = useGlobalState((state) => state.temporaryChannels.find((channel) => channel.id === channelId));
  return { channel: saved ?? temporary, temporary: !saved && !!temporary };
}

/** Whether the channel is a temporary one, not saved */
export function isTemporaryChannel(channel: ChannelConfig | string | null | undefined) {
  const id = typeof channel === "string" ? channel : channel?.id;
  return !!id && useGlobalState.getState().temporaryChannels.some((temporary) => temporary.id === id);
}

/** Change the channel with the id, in whichever list it's in */
export function updateChannel(channelId: string, update: (channel: ChannelConfig) => ChannelConfig) {
  const updateIn = (channels: ChannelConfig[]) =>
    channels.map((channel) => (channel.id === channelId ? update(channel) : channel));
  if (isTemporaryChannel(channelId)) useGlobalState.getState().set("temporaryChannels", updateIn);
  else useTvConfig.getState().set("channels", updateIn);
}

/**
 * The temporary channel showing what the target points at: the one already showing it if there is one, otherwise a new
 * one, added to the end of the temporary channels
 */
export function getOrAddTemporaryChannel(target: ChannelSourceTarget): ChannelConfig {
  const existing = findTemporaryChannelShowing(target);
  if (existing) return existing;
  const channel: ChannelConfig = { id: generateConfigId(), sources: [target] };
  useGlobalState.getState().set("temporaryChannels", (channels) => [...channels, channel]);
  return channel;
}

/** The temporary channel showing what the target points at, if there is one */
export function findTemporaryChannelShowing(target: ChannelSourceTarget): ChannelConfig | undefined {
  const key = getSourceTargetKey(target);
  return useGlobalState.getState().temporaryChannels.find((channel) => getSourceTargetKey(channel.sources[0]) === key);
}

/**
 * Save the temporary channel: it moves to the end of the saved channels, showing `source` (what it showed, or the
 * Stash filter its own filter was saved as), keeping its id so it's still the channel being shown or edited
 */
export function keepTemporaryChannel(channelId: string, source: ChannelSource) {
  const { set: setGlobalState } = useGlobalState.getState();
  setGlobalState("temporaryChannels", (channels) => channels.filter((channel) => channel.id !== channelId));
  useTvConfig.getState().set("channels", (channels) => [...channels, { id: channelId, sources: [source] }]);
}

/** Remove channels, saved or temporary, with any unsaved changes to their filters */
export function removeChannelsFromLists(channelIds: string[]) {
  const ids = new Set(channelIds);
  const keep = (channels: ChannelConfig[]) => channels.filter((channel) => !ids.has(channel.id));
  const { temporaryChannels, set: setGlobalState } = useGlobalState.getState();
  if (temporaryChannels.some((channel) => ids.has(channel.id))) setGlobalState("temporaryChannels", keep);
  const { channels, set: setTvConfig } = useTvConfig.getState();
  if (channels.some((channel) => ids.has(channel.id))) setTvConfig("channels", keep);
  discardChannelDraft(...channelIds, ...channelIds.map((id) => draftKey(id, "scenes")));
}
