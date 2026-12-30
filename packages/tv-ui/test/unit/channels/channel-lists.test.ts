import { beforeEach, describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { ChannelConfig, ChannelSourceTarget } from "../../../src/features/channels/channel-config";
import {
  findChannel,
  getAllChannels,
  getOrAddTemporaryChannel,
  isTemporaryChannel,
  keepTemporaryChannel,
  removeChannelsFromLists,
  updateChannel,
} from "../../../src/features/channels/channel-lists";
import { getChannelDraft, setChannelDraft } from "../../../src/features/channels/channel-drafts";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";
import { useChannelsState } from "../../../src/features/channels/channelsState";

/**
 * The saved channels (tvConfig, persisted) and the temporary ones (globalState, in memory only), as one list of
 * channels found by id.
 *
 * @see docs/channels.md § "Temporary channels"
 */

const savedChannel: ChannelConfig = { id: "saved", sources: [{ type: "all", entityType: "scene" }] };
const filter4: ChannelSourceTarget = { type: "stash-saved-filter", savedFilterId: "4" };
const tagged: ChannelSourceTarget = {
  type: "temporary-filter",
  filter: { mode: GQL.FilterMode.Scenes, name: "Tagged" },
};

beforeEach(() => {
  resetStores();
  useTvConfig.getState().set("channels", [savedChannel]);
});

describe("Temporary channels", () => {
  it("are listed after the saved channels, never among them", () => {
    const channel = getOrAddTemporaryChannel(filter4);

    expect(getAllChannels()).toEqual([savedChannel, channel]);
    expect(useTvConfig.getState().channels).toEqual([savedChannel]);
    expect(isTemporaryChannel(channel)).toBe(true);
    expect(isTemporaryChannel(savedChannel)).toBe(false);
  });

  it("are added at the end, one showing the same thing reused rather than added again", () => {
    const first = getOrAddTemporaryChannel(filter4);
    const second = getOrAddTemporaryChannel(tagged);

    expect(getOrAddTemporaryChannel(filter4)).toBe(first);
    expect(useChannelsState.getState().temporaryChannels).toEqual([first, second]);
  });

  it("are changed in their own list", () => {
    const channel = getOrAddTemporaryChannel(tagged);
    updateChannel(channel.id, (c) => ({ ...c, sources: [filter4] }));

    expect(findChannel(channel.id)?.sources).toEqual([filter4]);
    expect(useTvConfig.getState().channels).toEqual([savedChannel]);
  });

  it("move to the end of the saved channels once saved, keeping their id", () => {
    const channel = getOrAddTemporaryChannel(tagged);
    keepTemporaryChannel(channel.id, filter4);

    expect(useChannelsState.getState().temporaryChannels).toEqual([]);
    expect(useTvConfig.getState().channels).toEqual([savedChannel, { id: channel.id, sources: [filter4] }]);
  });

  it("are removed with their unsaved changes, as saved ones are", () => {
    const channel = getOrAddTemporaryChannel(filter4);
    const draft = { mode: GQL.FilterMode.Scenes, name: "Edited", find_filter: { q: "peak" } };
    setChannelDraft(channel.id, { filter: draft, baseline: { ...draft, find_filter: {} } });

    removeChannelsFromLists([channel.id]);

    expect(useChannelsState.getState().temporaryChannels).toEqual([]);
    expect(getChannelDraft(channel.id)).toBeUndefined();
    expect(useTvConfig.getState().channels).toEqual([savedChannel]);
  });
});
