import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useGlobalState } from "../../../store/globalState";
import {
  type ChannelFilterPart,
  makeEmptySavedFilter,
  NEW_FILTER_NAME,
  type TemporaryFilter,
} from "../../channels/channel-config";

/** A new filter of the mode, showing everything, to start a new channel from */
export function makeNewFilter(mode: GQL.FilterMode): TemporaryFilter {
  const { mode: _mode, name: _name, find_filter, object_filter } = makeEmptySavedFilter(mode);
  return { mode, name: NEW_FILTER_NAME, find_filter, object_filter };
}

/** Edit a part of the channel's filter: the filter, or the scene filter for a marker channel's scenes */
export function openChannelFilterPart(channelId: string, part: ChannelFilterPart) {
  const { channelFilterEditor, set } = useGlobalState.getState();
  set("channelFilterEditor", {
    channelId,
    isNew: channelFilterEditor?.channelId === channelId ? channelFilterEditor.isNew : undefined,
    part: part === "scenes" ? "scenes" : undefined,
  });
}

/** More than this many filters and a list of them to pick from has a box finding one */
export const FIND_SAVED_FILTER_FROM = 8;
