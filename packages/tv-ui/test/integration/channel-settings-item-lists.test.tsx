/**
 * Lists of scenes or markers: channels showing particular ones, in their order, started from the "Add channel"
 * dialog's "New list of …" (or a queue of hand-picked scenes from Stash), and edited in the list editor rather than the
 * filter editor: shown as rows or a grid, reordered, added to from a search and removed from, the feed previewing the
 * list beside it.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ChannelConfig, ItemListSource } from "../../src/components/channels/channel-config";
import { bootWithTvConfig, click, currentSlide, feedShows, sceneIdOf, slides, tvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, ALPHA_SCENE, alphaChannel } from "./helpers/channel-settings";
import {
  channelItem,
  listedChannels,
  listedTemporaryChannels,
  openAddChannelDialog,
  openChannelSettings,
} from "../helpers/channelSettings";

setupChannelSettingsTest();

function listChannel(list: Partial<ItemListSource> = {}): ChannelConfig {
  return {
    id: "my-list",
    sources: [
      { type: "item-list", entityType: "scene", name: "My list", ids: ["scene-5", "scene-8", "scene-2"], ...list },
    ],
  };
}

/** Boots on the list, saved after the "Alpha Scenes" channel, with the channel settings open */
async function bootOnList(list: Partial<ItemListSource> = {}, readyText = "Ember Evening") {
  const app = await bootWithTvConfig((config) => {
    config.set("channels", [alphaChannel, listChannel(list)]);
    config.set("lastViewedChannelId", "my-list");
  }, readyText);
  await openChannelSettings();
  return app;
}

/** Opens the channel's list in the list editor, from its row */
async function editList(name: string) {
  click(within(channelItem(name)).getByRole("button", { name: "Edit channel" }));
  return await listEditor();
}

/** The list editor, once it's open */
async function listEditor() {
  return await waitFor(() => {
    const editor = document.querySelector<HTMLElement>(".ItemListEditorBody");
    if (!editor) throw new Error("The list editor isn't open");
    return editor;
  });
}

/** The titles of the list editor's items, in order, as rows or tiles */
function listedItems(editor: HTMLElement) {
  return [...editor.querySelectorAll<HTMLElement>(".list-item .item-title, .grid-item .item-title")].map(
    (title) => title.textContent,
  );
}

/** The list's ids, as the channel has them */
async function savedIds(channelId = "my-list") {
  const source = (await tvConfig()).channels.find((channel) => channel.id === channelId)?.sources[0];
  return source?.type === "item-list" ? source.ids : undefined;
}

describe("Lists of scenes or markers", () => {
  it('are started from the "Add channel" dialog, empty, in a temporary channel, in the list editor', async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    const dialog = await openAddChannelDialog();

    click(within(dialog).getByRole("button", { name: "New list of scenes" }));

    const editor = await listEditor();
    expect(screen.getByLabelText("Scene list name:")).toHaveValue("New list");
    expect(editor).toHaveTextContent("No scenes in this list yet");
    expect(document.querySelector(".ChannelFilterEditorBody")).toBeNull();
    // The feed previews it beside the editor: nothing, as yet
    await waitFor(() => expect(slides(app)).toHaveLength(0));

    click(screen.getByRole("button", { name: /Channels/ }));
    await waitFor(() => expect(listedTemporaryChannels()).toEqual(["New list"]));

    await app.unmount();
  });

  it("are added to from a search, shown in the feed, and saved from the editor", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    click(within(await openAddChannelDialog()).getByRole("button", { name: "New list of scenes" }));
    const editor = await listEditor();

    fireEvent.change(within(editor).getByLabelText("Find scenes to add"), { target: { value: "Ember" } });
    click(await within(editor).findByRole("button", { name: "Add Ember Evening" }));

    await waitFor(() => expect(listedItems(editor)).toEqual(["Ember Evening"]));
    expect(within(editor).getByRole("button", { name: "Ember Evening is in the list" })).toBeDisabled();
    await feedShows(app, "Ember Evening");

    click(screen.getByRole("button", { name: "Save channel" }));
    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "New list"]));
    expect((await tvConfig()).channels.at(-1)?.sources).toEqual([
      { type: "item-list", entityType: "scene", name: "New list", ids: ["scene-5"] },
    ]);

    await app.unmount();
  });

  it("are shown in the feed in their order, and edited in the list editor, not the filter editor", async () => {
    const app = await bootOnList();
    expect(sceneIdOf(currentSlide(app))).toBe("scene-5");

    const editor = await editList("My list");

    expect(document.querySelector(".ChannelFilterEditorBody")).toBeNull();
    await waitFor(() => expect(listedItems(editor)).toEqual(["Ember Evening", "Horizon Hush", "Blueprint Boulevard"]));
    expect(editor).toHaveTextContent("3 scenes");

    await app.unmount();
  });

  it("save a saved channel's changes as they're made: removing an item, renaming it", async () => {
    const app = await bootOnList();
    const editor = await editList("My list");
    await waitFor(() => expect(listedItems(editor)).toEqual(["Ember Evening", "Horizon Hush", "Blueprint Boulevard"]));

    click(within(editor).getByRole("button", { name: "Remove Horizon Hush" }));
    fireEvent.change(screen.getByLabelText("Scene list name:"), { target: { value: "Evening picks" } });

    expect(listedItems(editor)).toEqual(["Ember Evening", "Blueprint Boulevard"]);
    await waitFor(async () => expect(await savedIds()).toEqual(["scene-5", "scene-2"]));
    await waitFor(async () =>
      expect((await tvConfig()).channels.at(-1)?.sources[0]).toMatchObject({ name: "Evening picks" }),
    );
    // Nothing to save: there's no button saving it, or note saying it's saved
    expect(screen.queryByRole("button", { name: "Save channel" })).toBeNull();

    await app.unmount();
  });

  it("are shown as rows or a grid of numbered thumbnails, with Stash's list and grid buttons", async () => {
    const app = await bootOnList();
    const editor = await editList("My list");
    await waitFor(() => expect(listedItems(editor)).toEqual(["Ember Evening", "Horizon Hush", "Blueprint Boulevard"]));
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "List" }).querySelector("[data-icon='list']")).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Grid" }).querySelector("[data-icon='table-cells-large']"),
    ).not.toBeNull();

    click(screen.getByRole("button", { name: "Grid" }));

    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    expect(editor.querySelector(".list-item")).toBeNull();
    expect(listedItems(editor)).toEqual(["Ember Evening", "Horizon Hush", "Blueprint Boulevard"]);
    expect([...editor.querySelectorAll(".grid-item .item-number")].map((number) => number.textContent)).toEqual([
      "1",
      "2",
      "3",
    ]);

    await app.unmount();
  });

  it("show the item clicked in the feed, and mark the one playing", async () => {
    const app = await bootOnList();
    const editor = await editList("My list");
    await waitFor(() => expect(listedItems(editor)).toEqual(["Ember Evening", "Horizon Hush", "Blueprint Boulevard"]));

    click(within(editor).getByRole("button", { name: /^Horizon Hush/ }));

    await waitFor(() => expect(sceneIdOf(currentSlide(app))).toBe("scene-8"));
    await waitFor(() =>
      expect(editor.querySelector("[aria-current='true'] .item-title")).toHaveTextContent("Horizon Hush"),
    );

    await app.unmount();
  });

  it("skip what's no longer in Stash, saying so in the editor", async () => {
    const app = await bootOnList({ ids: ["scene-5", "scene-gone", "scene-8"] });
    const editor = await editList("My list");

    await waitFor(() =>
      expect(listedItems(editor)).toEqual([
        "Ember Evening",
        "Missing scene (scene-gone): no longer in Stash",
        "Horizon Hush",
      ]),
    );
    // The feed shows the rest
    await feedShows(app, "Horizon Hush");

    await app.unmount();
  });

  it("can be of markers", async () => {
    const app = await bootOnList(
      { entityType: "marker", name: "Marker picks", ids: ["marker-3", "marker-1"] },
      "Highlight",
    );
    const editor = await editList("Marker picks");

    await waitFor(() => expect(listedItems(editor)).toEqual(["Highlight", "Intro"]));
    expect(screen.getByLabelText("Marker list name:")).toHaveValue("Marker picks");
    await feedShows(app, "Intro");

    await app.unmount();
  });
});
