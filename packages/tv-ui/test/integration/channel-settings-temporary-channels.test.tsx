/**
 * Temporary channels: whatever the feed's shown that isn't a saved channel, however it got there, each listed the same
 * way under "Temporary Channels", kept until they're deleted or Stash TV closes, and saved with their +, which moves
 * them to the saved channels, saving to Stash only what has to be.
 *
 * @see docs/channels.md § "Temporary channels"
 */

import { describe, expect, it, onTestFinished } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { bootWithTvConfig, click, feedShows, temporaryChannels, tvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, ALPHA_SCENE, alphaChannel } from "./helpers/channel-settings";
import { showTemporaryEntityFilter } from "./helpers/entity-popovers";
import {
  channelItem,
  listedChannels,
  listedTemporaryChannels,
  openChannelSettings,
  startNewFilter,
} from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

/** Fixture filter "4", "Beta Markers": markers with the beta tag, one of them "Peak" */
const BETA_MARKERS = { type: "stash-saved-filter", savedFilterId: "4" } as const;

/** Shows the target in a temporary channel, as watching it for now from the "Add channel" dialog does */
async function watchForNow(target: typeof BETA_MARKERS) {
  const { showTemporarySource } = await import("../../src/features/channels/useMediaItemFilters");
  await act(async () => showTemporarySource(target));
}

/** The labels of a channel row's buttons, besides the one choosing it */
function rowControls(name: string) {
  return [...channelItem(name).querySelectorAll<HTMLElement>(".controls button, button.unsaved-badge")].map(
    (button) => button.getAttribute("aria-label") ?? button.textContent,
  );
}

/** The id of the channel listed with the name */
function channelId(name: string) {
  const id = channelItem(name).dataset.channelId;
  if (!id) throw new Error(`"${name}" has no channel id`);
  return id;
}

/** Opens the channel's filter in the editor, from its row */
async function editChannel(name: string) {
  click(within(channelItem(name)).getByRole("button", { name: "Edit channel" }));
  return await waitFor(() => {
    const editor = document.querySelector<HTMLElement>(".ChannelFilterEditorBody .FilterEditor");
    if (!editor) throw new Error("The filter editor isn't open");
    return editor;
  });
}

function saveChannelButton(name: string) {
  return within(channelItem(name)).getByRole("button", { name: "Save channel" });
}

describe("Temporary channels", () => {
  it("are listed the same way whatever they show: after the saved ones, draggable, with +, edit and delete", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();

    await watchForNow(BETA_MARKERS);
    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });

    await waitFor(() => expect(listedTemporaryChannels()).toEqual(["Beta Markers", "Carol Chase"]));
    expect(listedChannels()).toEqual(["Alpha Scenes", "Beta Markers", "Carol Chase"]);
    for (const name of ["Beta Markers", "Carol Chase"]) {
      // No "Unsaved" badge: the list they're in says they aren't saved
      expect(rowControls(name)).toEqual(["Save channel", "Edit channel", "Delete channel"]);
      expect(channelItem(name).querySelector(".drag-handle")).not.toHaveClass("disable");
    }
    // Never among the saved channels
    expect((await tvConfig()).channels).toEqual([alphaChannel]);

    await app.unmount();
  });

  it("are kept after switching to another channel, and shown again rather than added again", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");

    click(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }));
    await feedShows(app, ALPHA_SCENE);
    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });
    await waitFor(() => expect(listedTemporaryChannels()).toEqual(["Beta Markers", "Carol Chase"]));

    // The same again switches to the one showing it
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");
    expect(listedTemporaryChannels()).toEqual(["Beta Markers", "Carol Chase"]);
    expect(within(channelItem("Beta Markers")).getByRole("button", { name: /Beta Markers/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    // Never remembered as the last viewed: they won't be there next time
    expect((await tvConfig()).lastViewedChannelId).toBe("alpha");

    await app.unmount();
  });

  it("save a Stash filter they show, unedited, without saving it to Stash", async () => {
    const before = structuredClone(integration.server.store.savedFilters.get("4"));
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");
    const id = await waitFor(() => channelId("Beta Markers"));

    click(saveChannelButton("Beta Markers"));

    await waitFor(async () =>
      expect((await tvConfig()).channels).toEqual([alphaChannel, { id, sources: [BETA_MARKERS] }]),
    );
    expect(await temporaryChannels()).toEqual([]);
    expect(screen.queryByRole("group", { name: "Temporary Channels" })).not.toBeInTheDocument();
    // Not saved over: it may have changed in Stash since it was shown
    expect(integration.server.store.savedFilters.get("4")).toEqual(before);
    expect(integration.server.store.savedFilters.size).toBe(4);
    // Still showing, now as a saved channel, remembered as the last viewed
    expect(within(channelItem("Beta Markers")).getByRole("button", { name: /Beta Markers/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect((await tvConfig()).lastViewedChannelId).toBe(id);

    await app.unmount();
  });

  it("save edits to a Stash filter they show over it, then move to the saved channels", async () => {
    // Put back afterwards, for the tests after this one
    const { savedFilters } = integration.server.store;
    const original = structuredClone(savedFilters.get("4")!);
    onTestFinished(() => void savedFilters.set("4", original));
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");
    const id = await waitFor(() => channelId("Beta Markers"));

    // Edited as any channel is, its edits a draft against the Stash filter
    const editor = await editChannel("Beta Markers");
    fireEvent.input(within(editor).getByLabelText("Search term"), { target: { value: "peak" } });
    const { getChannelDraft } = await import("../../src/features/channels/channel-drafts");
    await waitFor(() => expect(getChannelDraft(id)?.filter.find_filter?.q).toBe("peak"));
    click(screen.getByRole("button", { name: /Channels/ }));
    click(await waitFor(() => saveChannelButton("Beta Markers")));

    await waitFor(() => expect(integration.server.store.savedFilters.get("4")?.find_filter?.q).toBe("peak"));
    await waitFor(async () =>
      expect((await tvConfig()).channels).toEqual([alphaChannel, { id, sources: [BETA_MARKERS] }]),
    );
    expect(getChannelDraft(id)).toBeUndefined();

    await app.unmount();
  });

  it("save a filter of their own to Stash under its name", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });
    const id = await waitFor(() => channelId("Carol Chase"));

    click(saveChannelButton("Carol Chase"));

    const saved = await waitFor(() => {
      const found = [...integration.server.store.savedFilters.values()].find((filter) => filter.name === "Carol Chase");
      if (!found) throw new Error("Not saved to Stash");
      return found;
    });
    expect(saved.mode).toBe(GQL.FilterMode.Scenes);
    await waitFor(async () =>
      expect((await tvConfig()).channels).toEqual([
        alphaChannel,
        { id, sources: [{ type: "stash-saved-filter", savedFilterId: saved.id }] },
      ]),
    );

    await app.unmount();
  });

  it("ask for a name when their own filter's won't do", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    // Still called "New filter"
    await startNewFilter("Scenes");
    click(await waitFor(() => screen.getByRole("button", { name: /Channels/ })));

    click(await waitFor(() => saveChannelButton("New filter")));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Save as a new filter");
    // Nothing else to choose: it's not a channel showing a filter of its own yet
    expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Everything new" } });
    click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Everything new"]));
    expect(listedTemporaryChannels()).toEqual([]);
    expect([...integration.server.store.savedFilters.values()].map((filter) => filter.name)).toContain(
      "Everything new",
    );

    await app.unmount();
  });

  /** @see docs/channels.md § "Lists of scenes or markers" */
  it("saves a list of hand-picked scenes with the channel, not as a Stash filter", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    const { showTemporarySource } = await import("../../src/features/channels/useMediaItemFilters");
    const list = {
      type: "item-list" as const,
      entityType: "scene" as const,
      name: "Queue",
      ids: ["scene-5", "scene-1"],
    };
    await act(async () => {
      showTemporarySource(list);
    });
    const savedFilters = integration.server.store.savedFilters.size;

    click(await waitFor(() => saveChannelButton("Queue")));

    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Queue"]));
    expect(listedTemporaryChannels()).toEqual([]);
    expect((await tvConfig()).channels.at(-1)?.sources).toEqual([list]);
    expect(integration.server.store.savedFilters.size).toBe(savedFilters);

    await app.unmount();
  });

  it("keep their edits while others are shown, and lose them when deleted", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");
    const id = await waitFor(() => channelId("Beta Markers"));
    const editor = await editChannel("Beta Markers");
    fireEvent.input(within(editor).getByLabelText("Search term"), { target: { value: "peak" } });
    const { getChannelDraft } = await import("../../src/features/channels/channel-drafts");
    await waitFor(() => expect(getChannelDraft(id)).toBeDefined());
    click(screen.getByRole("button", { name: /Channels/ }));

    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });
    await waitFor(() => expect(listedTemporaryChannels()).toEqual(["Beta Markers", "Carol Chase"]));
    expect(getChannelDraft(id)?.filter.find_filter?.q).toBe("peak");

    click(within(channelItem("Beta Markers")).getByRole("button", { name: "Delete channel" }));
    await waitFor(() => expect(listedTemporaryChannels()).toEqual(["Carol Chase"]));
    expect(getChannelDraft(id)).toBeUndefined();

    await app.unmount();
  });
});
