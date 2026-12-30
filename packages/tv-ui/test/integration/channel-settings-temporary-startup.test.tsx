/**
 * A temporary channel's media in the feed, and which channel the feed shows on startup. The rest of the channel
 * settings (where they don't need Stash's saved filters or the feed) is unit tested, in
 * test/unit/channels/channelSettings.test.tsx.
 *
 * @see docs/channels.md
 */

import { describe, expect, it } from "vitest";
import { act, waitFor, within } from "@testing-library/react";
import { savedTvConfig } from "./helpers/harness";
import { bootWithTvConfig, feedShows, click, tvConfig, feedDoesNotShow, temporaryChannels } from "./helpers/feed";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { ChannelConfig } from "../../src/features/channels/channel-config";
import { setupChannelSettingsTest, ALPHA_SCENE, MARKER, alphaChannel } from "./helpers/channel-settings";
import { allMarkersChannel, openChannelSettings, channelItem } from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

/** @see docs/channels.md § "Temporary channels" */
describe("Temporary channels", () => {
  // "Delta" is on "Ember Evening" and "Horizon Hush" only
  const DELTA_SCENE = "Ember Evening";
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

  async function addTemporaryChannel() {
    const { useChannelsState } = await import("../../src/features/channels/channelsState");
    await act(async () =>
      useChannelsState.getState().set("temporaryChannels", (channels) => [...channels, deltaChannel]),
    );
  }

  it("show their filter's media, without becoming the last viewed channel or being saved", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, ALPHA_SCENE);
    await addTemporaryChannel();
    await openChannelSettings();

    click(within(channelItem("Tagged Delta")).getByRole("button", { name: /Tagged Delta/ }));

    await feedShows(app, DELTA_SCENE);
    await feedDoesNotShow(app, ALPHA_SCENE);
    await waitFor(() => expect(savedTvConfig(integration).channels).toEqual([alphaChannel]));
    expect(savedTvConfig(integration).lastViewedChannelId).toBe("alpha");

    await app.unmount();
  });

  it("are kept after switching to another channel, to be switched back to", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, ALPHA_SCENE);
    await addTemporaryChannel();
    await openChannelSettings();
    click(within(channelItem("Tagged Delta")).getByRole("button", { name: /Tagged Delta/ }));
    await feedShows(app, DELTA_SCENE);

    click(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }));

    await feedShows(app, ALPHA_SCENE);
    expect((await tvConfig()).channels).toEqual([alphaChannel]);
    expect(await temporaryChannels()).toEqual([deltaChannel]);

    await app.unmount();
  });
});

describe("Channel on startup", () => {
  /** @see docs/channels.md § "Startup channel" */
  const twoChannels = (startupChannel: "last-viewed" | "first") => (config: Awaited<ReturnType<typeof tvConfig>>) => {
    config.set("channels", [alphaChannel, allMarkersChannel]);
    config.set("lastViewedChannelId", "all-markers");
    config.set("startupChannel", startupChannel);
  };

  it("shows the last viewed channel by default", async () => {
    const app = await bootWithTvConfig(twoChannels("last-viewed"), MARKER);
    await app.unmount();
  });

  it("shows the first channel when set to, without forgetting the last viewed one", async () => {
    const app = await bootWithTvConfig(twoChannels("first"), ALPHA_SCENE);
    expect((await tvConfig()).lastViewedChannelId).toBe("all-markers");
    await app.unmount();
  });
});
