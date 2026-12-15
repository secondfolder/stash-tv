/**
 * The unsaved (temporary) channel: whatever the feed's showing that isn't a channel, however it got there, listed the
 * same way below the channels, kept until it's replaced, and added to the list for good with its +, which saves to
 * Stash only what has to be.
 *
 * @see docs/channels.md § "Temporary channel"
 */

import { describe, expect, it, onTestFinished } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { bootWithTvConfig, click, feedShows, tvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, ALPHA_SCENE, alphaChannel } from "./helpers/channel-settings";
import { showTemporaryEntityFilter } from "./helpers/entity-popovers";
import { channelItem, listedChannels, openChannelSettings, startNewFilter } from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

/** Fixture filter "4", "Beta Markers": markers with the beta tag, one of them "Peak" */
const BETA_MARKERS = { type: "stash-saved-filter", savedFilterId: "4" } as const;

/** Shows the target in the temporary channel, as watching it for now from the "Add channel" dialog does */
async function watchForNow(target: typeof BETA_MARKERS) {
  const { showTemporarySource } = await import("../../src/hooks/useMediaItemFilters");
  await act(async () => showTemporarySource(target));
}

/** The labels of a channel row's buttons, besides the one choosing it */
function rowControls(name: string) {
  return [...channelItem(name).querySelectorAll<HTMLElement>(".controls button, button.unsaved-badge")]
    .map((button) => button.getAttribute("aria-label") ?? button.textContent);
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

function addAsChannelButton(name: string) {
  return within(channelItem(name)).getByRole("button", { name: "Add as channel" });
}

describe("Unsaved channel", () => {
  it("is listed the same way whatever it shows: last, not draggable, unsaved, with edit, + and delete", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();

    for (const [show, name] of [
      [() => watchForNow(BETA_MARKERS), "Beta Markers"],
      [() => showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" }), "Carol Chase"],
    ] as const) {
      await show();
      await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", name]));
      expect(rowControls(name)).toEqual(["Unsaved", "Edit channel", "Add as channel", "Delete channel"]);
      // Its handle's there, to line it up with the others, but disabled (hidden)
      expect(channelItem(name).querySelector(".drag-handle")).toHaveClass("disable");
    }

    await app.unmount();
  });

  it("is kept after switching to another channel, whatever it shows, until it's replaced", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");

    click(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }));

    await feedShows(app, ALPHA_SCENE);
    expect((await tvConfig()).channels).toEqual([alphaChannel, { id: "temporary", sources: [BETA_MARKERS] }]);
    expect(listedChannels()).toEqual(["Alpha Scenes", "Beta Markers"]);

    // Replaced by what's shown next
    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });
    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Carol Chase"]));

    await app.unmount();
  });

  it("adds a Stash filter it shows, unedited, without saving it to Stash", async () => {
    const before = structuredClone(integration.server.store.savedFilters.get("4"));
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");

    click(await waitFor(() => addAsChannelButton("Beta Markers")));

    await waitFor(async () => expect((await tvConfig()).channels).toEqual([
      alphaChannel,
      { id: expect.not.stringMatching(/^temporary$/), sources: [BETA_MARKERS] },
    ]));
    // Not saved over: it may have changed in Stash since it was shown
    expect(integration.server.store.savedFilters.get("4")).toEqual(before);
    expect(integration.server.store.savedFilters.size).toBe(4);
    // Still showing, now as the channel
    expect(within(channelItem("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .toHaveAttribute("aria-current", "true");
    expect(within(channelItem("Beta Markers")).queryByText("Unsaved")).not.toBeInTheDocument();

    await app.unmount();
  });

  it("saves edits to a Stash filter it shows over it, then adds it", async () => {
    // Put back afterwards, for the tests after this one
    const { savedFilters } = integration.server.store;
    const original = structuredClone(savedFilters.get("4")!);
    onTestFinished(() => void savedFilters.set("4", original));
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");

    // Edited as any channel is, its edits a draft against the Stash filter
    const editor = await editChannel("Beta Markers");
    fireEvent.input(within(editor).getByLabelText("Search term"), { target: { value: "peak" } });
    await waitFor(async () => {
      const { getChannelDraft } = await import("../../src/components/channels/channel-drafts");
      expect(getChannelDraft("temporary")?.filter.find_filter?.q).toBe("peak");
    });
    click(screen.getByRole("button", { name: /Channels/ }));
    click(await waitFor(() => addAsChannelButton("Beta Markers")));

    await waitFor(() => expect(integration.server.store.savedFilters.get("4")?.find_filter?.q).toBe("peak"));
    await waitFor(async () => expect((await tvConfig()).channels).toEqual([
      alphaChannel,
      { id: expect.not.stringMatching(/^temporary$/), sources: [BETA_MARKERS] },
    ]));
    const { getChannelDraft } = await import("../../src/components/channels/channel-drafts");
    expect(getChannelDraft("temporary")).toBeUndefined();

    await app.unmount();
  });

  it("saves a filter of its own to Stash under its name, then adds it", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });

    click(await waitFor(() => addAsChannelButton("Carol Chase")));

    const saved = await waitFor(() => {
      const found = [...integration.server.store.savedFilters.values()].find((filter) => filter.name === "Carol Chase");
      if (!found) throw new Error("Not saved to Stash");
      return found;
    });
    expect(saved.mode).toBe(GQL.FilterMode.Scenes);
    await waitFor(async () => expect((await tvConfig()).channels).toEqual([
      alphaChannel,
      { id: expect.not.stringMatching(/^temporary$/), sources: [{ type: "stash-saved-filter", savedFilterId: saved.id }] },
    ]));

    await app.unmount();
  });

  it("asks for a name when its own filter's won't do", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    // Still called "New filter"
    await startNewFilter("Scenes");
    click(await waitFor(() => screen.getByRole("button", { name: /Channels/ })));

    click(await waitFor(() => addAsChannelButton("New filter")));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Save as a new filter");
    // Nothing else to choose: it's not a channel showing a filter of its own yet
    expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Everything new" } });
    click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Everything new"]));
    expect([...integration.server.store.savedFilters.values()].map((filter) => filter.name)).toContain("Everything new");

    await app.unmount();
  });

  it("can't add a queue of hand-picked scenes, which a Stash filter can't hold", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    const { showTemporaryFilter } = await import("../../src/hooks/useMediaItemFilters");
    await act(async () => showTemporaryFilter({ mode: GQL.FilterMode.Scenes, name: "Queue", scene_ids: ["scene-1"] }));

    await waitFor(() => expect(addAsChannelButton("Queue")).toBeDisabled());

    await app.unmount();
  });

  it("drops edits made to what it showed once it's replaced", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    await watchForNow(BETA_MARKERS);
    await feedShows(app, "Peak");
    const editor = await editChannel("Beta Markers");
    fireEvent.input(within(editor).getByLabelText("Search term"), { target: { value: "peak" } });
    const { getChannelDraft } = await import("../../src/components/channels/channel-drafts");
    await waitFor(() => expect(getChannelDraft("temporary")).toBeDefined());

    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });

    expect(getChannelDraft("temporary")).toBeUndefined();

    await app.unmount();
  });
});
