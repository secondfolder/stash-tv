/**
 * The search palette, opened by the search action button or `/`: typing suggests searching for the text, and the
 * channels, filters that aren't channels yet, performers, tags, studios and scenes it matches, the best matches first. Picking one shows it in a
 * temporary channel, the one already showing it or a new one (in random order for a performer, tag or studio), except a
 * channel, which the feed switches to.
 *
 * @see docs/search.md
 * @see docs/channels.md § "Searching"
 */

import { describe, expect, it } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { bootWithTvConfig, click, feedDoesNotShow, feedShows, temporaryChannels, tvConfig } from "./helpers/feed";
import { showTemporaryEntityFilter, temporaryChannelFilter } from "./helpers/entity-popovers";
import {
  openSearch,
  rows,
  searchField,
  suggestion,
  suggestionsOf,
  tagMarkersSuggestion,
  typeSearch,
} from "./helpers/search";
import type { ChannelConfig } from "../../src/components/channels/channel-config";
import { allScenesChannel } from "../helpers/all-media";
import { SEARCH_DEBOUNCE_MS } from "../../src/components/SearchPalette/useSearchResults";

const integration = setupIntegrationTest();

// The feed starts on the newest scene, "Grotto Glow" (fixture scene-7)
const FIRST_SCENE = "Grotto Glow";

describe("Search", () => {
  it("is in the default stack, and opens the search palette", async () => {
    const app = await bootApp(FIRST_SCENE);

    await openSearch(app);

    expect(searchField()).toHaveFocus();

    await app.unmount();
  });

  it("opens with its keyboard shortcut", async () => {
    const app = await bootApp(FIRST_SCENE);

    await userEvent.keyboard("/");

    // The key isn't typed into the field once it has focus
    await waitFor(() => expect(searchField()).toHaveValue(""));

    await app.unmount();
  });

  it("searches scenes for what's typed on Enter, in a temporary channel", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    await typeSearch("Cascade");
    await userEvent.keyboard("{Enter}");

    await feedShows(app, "Cascade Calm");
    await feedDoesNotShow(app, FIRST_SCENE);
    expect(await temporaryChannelFilter()).toMatchObject({ name: "“Cascade”", find_filter: { q: "Cascade" } });
    expect(screen.queryByRole("combobox", { name: "Search" })).not.toBeInTheDocument();

    await app.unmount();
  });

  it("searches markers for what's typed with the suggestion under it", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    await typeSearch("Peak");
    await userEvent.keyboard("{ArrowDown}{Enter}");

    await feedShows(app, "Peak");
    await feedDoesNotShow(app, "Intro");

    await app.unmount();
  });

  it("suggests performers, showing their scenes when picked", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    const listbox = await typeSearch("carol");
    expect(suggestionsOf(listbox, "Performer")).toEqual([expect.stringContaining("Carol Chase")]);
    expect(suggestion(listbox, "Performer", "Carol Chase")).toHaveTextContent("2 scenes");
    click(suggestion(listbox, "Performer", "Carol Chase"));

    // Carol Chase is in "Cascade Calm" and "Foothill Flight" only
    await feedShows(app, "Cascade Calm");
    await feedDoesNotShow(app, FIRST_SCENE);
    expect((await temporaryChannelFilter())?.name).toBe("Carol Chase");

    await app.unmount();
  });

  // A test each, as each is two searches: together they were slow enough to time out on a busy machine
  it.each([
    {
      kind: "performer",
      text: "carol",
      find: (listbox: HTMLElement) => suggestion(listbox, "Performer", "Carol Chase"),
      name: "Carol Chase",
    },
    { kind: "tag", text: "gamma", find: (listbox: HTMLElement) => suggestion(listbox, "Tag", "Gamma"), name: "Gamma" },
    {
      kind: "tag's markers",
      text: "gamma",
      find: (listbox: HTMLElement) => tagMarkersSuggestion(listbox, "Gamma"),
      name: "Gamma",
    },
    {
      kind: "studio",
      text: "prism",
      find: (listbox: HTMLElement) => suggestion(listbox, "Studio", "Prism Pictures"),
      name: "Prism Pictures",
    },
  ])("shows a $kind picked in random order, but not a search for text after it", async ({ text, find, name }) => {
    const app = await bootApp(FIRST_SCENE);

    await openSearch(app);
    click(find(await typeSearch(text)));
    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe(name));
    // In random order, so it's a mix of their scenes rather than the same ones first every time
    expect((await temporaryChannelFilter())?.find_filter?.sort).toBe("random");

    // With its shortcut, as the feed may still be reloading, with no slide's search button to click
    await userEvent.keyboard("/");
    await waitFor(searchField);
    await typeSearch("details");
    await userEvent.keyboard("{Enter}");
    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("“details”"));
    expect((await temporaryChannelFilter())?.find_filter?.sort).toBeUndefined();

    await app.unmount();
  });

  it("shuffles a performer's scenes afresh when they're picked again while showing", async () => {
    const seedsSent = () =>
      integration.server
        .getRequests()
        .filter((request) => request.operationName === "FindFullScenesForTv")
        .map((request) => (request.variables.filter as { sort?: string } | undefined)?.sort)
        .filter((sort) => sort?.startsWith("random_"));
    const app = await bootApp(FIRST_SCENE);

    await openSearch(app);
    click(suggestion(await typeSearch("carol"), "Performer", "Carol Chase"));
    await waitFor(() => expect(seedsSent()).toHaveLength(1));

    // From the shortcut, as the feed may still be reloading, with no slide's search button to click
    await userEvent.keyboard("/");
    await waitFor(searchField);
    click(suggestion(await typeSearch("carol"), "Performer", "Carol Chase"));

    await waitFor(() => expect(new Set(seedsSent()).size).toBe(2));

    await app.unmount();
  });

  it("suggests a tag's scenes, and its markers when it has any", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    let listbox = await typeSearch("delta");
    expect(suggestionsOf(listbox, "Tag")).toEqual([expect.stringContaining("Delta")]);
    // No marker has "Delta"
    expect(within(listbox).queryByRole("option", { name: /^Markers tagged/ })).not.toBeInTheDocument();

    await userEvent.clear(searchField());
    listbox = await typeSearch("gamma");
    // Right under the tag
    const names = rows(listbox);
    expect(names[names.indexOf(suggestion(listbox, "Tag", "Gamma").textContent ?? "") + 1]).toMatch(
      /^Markers tagged Gamma/,
    );
    click(tagMarkersSuggestion(listbox, "Gamma"));

    // The markers with "Gamma": "Finale" (one of its tags) and "Highlight" (its primary tag)
    await feedShows(app, "Highlight");
    await feedDoesNotShow(app, "Intro");

    await app.unmount();
  });

  it("suggests studios, showing their scenes when picked", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    const listbox = await typeSearch("prism");
    click(suggestion(listbox, "Studio", "Prism Pictures"));

    await feedShows(app, "Aurora Ascending");
    await feedDoesNotShow(app, FIRST_SCENE);

    await app.unmount();
  });

  it("suggests the user's channels, switching to one picked rather than making a temporary channel", async () => {
    const channels: ChannelConfig[] = [
      allScenesChannel,
      { id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] },
    ];
    const app = await bootWithTvConfig((config) => {
      config.set("channels", channels);
      config.set("lastViewedChannelId", "all-scenes");
    }, FIRST_SCENE);
    await openSearch(app);

    const listbox = await typeSearch("alpha");
    click(suggestion(listbox, "Channel", "Scenes: Alpha Scenes"));

    // "Alpha Scenes" doesn't have "Blueprint Boulevard"
    await feedDoesNotShow(app, "Blueprint Boulevard");
    expect(await temporaryChannelFilter()).toBeUndefined();
    expect((await tvConfig()).lastViewedChannelId).toBe("alpha");

    await app.unmount();
  });

  it("suggests filters that aren't channels, one picked becoming a temporary channel", async () => {
    const alphaChannel: ChannelConfig = { id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] };
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, "Drift Duration");
    await openSearch(app);

    const listbox = await typeSearch("scenes");
    await waitFor(() =>
      expect(suggestionsOf(listbox, "Saved filter")).toEqual([expect.stringContaining("Scenes: All Scenes")]),
    );
    expect(suggestionsOf(listbox, "Channel")).toEqual([expect.stringContaining("Scenes: Alpha Scenes")]);

    click(suggestion(listbox, "Saved filter", "Scenes: All Scenes"));

    // Fixture filter "1", every scene
    await feedShows(app, FIRST_SCENE);
    expect((await tvConfig()).channels).toEqual([alphaChannel]);
    expect(await temporaryChannels()).toEqual([
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: "1" }] },
    ]);
    expect((await tvConfig()).lastViewedChannelId).toBe("alpha");

    // Suggested as the temporary channel it is now, as the channel settings list it, not as another filter as well
    await openSearch(app);
    const nextListbox = await typeSearch("scenes");
    await waitFor(() =>
      expect(suggestionsOf(nextListbox, "Temporary channel")).toEqual([expect.stringContaining("Scenes: All Scenes")]),
    );
    expect(suggestion(nextListbox, "Temporary channel", "Scenes: All Scenes")).toHaveTextContent("Showing");
    expect(suggestionsOf(nextListbox, "Channel")).toEqual([expect.stringContaining("Scenes: Alpha Scenes")]);
    expect(suggestionsOf(nextListbox, "Saved filter")).toEqual([]);

    await app.unmount();
  });

  it("shows a search in a temporary channel of its own, rather than adding to the one shown", async () => {
    const app = await bootApp(FIRST_SCENE);
    await showTemporaryEntityFilter("performer", { id: "performer-carol", name: "Carol Chase" });
    await feedShows(app, "Cascade Calm");
    await openSearch(app);

    await typeSearch("Foothill");
    await userEvent.keyboard("{Enter}");

    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("“Foothill”"));
    expect((await temporaryChannelFilter())?.object_filter).toEqual({});
    // The performer's still there, to go back to
    expect(
      (await temporaryChannels()).map(
        (channel) => channel.sources[0]?.type === "temporary-filter" && channel.sources[0].filter.name,
      ),
    ).toEqual(["Carol Chase", "“Foothill”"]);

    await app.unmount();
  });

  it("suggests scenes, showing just the one picked", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    const listbox = await typeSearch("foothill");
    click(suggestion(listbox, "Scene", "Foothill Flight"));

    await feedShows(app, "Foothill Flight");
    await feedDoesNotShow(app, FIRST_SCENE);
    expect((await temporaryChannels()).map((channel) => channel.sources[0])).toEqual([
      expect.objectContaining({ type: "item-list", entityType: "scene", name: "Foothill Flight" }),
    ]);

    await app.unmount();
  });

  it("lists at most five scenes, those matching by more than their name last, saying so", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    // Every scene's details are "Details for …"
    const all = suggestionsOf(await typeSearch("details"), "Scene");
    expect(all).toHaveLength(5);
    expect(all.every((text) => text.includes("Matches its details"))).toBe(true);

    await userEvent.clear(searchField());
    const named = suggestionsOf(await typeSearch("cascade"), "Scene");
    expect(named).toEqual([expect.stringContaining("Cascade Calm")]);
    expect(named[0]).not.toContain("Matches its details");

    await app.unmount();
  });

  it("ranks every kind together, the best match first", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    // Only the tag's name is "Alpha". The saved filters and channels have it among other words
    const [, , first] = rows(await typeSearch("alpha"));
    expect(first).toMatch(/^AlphaTag/);

    await app.unmount();
  });

  it("says how many scenes and markers match the text", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    // The scene called "Cascade Calm", and its two markers
    const listbox = await typeSearch("cascade");

    await waitFor(() =>
      expect(rows(listbox).slice(0, 2)).toEqual([
        "Scenes matching “cascade”1 scene",
        "Markers matching “cascade”2 markers",
      ]),
    );

    await app.unmount();
  });

  it("doesn't let a search with no matches be picked, Enter picking the next one that can be", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    // Stash's scene search doesn't look at performers' names
    const listbox = await typeSearch("carol");
    await waitFor(() => expect(rows(listbox)[0]).toBe("No scenes or markers match “carol”"));
    expect(within(listbox).getAllByRole("option")[0]).toHaveAttribute("aria-disabled", "true");

    await userEvent.keyboard("{Enter}");
    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("Carol Chase"));

    await app.unmount();
  });

  it("keeps a search with no matches greyed out as more is typed, until it's known whether that has any", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);
    // Matches a performer, but no scenes or markers
    const listbox = await typeSearch("carol");
    await waitFor(() => expect(rows(listbox)[0]).toBe("No scenes or markers match “carol”"));
    const releases = ["SearchScenesForTv", "SearchMarkerCountForTv"].map((name) =>
      integration.server.holdOperation(name),
    );

    act(() => (searchField() as HTMLInputElement).select());
    await userEvent.keyboard("cascade");
    expect(rows(listbox)[0]).toBe("No scenes or markers match “cascade”");
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 100));
    const [first] = within(listbox).getAllByRole("option");
    expect(first).toHaveTextContent("No scenes or markers match “cascade”");
    expect(first).toHaveAttribute("aria-disabled", "true");

    releases.forEach((release) => release());
    await waitFor(() => expect(rows(listbox)[0]).toBe("Scenes matching “cascade”1 scene"));
    expect(within(listbox).getAllByRole("option")[0]).not.toHaveAttribute("aria-disabled");

    await app.unmount();
  });

  it("shows what's arrived while a slower search is still going, which the keyboard can pick but a click can't", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);
    const release = integration.server.holdOperation("SearchScenesForTv");

    act(() => searchField().focus());
    await userEvent.keyboard("carol");
    const listbox = screen.getByRole("listbox", { name: "Search" });
    await waitFor(() => expect(suggestionsOf(listbox, "Performer")).toHaveLength(1));
    expect(listbox).toHaveAttribute("aria-busy", "true");

    click(suggestion(listbox, "Performer", "Carol Chase"));
    expect(searchField()).toBeInTheDocument();
    expect(await temporaryChannels()).toEqual([]);

    // Up from the first row goes to the last: the only suggestion
    await userEvent.keyboard("{ArrowUp}{Enter}");
    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("Carol Chase"));

    release();
    await app.unmount();
  });

  it("leaves the list as it was, covered, when more is typed until something's found for it", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);
    const listbox = await typeSearch("ca");
    // Bar the searches for the text itself, which are for what's typed at once
    const suggestions = () =>
      rows(listbox).filter((row) => !/^(Scenes matching|Markers matching|No .* match) /.test(row));
    const before = suggestions();
    expect(before.length).toBeGreaterThan(1);
    const operations = ["SearchPerformersForTv", "SearchTagsForTv", "SearchStudiosForTv", "SearchScenesForTv"];
    const releases = operations.map((operation) => integration.server.holdOperation(operation));

    // Ranked for this, what's listed would be the other way round: Cascade Calm ahead of Carol Chase
    await userEvent.keyboard("scade");
    expect(listbox).toHaveAttribute("aria-busy", "true");
    expect(suggestions()).toEqual(before);
    // Still so once typing's paused and it's being searched for
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 100));
    expect(listbox).toHaveAttribute("aria-busy", "true");
    expect(suggestions()).toEqual(before);

    releases.forEach((release) => release());
    await waitFor(() => expect(listbox).toHaveAttribute("aria-busy", "false"));
    expect(suggestions()).not.toEqual(before);
    expect(suggestions()[0]).toContain("Cascade Calm");

    await app.unmount();
  });

  it("doesn't show what an earlier search found once it's been cleared", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);
    await typeSearch("carol");
    await userEvent.clear(searchField());
    const release = integration.server.holdOperation("SearchPerformersForTv");

    await userEvent.keyboard("zzqx");
    const listbox = screen.getByRole("listbox", { name: "Search" });
    expect(suggestionsOf(listbox, "Performer")).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 100));
    expect(suggestionsOf(listbox, "Performer")).toEqual([]);

    release();
    await app.unmount();
  });

  it("says when nothing matches", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    act(() => searchField().focus());
    await userEvent.keyboard("zzqx");

    // In place of any rows
    expect(
      await screen.findByText("No channels, filters, performers, tags, studios, scenes or markers match."),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("option")).toEqual([]);

    // Nor do any come back while more is searched for
    await userEvent.keyboard("x");
    expect(screen.getByText("Searching…")).toBeInTheDocument();
    expect(screen.queryAllByRole("option")).toEqual([]);

    await app.unmount();
  });

  it("closes with Escape, empty the next time it's opened", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);
    await typeSearch("Cascade");

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Search" })).not.toBeInTheDocument());
    await openSearch(app);

    expect(searchField()).toHaveValue("");

    await app.unmount();
  });
});
