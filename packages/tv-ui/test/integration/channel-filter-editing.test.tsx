/**
 * Editing a channel's filter in the settings panel: unsaved until it's saved to Stash, over its filter or as a new one.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { savedTvConfig } from "./helpers/harness";
import {
  bootWithTvConfig,
  currentSlide,
  feedDoesNotShow,
  feedShows,
  click,
  goToSlide,
  sceneIdOf,
  tvConfig,
} from "./helpers/feed";
import { setupChannelSettingsTest, ALPHA_SCENE, alphaChannel } from "./helpers/channel-settings";
import { temporaryChannelFilter } from "./helpers/entity-popovers";
import {
  channelItem,
  filterEditorPart,
  filterNameField,
  listedChannels,
  openChannelSettings,
  startNewFilter,
} from "../helpers/channelSettings";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { ChannelConfig } from "../../src/components/channels/channel-config";
import { getFilterOptions } from "stash-ui/dist/src/models/list-filter/factory";

const integration = setupChannelSettingsTest();

// Another of the scenes filter "2" ("Alpha Scenes") shows, which a search for ALPHA_SCENE's title leaves out
const OTHER_ALPHA_SCENE = "Aurora Ascending";

// Saving changes the server's saved filters, in place: each test starts with copies of the fixtures' own
let originalFilters: Map<string, unknown>;
beforeEach(() => {
  originalFilters = structuredClone(new Map(integration.server.store.savedFilters));
});
afterEach(() => {
  const { savedFilters } = integration.server.store;
  savedFilters.clear();
  for (const [id, filter] of originalFilters) savedFilters.set(id, filter as never);
});

async function editChannel(name: string) {
  click(within(channelItem(name)).getByRole("button", { name: "Edit channel" }));
  return await waitFor(() => {
    const editor = document.querySelector<HTMLElement>(".ChannelFilterEditorBody .FilterEditor");
    if (!editor) throw new Error("The filter editor isn't open");
    return editor;
  });
}

function backToChannels() {
  click(within(filterEditorPart("header")).getByRole("button", { name: /Channels/ }));
}

/** Clicks one of the footer's buttons saving the filter, once it's enabled (when the change reaches the draft) */
async function clickOnceEnabled(name: string) {
  const button = within(filterEditorPart("footer")).getByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  click(button);
}

/** The footer's button reverting the changes, only usable while there are changes */
function revertButton() {
  return within(filterEditorPart("footer")).getByRole("button", { name: "Revert" });
}

/** The fields the editor lists, by criterion type */
function listedFields(editor: HTMLElement) {
  return [...editor.querySelectorAll<HTMLElement>(".filter-field[data-criterion]")].map(
    (field) => field.dataset.criterion,
  );
}

/** The fields Stash's own "Edit Filter" dialog lists for the mode */
function stashDialogFields(mode: GQL.FilterMode) {
  return getFilterOptions(mode)
    .criterionOptions.filter((option) => !option.hidden)
    .map((option) => option.type as string);
}

async function startNewChannel(kind: "Scenes" | "Markers" = "Scenes") {
  await startNewFilter(kind);
  return await waitFor(() => {
    const found = document.querySelector<HTMLElement>(".ChannelFilterEditorBody .FilterEditor");
    if (!found) throw new Error("The filter editor isn't open");
    return found;
  });
}

/** Types in the search term, as a browser does: an `input` event (which the editor tells typing by) */
function search(editor: HTMLElement, text: string) {
  fireEvent.input(within(editor).getByLabelText("Search term"), { target: { value: text } });
}

describe("Editing a channel's filter", () => {
  it("shows the edited filter without saving it, marking the channel unsaved (opening it again) until it's reverted", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    expect(filterNameField("Scene")).toHaveValue("Alpha Scenes");
    search(editor, ALPHA_SCENE);

    await feedDoesNotShow(app, OTHER_ALPHA_SCENE);
    await feedShows(app, ALPHA_SCENE);
    expect(revertButton()).toBeEnabled();
    // Nothing's saved: not the channel, nor its filter in Stash
    expect((await tvConfig()).channels).toEqual([alphaChannel]);
    expect(integration.server.store.savedFilters.get("2")?.find_filter?.q).toBe("");

    backToChannels();
    const badge = await waitFor(() =>
      within(channelItem("Alpha Scenes")).getByRole("button", { name: "Unsaved changes" }),
    );

    // The badge opens its filter again, as its edit button does
    click(badge);
    await waitFor(() => expect(document.querySelector(".ChannelFilterEditorBody .FilterEditor")).toBeInTheDocument());
    click(revertButton());
    await feedShows(app, OTHER_ALPHA_SCENE);
    expect(revertButton()).toBeDisabled();

    await app.unmount();
  });

  it("saves the changes over the channel's filter in Stash", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    search(editor, ALPHA_SCENE);
    await feedDoesNotShow(app, OTHER_ALPHA_SCENE);
    const save = within(filterEditorPart("footer")).getByRole("button", { name: "Update “Alpha Scenes” filter" });
    await waitFor(() => expect(save).toBeEnabled());
    click(save);

    await waitFor(() => expect(integration.server.store.savedFilters.get("2")?.find_filter?.q).toBe(ALPHA_SCENE));
    expect(integration.server.store.savedFilters.get("2")?.name).toBe("Alpha Scenes");
    await waitFor(() => expect(revertButton()).toBeDisabled());
    // The channel shows the filter as it's now saved
    await feedShows(app, ALPHA_SCENE);
    expect((await tvConfig()).channels).toEqual([alphaChannel]);

    await app.unmount();
  });

  it("saves the changes as a new filter, added as a channel after the one edited", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    search(editor, ALPHA_SCENE);
    await clickOnceEnabled("Save as new filter");
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Just Drift" } });
    click(within(dialog).getByLabelText(/Keep showing/));
    click(within(dialog).getByRole("button", { name: "Save" }));

    const saved = await waitFor(() => {
      const filter = [...integration.server.store.savedFilters.values()].find((f) => f.name === "Just Drift");
      if (!filter) throw new Error("Not saved");
      return filter;
    });
    expect(saved.find_filter?.q).toBe(ALPHA_SCENE);
    // The filter it was edited from is unchanged, and its channel's changes are gone
    expect(integration.server.store.savedFilters.get("2")?.find_filter?.q).toBe("");
    await feedShows(app, OTHER_ALPHA_SCENE);
    const expectedChannels = [
      alphaChannel,
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: saved.id }] },
    ];
    await waitFor(async () => expect((await tvConfig()).channels).toEqual(expectedChannels));
    await waitFor(() => expect(savedTvConfig(integration).channels).toEqual(expectedChannels));
    backToChannels();
    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Just Drift"]));

    await app.unmount();
  });

  it("saves as a new filter straight away, without asking its name, once it's been given a name of its own", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    search(editor, ALPHA_SCENE);
    fireEvent.change(filterNameField("Scene"), { target: { value: "Straight Away" } });
    await clickOnceEnabled("Save as new filter");

    const saved = await waitFor(() => {
      const filter = [...integration.server.store.savedFilters.values()].find((f) => f.name === "Straight Away");
      if (!filter) throw new Error("Not saved");
      return filter;
    });
    expect(screen.queryByText("Save as a new filter")).not.toBeInTheDocument();
    expect(saved.find_filter?.q).toBe(ALPHA_SCENE);
    // The channel shows the new filter
    await waitFor(async () =>
      expect((await tvConfig()).channels).toEqual([
        { ...alphaChannel, sources: [{ type: "stash-saved-filter", savedFilterId: saved.id }] },
      ]),
    );

    await app.unmount();
  });

  it("makes a new channel in a temporary channel, saved once its filter's saved to Stash", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await startNewChannel();
    expect(document.querySelector(".ChannelFilterEditorFooter")).toHaveTextContent("Unsaved changes");
    search(editor, ALPHA_SCENE);
    await feedDoesNotShow(app, OTHER_ALPHA_SCENE);
    await feedShows(app, ALPHA_SCENE);

    await clickOnceEnabled("Save as new filter");
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Drifting" } });
    click(within(dialog).getByRole("button", { name: "Save" }));

    const saved = await waitFor(() => {
      const filter = [...integration.server.store.savedFilters.values()].find((f) => f.name === "Drifting");
      if (!filter) throw new Error("Not saved");
      return filter;
    });
    const expectedChannels = [
      alphaChannel,
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: saved.id }] },
    ];
    await waitFor(async () => expect((await tvConfig()).channels).toEqual(expectedChannels));
    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Drifting"]));
    await feedShows(app, ALPHA_SCENE);

    await app.unmount();
  });

  it("copies a filter saved in Stash into a new channel, picked from a list, keeping the new channel's name", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();
    const editor = await startNewChannel();

    // Blue, until a field's set: copying would replace it
    const copy = screen.getByRole("button", { name: "Copy existing filter" });
    expect(copy).toHaveClass("btn-primary");
    search(editor, "Aurora");
    await waitFor(() => expect(copy).toHaveClass("btn-warning"));

    click(copy);
    const list = await screen.findByRole("list", { name: "Filters to copy" });
    click(within(list).getByRole("button", { name: "Alpha Scenes" }));
    const alphaFilter = integration.server.store.savedFilters.get("2")!;
    await waitFor(async () =>
      expect(await temporaryChannelFilter()).toMatchObject({
        name: "New filter",
        mode: alphaFilter.mode,
        object_filter: alphaFilter.object_filter,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("list", { name: "Filters to copy" })).not.toBeInTheDocument());
    await feedShows(app, OTHER_ALPHA_SCENE);

    await app.unmount();
  });

  it("edits only an \"All scenes\" channel's order, shuffled until it's given one, kept with the channel", async () => {
    const allScenes = { id: "all", sources: [{ type: "all" as const, entityType: "scene" as const }] };
    const app = await bootWithTvConfig(
      (config) => config.set("channels", [alphaChannel, allScenes]),
      OTHER_ALPHA_SCENE,
    );
    await openChannelSettings();

    const editor = await editChannel("All scenes");
    // Its order's all there is to it: no name, fields or finding them, and no filter in Stash to save it as
    expect(listedFields(editor)).toEqual([]);
    expect(within(editor).queryByLabelText("Search term")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Scene filter name:")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Find a field")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save as new filter" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update" })).toBeDisabled();

    // Shuffled, until it's given an order of its own
    const sortBy = within(editor).getByLabelText("Sort by");
    expect(sortBy).toHaveValue("random");
    fireEvent.change(sortBy, { target: { value: "title" } });
    await waitFor(() => expect(revertButton()).toBeEnabled());
    await clickOnceEnabled("Update");

    // Kept with the channel (an "all" channel has no filter in Stash to save it to)
    const sortedByTitle = {
      ...allScenes,
      sources: [
        { ...allScenes.sources[0], filterOverride: { find_filter: { sort: "title", direction: expect.any(String) } } },
      ],
    };
    await waitFor(async () => expect((await tvConfig()).channels).toEqual([alphaChannel, sortedByTitle]));
    await waitFor(() => expect(savedTvConfig(integration).channels).toEqual([alphaChannel, sortedByTitle]));
    await waitFor(() => expect(revertButton()).toBeDisabled());

    // Back to random: kept without the seed it was given, as the feed shuffles it with its own
    fireEvent.change(within(editor).getByLabelText("Sort by"), { target: { value: "random" } });
    await clickOnceEnabled("Update");
    const sortedRandomly = {
      ...allScenes,
      sources: [
        { ...allScenes.sources[0], filterOverride: { find_filter: { sort: "random", direction: expect.any(String) } } },
      ],
    };
    await waitFor(async () => expect((await tvConfig()).channels).toEqual([alphaChannel, sortedRandomly]));

    await app.unmount();
  });

  it("lists every field Stash's own filter dialog does, for scenes and markers, finding them from the header", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await startNewChannel();
    expect(within(editor).getByLabelText("Search term")).toBeInTheDocument();
    expect(listedFields(editor)).toEqual(expect.arrayContaining(stashDialogFields(GQL.FilterMode.Scenes)));

    // Back to the channels, to start a marker filter
    click(document.querySelector<HTMLElement>(".ChannelFilterEditorHeader .back-to-channels")!);
    const markerEditor = await startNewChannel("Markers");
    await waitFor(() =>
      expect(
        within(document.querySelector<HTMLElement>(".ChannelFilterEditorHeader")!).getByLabelText(
          "Marker filter name:",
        ),
      ).toBeInTheDocument(),
    );
    expect(listedFields(markerEditor)).toEqual(expect.arrayContaining(stashDialogFields(GQL.FilterMode.SceneMarkers)));

    // Finding a field is in the header, which stays put as the fields scroll, cleared with a button once it's typed in
    const header = within(document.querySelector<HTMLElement>(".ChannelFilterEditorHeader")!);
    expect(header.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
    fireEvent.change(header.getByLabelText("Find a field"), { target: { value: "duration" } });
    await waitFor(() => expect(listedFields(markerEditor)).toEqual(["duration"]));
    click(header.getByRole("button", { name: "Clear" }));
    expect(header.getByLabelText("Find a field")).toHaveValue("");
    await waitFor(() => expect(listedFields(markerEditor).length).toBeGreaterThan(5));

    await app.unmount();
  });

  it("lists what it's sorted by first, then each group's fields alphabetically, the search term in the first", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const groups = editor.querySelector<HTMLElement>(".filter-editor-groups")!;
    const first = groups.firstElementChild!;
    expect(first).toHaveAttribute("data-field", "sort");
    expect(within(groups).queryByRole("heading", { name: "Display" })).not.toBeInTheDocument();
    for (const group of groups.querySelectorAll<HTMLElement>(".field-group")) {
      const labels = [...group.querySelectorAll(".filter-field > .field-label")].map((label) => label.textContent!);
      expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    }
    const sceneGroup = within(groups).getByRole("heading", { name: "Scene" }).closest<HTMLElement>(".field-group")!;
    expect(within(sceneGroup).getByLabelText("Search term")).toBeInTheDocument();

    // "Only show set" shows only the fields in the filter
    click(within(document.querySelector<HTMLElement>(".ChannelFilterEditorHeader")!).getByLabelText("Only show set"));
    await waitFor(() => expect(listedFields(editor)).toEqual(["tags"]));

    await app.unmount();
  });

  it("edits each custom field on a line of its own, which stays editable once it's added", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const customFields = editor.querySelector<HTMLElement>('.filter-field[data-criterion="custom_fields"]')!;
    const lines = () => [...customFields.querySelectorAll<HTMLElement>(".custom-field-row")];
    expect(lines()).toHaveLength(1);
    const add = within(lines()[0]).getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();

    fireEvent.change(within(lines()[0]).getByLabelText("Field"), { target: { value: "mood" } });
    fireEvent.change(within(lines()[0]).getByLabelText("Value"), { target: { value: "calm" } });
    click(within(lines()[0]).getByRole("button", { name: "Add" }));

    // Still a line to edit, now removed rather than added with its button, and a new line below to add another
    expect(lines()).toHaveLength(2);
    expect(within(lines()[0]).getByLabelText("Field")).toHaveValue("mood");
    expect(within(lines()[0]).getByRole("button", { name: "Remove" })).toBeInTheDocument();
    expect(within(lines()[1]).getByLabelText("Field")).toHaveValue("");
    expect(within(lines()[1]).getByRole("button", { name: "Add" })).toBeDisabled();
    await waitFor(() => expect(revertButton()).toBeEnabled());

    fireEvent.change(within(lines()[0]).getByLabelText("Value"), { target: { value: "bright" } });
    expect(within(lines()[0]).getByLabelText("Value")).toHaveValue("bright");

    click(within(lines()[0]).getByRole("button", { name: "Remove" }));
    expect(lines()).toHaveLength(1);
    await waitFor(() => expect(revertButton()).toBeDisabled());

    await app.unmount();
  });

  it("reverts a single field from its changed dot, leaving the other changes", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const tags = () => editor.querySelector<HTMLElement>('.filter-field[data-criterion="tags"]')!;
    // Set, its clear button's there (it's only there once a field's set)
    expect(within(tags()).getByText("Alpha")).toBeInTheDocument();
    click(within(tags()).getByTitle("Clear"));
    search(editor, ALPHA_SCENE);
    await waitFor(() => expect(revertButton()).toBeEnabled());
    expect(within(tags()).queryByText("Alpha")).not.toBeInTheDocument();
    expect(within(tags()).queryByTitle("Clear")).not.toBeInTheDocument();

    click(within(tags()).getByRole("button", { name: "Revert Tags" }));
    await waitFor(() => expect(within(tags()).getByText("Alpha")).toBeInTheDocument());
    expect(within(tags()).queryByRole("button", { name: "Revert Tags" })).not.toBeInTheDocument();
    // The search is still changed
    expect(within(editor).getByLabelText("Search term")).toHaveValue(ALPHA_SCENE);
    expect(revertButton()).toBeEnabled();

    click(within(editor).getByRole("button", { name: "Revert Search term" }));
    await waitFor(() => expect(revertButton()).toBeDisabled());
    expect(within(editor).getByLabelText("Search term")).toHaveValue("");

    await app.unmount();
  });

  it("opens a field picking entities in a popover, from its edit button or what's picked, but shows galleries', groups' and scenes' editors on their line", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const field = (type: string) => editor.querySelector<HTMLElement>(`.filter-field[data-criterion="${type}"]`)!;
    // Unset, nothing's said ("any") beside its name
    expect(field("studios").querySelector(".entity-summary")).toHaveTextContent(/^$/);

    const popover = () => document.querySelector<HTMLElement>(".FilterFieldPopover");
    expect(field("tags").querySelector(".entity-chips")).toHaveTextContent("Alpha");
    // What's picked opens it, as the edit button does: it's all one button
    click(within(field("tags")).getByText("Alpha"));
    await waitFor(() => expect(popover()).toBeInTheDocument());
    // Stash's editor: a search for tags, and those picked
    expect(within(popover()!).getByPlaceholderText("Search…")).toBeInTheDocument();
    expect(within(popover()!).getByText("Alpha")).toBeInTheDocument();
    // Still listed beside the name
    expect(field("tags").querySelector(".entity-chips")).toHaveTextContent("Alpha");
    expect(within(field("tags")).getByRole("button", { name: "Edit Tags" })).toBeInTheDocument();

    // Stash's picker for these, on the field's line, with no button opening it
    for (const type of ["galleries", "groups"]) {
      expect(field(type).querySelector(".field-value input")).toBeInTheDocument();
      expect(within(field(type)).queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    }

    await app.unmount();
  });

  it("passes on what's typed once typing pauses, but a choice at once", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();
    const editor = await editChannel("Alpha Scenes");

    search(editor, "Aurora");
    expect(revertButton()).toBeDisabled();
    await waitFor(() => expect(revertButton()).toBeEnabled());
    click(revertButton());
    await waitFor(() => expect(revertButton()).toBeDisabled());

    const organised = editor.querySelector<HTMLElement>('.filter-field[data-criterion="organized"]')!;
    click(within(organised).getByLabelText("Yes"));
    expect(revertButton()).toBeEnabled();

    await app.unmount();
  });

  it("sets a yes or no with its buttons, cleared with the button beside them, Duplicated's options each on their own", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const organised = editor.querySelector<HTMLElement>('.filter-field[data-criterion="organized"]')!;
    const choice = within(organised).getByRole("radiogroup", { name: "Organised" });
    // Neither chosen while it's unset, with nothing to clear
    expect(within(choice).getByLabelText("Yes")).not.toBeChecked();
    expect(within(choice).getByLabelText("No")).not.toBeChecked();
    expect(within(organised).queryByTitle("Clear")).not.toBeInTheDocument();

    click(within(choice).getByLabelText("Yes"));
    await waitFor(() => expect(within(choice).getByLabelText("Yes")).toBeChecked());
    click(within(organised).getByTitle("Clear"));
    await waitFor(() => expect(within(choice).getByLabelText("Yes")).not.toBeChecked());
    expect(within(organised).queryByTitle("Clear")).not.toBeInTheDocument();
    click(within(choice).getByLabelText("No"));

    const duplicated = editor.querySelector<HTMLElement>('.filter-field[data-criterion="duplicated"]')!;
    click(within(within(duplicated).getByRole("radiogroup", { name: "PHash" })).getByLabelText("Yes"));
    click(within(within(duplicated).getByRole("radiogroup", { name: "Title" })).getByLabelText("No"));
    click(await within(duplicated).findByRole("button", { name: "Clear PHash" }));

    await clickOnceEnabled("Update “Alpha Scenes” filter");
    await waitFor(() =>
      expect(integration.server.store.savedFilters.get("2")?.object_filter).toEqual(
        expect.objectContaining({
          organized: expect.objectContaining({ value: "false" }),
          duplicated: expect.objectContaining({ value: { title: false } }),
        }),
      ),
    );

    await app.unmount();
  });

  it("names the galleries' modifiers for what they find", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const galleries = editor.querySelector<HTMLElement>('.filter-field[data-criterion="galleries"]')!;
    const modifiers = [...galleries.querySelectorAll("option")].map((option) => option.textContent);
    expect(modifiers).toEqual(expect.arrayContaining(["includes any", "is not null and excludes any"]));
    expect(modifiers).not.toContain("includes");

    await app.unmount();
  });

  it("picks a tag field's modifier from its dropdown, and whether sub-tags match from one below its tags", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), OTHER_ALPHA_SCENE);
    await openChannelSettings();

    const editor = await editChannel("Alpha Scenes");
    const tags = () => editor.querySelector<HTMLElement>('.filter-field[data-criterion="tags"]')!;
    const modifier = () => tags().querySelector<HTMLSelectElement>(".field-modifier select")!;
    expect([...modifier().options].map((option) => option.textContent)).toEqual([
      "includes all of",
      "includes any of",
      "includes exactly",
      "is null",
      "is not null",
    ]);
    expect(modifier()).toHaveDisplayValue("includes any of");

    click(within(tags()).getByRole("button", { name: "Edit Tags" }));
    const popover = await waitFor(() => document.querySelector<HTMLElement>(".FilterFieldPopover")!);
    // The tags found, with none of Stash's "(Any)", "(Only)"… among them
    await within(popover).findByText("Beta");
    expect(within(popover).queryByText(/^\(/)).not.toBeInTheDocument();
    expect(within(popover).getByRole("button", { name: "Exclude Beta" })).toBeInTheDocument();
    // Saved matching every sub-tag: the switch on, which sub-tags below it
    const subTags = within(popover).getByLabelText("Also match sub-tags");
    expect(subTags).toBeChecked();
    expect(within(popover).getByLabelText("Which sub-tags")).toHaveDisplayValue("Any descending sub-tags");

    // Exactly those tags: none can be excluded
    fireEvent.change(modifier(), { target: { value: GQL.CriterionModifier.Equals } });
    await waitFor(() =>
      expect(within(popover).queryByRole("button", { name: "Exclude Beta" })).not.toBeInTheDocument(),
    );

    // Off, nothing more to choose; on again, as it was
    click(subTags);
    await waitFor(() => expect(within(popover).queryByLabelText("Which sub-tags")).not.toBeInTheDocument());
    click(within(popover).getByLabelText("Also match sub-tags"));
    const which = await within(popover).findByLabelText("Which sub-tags");
    expect(which).toHaveDisplayValue("Any descending sub-tags");
    expect([...(which as HTMLSelectElement).options].map((option) => option.textContent)).toEqual([
      "Direct sub-tags only",
      "Any descending sub-tags",
      "Descending sub-tags up to...",
    ]);

    // Only a tag's own sub-tags, then so many steps down, how many in a box of its own
    fireEvent.change(which, { target: { value: "direct" } });
    expect(within(popover).queryByLabelText("Steps down to match sub-tags")).not.toBeInTheDocument();
    fireEvent.change(within(popover).getByLabelText("Which sub-tags"), { target: { value: "some" } });
    const steps = await within(popover).findByLabelText("Steps down to match sub-tags");
    expect(steps).toHaveValue(2);
    // 1 can be typed too, without it turning into "Direct sub-tags only"
    fireEvent.input(steps, { target: { value: "1" } });
    await waitFor(() =>
      expect(within(popover).getByLabelText("Which sub-tags")).toHaveDisplayValue("Descending sub-tags up to..."),
    );
    expect(within(popover).getByLabelText("Steps down to match sub-tags")).toHaveValue(1);
    fireEvent.input(within(popover).getByLabelText("Steps down to match sub-tags"), { target: { value: "3" } });
    click(within(popover).getByText("Beta"));
    await clickOnceEnabled("Update “Alpha Scenes” filter");
    await waitFor(() =>
      expect(integration.server.store.savedFilters.get("2")?.object_filter).toEqual(
        expect.objectContaining({
          tags: expect.objectContaining({
            modifier: GQL.CriterionModifier.Equals,
            value: expect.objectContaining({
              items: expect.arrayContaining([expect.objectContaining({ id: "tag-beta" })]),
              depth: 3,
            }),
          }),
        }),
      ),
    );

    // Whether it has any tags at all: nothing more to pick, so no tags beside the name nor a button editing them
    fireEvent.change(modifier(), { target: { value: GQL.CriterionModifier.IsNull } });
    await waitFor(() => expect(within(tags()).queryByRole("button", { name: "Edit Tags" })).not.toBeInTheDocument());
    expect(tags().querySelector(".entity-chips")).not.toBeInTheDocument();
    await clickOnceEnabled("Update “Alpha Scenes” filter");
    await waitFor(() =>
      expect(integration.server.store.savedFilters.get("2")?.object_filter).toEqual(
        expect.objectContaining({
          tags: expect.objectContaining({ modifier: GQL.CriterionModifier.IsNull }),
        }),
      ),
    );

    await app.unmount();
  });
});

/** @see docs/channels.md § "Previewing a channel being edited" */
describe("Previewing a channel being edited", () => {
  // A scene that "Alpha Scenes" leaves out
  const NON_ALPHA_SCENE = "Blueprint Boulevard";
  // Shuffled, as an "all" channel is without an order of its own: going back to where it was is then going back to the
  // same shuffle (its seed kept), not just the same position
  const allScenesChannel: ChannelConfig = { id: "all-scenes", sources: [{ type: "all", entityType: "scene" }] };

  function feedbackText() {
    return document.querySelector(".FeedbackOverlay:not(.fade-out)")?.textContent ?? "";
  }

  it("shows the channel while it's edited, without it becoming the active channel, then goes back to where the feed was", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [allScenesChannel, alphaChannel]);
      config.set("lastViewedChannelId", "all-scenes");
    }, NON_ALPHA_SCENE);
    await goToSlide(app, 2);
    const sceneBefore = sceneIdOf(currentSlide(app));
    await openChannelSettings();

    await editChannel("Alpha Scenes");
    await feedShows(app, ALPHA_SCENE);
    await feedDoesNotShow(app, NON_ALPHA_SCENE);
    await waitFor(() => expect(feedbackText()).toBe("Previewing “Alpha Scenes”"));
    // Still the channel chosen, and the one to start on
    expect(savedTvConfig(integration).lastViewedChannelId).toBe("all-scenes");

    // Its name as edited
    fireEvent.change(filterNameField("Scene"), { target: { value: "Renamed" } });
    await waitFor(() => expect(feedbackText()).toBe("Previewing “Renamed”"));

    // Back to the channels: the active channel again, where it was
    backToChannels();
    await feedShows(app, NON_ALPHA_SCENE);
    await waitFor(() => expect(currentSlide(app).dataset.index).toBe("2"));
    expect(sceneIdOf(currentSlide(app))).toBe(sceneBefore);
    await waitFor(() => expect(feedbackText()).toBe(""));
    expect(within(channelItem("All scenes")).getByRole("button", { current: true })).toBeInTheDocument();
    expect(savedTvConfig(integration).lastViewedChannelId).toBe("all-scenes");

    await app.unmount();
  });

  it("previews only while the settings are open", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [allScenesChannel, alphaChannel]);
      config.set("lastViewedChannelId", "all-scenes");
    }, NON_ALPHA_SCENE);
    await openChannelSettings();
    await editChannel("Alpha Scenes");
    await feedDoesNotShow(app, NON_ALPHA_SCENE);

    click(screen.getByRole("button", { name: "Close settings" }));
    await feedShows(app, NON_ALPHA_SCENE);
    await waitFor(() => expect(feedbackText()).toBe(""));

    await app.unmount();
  });
});
