import { useTvConfig } from "../config/tvConfig";
import { useChannelFilterSaving } from "./useChannelFilterSaving";
import {
  type ChannelConfig,
  type ChannelSourceTarget,
  createChannelFromTarget,
} from "../components/channels/channel-config";
import {
  findTemporaryChannelShowing,
  isTemporaryChannel,
  removeChannelsFromLists,
} from "../components/channels/channel-lists";

/**
 * Adding channels to the user's list and removing them, shared by the channel settings' lists and its "Add channel"
 * dialog.
 *
 * @see docs/channels.md § "Adding a channel"
 */
export function useChannelListEditing() {
  const savedChannels = useTvConfig((state) => state.channels);
  const { saveTemporaryChannel } = useChannelFilterSaving();

  /**
   * Adds a channel showing what the target points at to the end of the saved channels, without switching the feed to
   * it. If a temporary channel's showing it, that's saved instead, as its + does (`saveTemporaryChannel()`): with any
   * edits to it.
   */
  async function addChannel(target: ChannelSourceTarget) {
    const temporaryChannel = findTemporaryChannelShowing(target);
    if (temporaryChannel) {
      await saveTemporaryChannel(temporaryChannel);
      return;
    }
    useTvConfig.getState().set("channels", (channels) => [...channels, createChannelFromTarget(target)]);
  }

  /**
   * Whether the channels can be removed: there must always be a saved channel left to show, but temporary ones can
   * always go
   */
  function canRemoveChannels(toRemove: ChannelConfig[]) {
    if (toRemove.every(isTemporaryChannel)) return true;
    const ids = new Set(toRemove.map((channel) => channel.id));
    return savedChannels.some((channel) => !ids.has(channel.id));
  }

  /** Removes the channels, with any unsaved changes to their filters. Filters they show stay in Stash. */
  function removeChannels(toRemove: ChannelConfig[]) {
    removeChannelsFromLists(toRemove.map((channel) => channel.id));
  }

  return { addChannel, canRemoveChannels, removeChannels };
}
