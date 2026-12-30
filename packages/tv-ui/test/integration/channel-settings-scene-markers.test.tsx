/**
 * A marker channel's scene filter: set from its marker filter's "Scene filter" field to a scene filter saved in Stash
 * (linked) or a new one of the channel's own, and edited in the filter editor in place of the marker filter. The
 * channel then only shows markers in the scenes it finds.
 *
 * @see docs/channels.md § "Scene filters for markers"
 */

import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ChannelConfig, SceneMarkersSource } from "../../src/components/channels/channel-config";
import { bootWithTvConfig, click, feedDoesNotShow, feedShows, setChannel, slides, tvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, alphaChannel } from "./helpers/channel-settings";
import { channelItem, filterNameField, listedChannels, openChannelSettings } from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

// Fixture filter "2" ("Alpha Scenes") finds scene-1/4/6, of which only scene-1 has markers: "Intro" and "Finale".
// Fixture filter "3" ("All Markers") finds every marker.
const allMarkersChannel: ChannelConfig = {
  id: "markers",
  sources: [{ type: "stash-saved-filter", savedFilterId: "3" }],
};
const inAlphaScenes: SceneMarkersSource = {
  type: "scene-markers",
  markers: { type: "stash-saved-filter", savedFilterId: "3" },
  scenes: { type: "stash-saved-filter", savedFilterId: "2" },
};

async function editChannel(name: string) {
  click(within(channelItem(name)).getByRole("button", { name: "Edit channel" }));
  return await editorOpen();
}

/** The editor's fields, once they're shown */
async function editorOpen() {
  return await waitFor(() => {
    const found = document.querySelector<HTMLElement>(".ChannelFilterEditorBody .FilterEditor");
    if (!found) throw new Error("The filter editor isn't open");
    return found;
  });
}

/** The marker filter's "Scene filter" field */
function sceneFilterField(editor: HTMLElement) {
  const field = editor.querySelector<HTMLElement>('.filter-field[data-field="scene_filter"]');
  if (!field) throw new Error("There's no Scene filter field");
  return field;
}

/** What the "Scene filter" field says is picked */
function pickedSceneFilter(editor: HTMLElement) {
  return within(sceneFilterField(editor)).getByRole("button", { name: "Scene filter" }).textContent;
}

/** Picks from the "Scene filter" field's dropdown */
async function pickSceneFilter(editor: HTMLElement, name: string) {
  click(within(sceneFilterField(editor)).getByRole("button", { name: "Scene filter" }));
  const popover = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(".SceneFilterPicker");
    if (!found) throw new Error("The scene filter picker isn't open");
    return found;
  });
  click(within(popover).getByRole("button", { name }));
}

async function savedChannel(id: string) {
  return (await tvConfig()).channels.find((channel) => channel.id === id);
}

describe("Scene filters for markers", () => {
  it("show only the markers in the scenes the scene filter finds", async () => {
    const app = await bootWithTvConfig((config) => setChannel(config, inAlphaScenes), "Intro");

    await feedShows(app, "Finale");
    await waitFor(() => expect(slides(app)).toHaveLength(2));
    // Markers in other scenes
    await feedDoesNotShow(app, "Highlight");
    await feedDoesNotShow(app, "Opening");

    await app.unmount();
  });

  it("are a marker filter's field, set to a Stash filter from its dropdown, and back to any scene", async () => {
    const everyMarker: ChannelConfig = { id: "every", sources: [{ type: "all", entityType: "marker" }] };
    const app = await bootWithTvConfig(
      (config) => config.set("channels", [alphaChannel, allMarkersChannel, everyMarker]),
      "Drift Duration",
    );
    await openChannelSettings();

    // A scene filter has no such field, nor has an "All markers" channel, which only has its order
    const sceneEditor = await editChannel("Alpha Scenes");
    expect(sceneEditor.querySelector('.filter-field[data-field="scene_filter"]')).toBeNull();
    click(screen.getByRole("button", { name: /Channels/ }));
    const allMarkersEditor = await editChannel("All markers");
    expect(allMarkersEditor.querySelector('.filter-field[data-field="scene_filter"]')).toBeNull();
    click(screen.getByRole("button", { name: /Channels/ }));

    const editor = await editChannel("All Markers");
    expect(pickedSceneFilter(editor)).toContain("Any scene");

    await pickSceneFilter(editor, "Alpha Scenes");
    // Kept with the channel at once, linked to the filter in Stash; the marker filter in Stash is unchanged
    await waitFor(async () => expect((await savedChannel("markers"))?.sources).toEqual([inAlphaScenes]));
    expect(integration.server.store.savedFilters.get("3")?.object_filter).not.toHaveProperty("scene_filter");
    await waitFor(() => expect(pickedSceneFilter(editor)).toContain("Alpha Scenes"));
    await feedShows(app, "Intro");
    await feedDoesNotShow(app, "Highlight");

    // Named after its marker filter alone
    click(screen.getByRole("button", { name: /Channels/ }));
    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "All Markers", "All markers"]));

    const reopened = await editChannel("All Markers");
    await pickSceneFilter(reopened, "Any scene");
    await waitFor(async () => expect((await savedChannel("markers"))?.sources).toEqual(allMarkersChannel.sources));

    await app.unmount();
  });

  it("can be a new one of the channel's own, edited in place of the marker filter, then saved to Stash", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [allMarkersChannel]), "Intro");
    await openChannelSettings();
    const editor = await editChannel("All Markers");

    await pickSceneFilter(editor, "New scene filter…");
    // In place of the marker filter, without a search term, order or "Has markers"
    await waitFor(() => expect(screen.getByRole("button", { name: /Marker filter/ })).toBeInTheDocument());
    const sceneEditor = await editorOpen();
    expect(filterNameField("Scene")).toHaveValue("New filter");
    expect(within(sceneEditor).queryByLabelText("Search term")).not.toBeInTheDocument();
    expect(within(sceneEditor).queryByLabelText("Sort by")).not.toBeInTheDocument();
    expect(sceneEditor.querySelector('.filter-field[data-criterion="has_markers"]')).toBeNull();
    expect(screen.getByText("Kept with the channel")).toBeInTheDocument();
    await waitFor(async () =>
      expect((await savedChannel("markers"))?.sources[0]).toMatchObject({
        type: "scene-markers",
        scenes: { type: "temporary-filter", filter: { name: "New filter" } },
      }),
    );

    fireEvent.change(filterNameField("Scene"), { target: { value: "Marked up" } });
    click(screen.getByRole("button", { name: "Save as new scene filter" }));
    const saved = await waitFor(() => {
      const filter = [...integration.server.store.savedFilters.values()].find((f) => f.name === "Marked up");
      if (!filter) throw new Error("Not saved");
      return filter;
    });
    // Linked in its place, and back to the marker filter
    await waitFor(async () =>
      expect((await savedChannel("markers"))?.sources).toEqual([
        {
          type: "scene-markers",
          markers: { type: "stash-saved-filter", savedFilterId: "3" },
          scenes: { type: "stash-saved-filter", savedFilterId: saved.id },
        },
      ]),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: /Channels/ })).toBeInTheDocument());
    const markerEditor = await editorOpen();
    await waitFor(() => expect(pickedSceneFilter(markerEditor)).toContain("Marked up"));
    integration.server.store.savedFilters.delete(saved.id);

    await app.unmount();
  });

  it("keep changes to a linked one in the channel only, if asked, leaving the filter in Stash as it is", async () => {
    const app = await bootWithTvConfig(
      (config) => config.set("channels", [{ id: "markers", sources: [inAlphaScenes] }]),
      "Intro",
    );
    await openChannelSettings();
    const editor = await editChannel("All Markers");

    click(within(sceneFilterField(editor)).getByRole("button", { name: "Edit scene filter" }));
    await waitFor(() => expect(filterNameField("Scene")).toHaveValue("Alpha Scenes"));
    fireEvent.change(filterNameField("Scene"), { target: { value: "Alpha, my way" } });
    const keep = screen.getByRole("button", { name: "Keep in this channel only" });
    await waitFor(() => expect(keep).toBeEnabled());
    expect(screen.getByRole("button", { name: "Update “Alpha Scenes” filter" })).toBeEnabled();
    click(keep);

    await waitFor(async () =>
      expect((await savedChannel("markers"))?.sources[0]).toMatchObject({
        type: "scene-markers",
        scenes: { type: "temporary-filter", filter: { name: "Alpha, my way" } },
      }),
    );
    expect(integration.server.store.savedFilters.get("2")?.name).toBe("Alpha Scenes");

    await app.unmount();
  });
});
