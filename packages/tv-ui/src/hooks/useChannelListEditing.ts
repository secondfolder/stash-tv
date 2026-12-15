import { useTvConfig } from "../store/tvConfig";
import { useMediaItemFilters } from "./useMediaItemFilters";
import { discardChannelDraft } from "../components/channels/channel-drafts";
import {
  ChannelConfig,
  ChannelSourceTarget,
  createChannelFromTarget,
  getSourceTargetKey,
  isTemporaryChannel,
  persistedChannels,
} from "../components/channels/channel-config";

/**
 * Adding channels to the user's list and removing them, shared by the channel settings' list and its "Add channel"
 * dialog.
 *
 * @see docs/channels.md § "Adding a channel"
 */
export function useChannelListEditing() {
  const { channels, set: setTvConfig } = useTvConfig()
  const { setActiveChannel } = useMediaItemFilters()
  const savedChannels = persistedChannels(channels)
  const temporaryChannel = channels.find(isTemporaryChannel)

  /**
   * Adds a channel showing what the target points at to the end of the list, without switching the feed to it, unless
   * the temporary channel's showing it: then the new channel takes the temporary channel's place, and is active.
   */
  function addChannel(target: ChannelSourceTarget) {
    const channel = createChannelFromTarget(target)
    if (temporaryChannel && getSourceTargetKey(target) === getSourceTargetKey(temporaryChannel.sources[0])) {
      setTvConfig("channels", [...savedChannels, channel])
      setActiveChannel(channel.id)
    } else {
      setTvConfig("channels", [...channels, channel])
    }
    return channel
  }

  /**
   * Whether the channels can be removed: there must always be a saved channel left to show, but the temporary one can
   * always go
   */
  function canRemoveChannels(toRemove: ChannelConfig[]) {
    if (toRemove.every(isTemporaryChannel)) return true
    const ids = new Set(toRemove.map(channel => channel.id))
    return savedChannels.some(channel => !ids.has(channel.id))
  }

  /** Removes the channels from the list, with any unsaved changes to their filters. Filters they show stay in Stash. */
  function removeChannels(toRemove: ChannelConfig[]) {
    const ids = new Set(toRemove.map(channel => channel.id))
    setTvConfig("channels", channels.filter(channel => !ids.has(channel.id)))
    ids.forEach(id => discardChannelDraft(id))
  }

  return { addChannel, canRemoveChannels, removeChannels }
}
