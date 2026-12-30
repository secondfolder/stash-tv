/**
 * Channel settings in the settings panel: the list of channels, the temporary channels' list after it,
 * and the channel on startup. Where Stash's saved filters or the feed come into it, they're integration tested.
 *
 * @see docs/channels.md
 */

import { beforeEach, describe, expect, it } from "vitest";
import React from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import SettingsPanel from "../../../src/components/settings/SettingsPanel";
import type { ChannelConfig } from "../../../src/features/channels/channel-config";
import { useTvConfig } from "../../../src/config/tvConfig";
import { useShownFilterLoading } from "../../../src/features/channels/useShownFilterLoading";
import {
  allMarkersChannel,
  channelItem,
  defaultChannel,
  listedChannels,
  listedTemporaryChannels,
  openChannelSettings,
  startupChannelSelect,
} from "../../helpers/channelSettings";
import { chooseSelectOption } from "../../helpers/selects";
import { renderOnSlide } from "../support/render";
import { resetStores } from "../support/stores";
import { useChannelsState } from "../../../src/features/channels/channelsState";

beforeEach(() => {
  resetStores();
});

// Chooses the startup channel, as the feed page does in the app
function FilterLoading() {
  useShownFilterLoading();
  return null;
}

async function renderChannelSettings() {
  renderOnSlide(
    <>
      <FilterLoading />
      <SettingsPanel />
    </>,
  );
  await openChannelSettings();
}

function setChannels(channels: ChannelConfig[]) {
  act(() => useTvConfig.getState().set("channels", channels));
}

describe("Channel settings", () => {
  it('starts new users with a single "All scenes" channel that can\'t be deleted', async () => {
    await renderChannelSettings();

    expect(listedChannels()).toEqual(["All scenes"]);
    const item = channelItem("All scenes");
    expect(within(item).getByRole("button", { name: "All scenes" })).toHaveAttribute("aria-current", "true");
    expect(within(item).queryByRole("button", { name: "Delete channel" })).not.toBeInTheDocument();
  });
});

/** @see docs/channels.md § "Temporary channels" */
describe("Temporary channels", () => {
  const deltaChannel: ChannelConfig = {
    id: "temporary-delta",
    sources: [
      {
        type: "temporary-filter",
        filter: {
          mode: GQL.FilterMode.Scenes,
          name: "Tagged Delta",
          object_filter: {
            tags: {
              modifier: GQL.CriterionModifier.IncludesAll,
              value: { items: [{ id: "tag-delta", label: "Delta" }], excluded: [], depth: 0 },
            },
          },
        },
      },
    ],
  };
  const epsilonChannel: ChannelConfig = {
    id: "temporary-epsilon",
    sources: [{ type: "temporary-filter", filter: { mode: GQL.FilterMode.Scenes, name: "Tagged Epsilon" } }],
  };

  function setTemporaryChannels(channels: ChannelConfig[]) {
    act(() => useChannelsState.getState().set("temporaryChannels", channels));
  }

  it('are listed under a heading of their own, after the saved ones and before "Add channel", without an Unsaved badge', async () => {
    setChannels([defaultChannel, allMarkersChannel]);
    setTemporaryChannels([deltaChannel]);
    await renderChannelSettings();

    await waitFor(() => expect(listedChannels()).toEqual(["All scenes", "All markers", "Tagged Delta"]));
    expect(listedTemporaryChannels()).toEqual(["Tagged Delta"]);
    const group = screen.getByRole("group", { name: "Temporary Channels" });
    expect(group).toHaveTextContent("These go once Stash TV is closed");
    expect(group.compareDocumentPosition(screen.getByRole("button", { name: "Add channel" }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const item = channelItem("Tagged Delta");
    expect(within(item).queryByText(/Unsaved/)).not.toBeInTheDocument();
    // Its grab handle's shown even as the only one
    expect(item.querySelector(".drag-handle")).not.toHaveClass("disable");
    // Its + before its edit and delete buttons
    expect(
      within(item)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label"))
        .filter(Boolean),
    ).toEqual(["Save channel", "Edit channel", "Delete channel"]);
  });

  it("aren't listed while there are none", async () => {
    await renderChannelSettings();

    expect(screen.queryByRole("group", { name: "Temporary Channels" })).not.toBeInTheDocument();
  });

  it("marks a saved channel with unsaved changes to its filter", async () => {
    setChannels([defaultChannel]);
    act(() =>
      useChannelsState.getState().set("modifiedChannels", {
        [defaultChannel.id]: {
          filter: { mode: GQL.FilterMode.Scenes, name: "All scenes", find_filter: { sort: "date" } },
          baseline: { mode: GQL.FilterMode.Scenes, name: "All scenes", find_filter: { sort: "random" } },
        },
      }),
    );
    await renderChannelSettings();

    await waitFor(() =>
      expect(within(channelItem("All scenes")).getByRole("button", { name: "Unsaved changes" })).toBeInTheDocument(),
    );
  });

  it("can be deleted even when the last saved one can't", async () => {
    setChannels([defaultChannel]);
    setTemporaryChannels([deltaChannel, epsilonChannel]);
    await renderChannelSettings();

    await waitFor(() => expect(listedChannels()).toEqual(["All scenes", "Tagged Delta", "Tagged Epsilon"]));
    expect(within(channelItem("All scenes")).queryByRole("button", { name: "Delete channel" })).not.toBeInTheDocument();
    await userEvent.click(within(channelItem("Tagged Delta")).getByRole("button", { name: "Delete channel" }));

    await waitFor(() => expect(listedChannels()).toEqual(["All scenes", "Tagged Epsilon"]));
    expect(useChannelsState.getState().temporaryChannels).toEqual([epsilonChannel]);
    expect(useTvConfig.getState().channels).toEqual([defaultChannel]);
  });
});

describe("Channel on startup", () => {
  /** @see docs/channels.md § "Startup channel" */
  it("is chosen in the Settings tab", async () => {
    await renderChannelSettings();

    await chooseSelectOption(startupChannelSelect(), "First in list");

    expect(useTvConfig.getState().startupChannel).toBe("first");
  });
});
