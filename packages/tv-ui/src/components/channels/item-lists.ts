import { useGlobalState } from "../../store/globalState";
import { showTemporarySource } from "../../hooks/useMediaItemFilters";
import { ChannelSourceEntityType, ItemListSource, NEW_LIST_NAME } from "./channel-config";
import { findChannel, updateChannel } from "./channel-lists";

/**
 * Lists of scenes or markers (`ItemListSource`): making one, and changing one, whether its channel is saved or
 * temporary. A saved one's changes are saved as they're made: the list's kept in the channel itself, so there's no
 * Stash filter to save it to, nor anything else to get out of step with.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

/** Start a new list of the type: an empty one in a temporary channel, open in the list editor */
export function startNewItemList(entityType: ChannelSourceEntityType) {
  const channelId = showTemporarySource({ type: "item-list", entityType, name: NEW_LIST_NAME, ids: [] })
  useGlobalState.getState().set("channelFilterEditor", { channelId, isNew: true })
}

/** The channel's list, if it shows one */
export function getItemList(channelId: string): ItemListSource | undefined {
  const source = findChannel(channelId)?.sources[0]
  return source?.type === "item-list" ? source : undefined
}

/** Change the channel's list, if it shows one */
export function updateItemList(channelId: string, update: (list: ItemListSource) => ItemListSource) {
  updateChannel(channelId, channel => ({
    ...channel,
    sources: channel.sources.map((source, index) => index === 0 && source.type === "item-list" ? update(source) : source),
  }))
}

/** The ids with those given added, each once: after the rest, or at `index` */
export function addIds(ids: readonly string[], toAdd: readonly string[], index = ids.length) {
  const adding = toAdd.filter((id, i) => !ids.includes(id) && toAdd.indexOf(id) === i)
  return [...ids.slice(0, index), ...adding, ...ids.slice(index)]
}

/** The ids with one moved to `index` */
export function moveId(ids: readonly string[], id: string, index: number) {
  const without = ids.filter(other => other !== id)
  return [...without.slice(0, index), id, ...without.slice(index)]
}
