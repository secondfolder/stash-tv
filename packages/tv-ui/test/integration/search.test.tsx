/**
 * The search palette, opened by the search action button or `/`: typing suggests searching for the text, and the
 * channels, filters that aren't channels yet, performers, tags and studios it matches. Picking one shows it in a
 * temporary channel, the one already showing it or a new one (in random order for a performer, tag or studio), except a
 * channel, which the feed switches to.
 *
 * @see docs/search.md
 * @see docs/channels.md § "Searching"
 */

import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { bootWithTvConfig, click, feedDoesNotShow, feedShows, temporaryChannels, tvConfig } from "./helpers/feed";
import { showTemporaryEntityFilter, temporaryChannelFilter } from "./helpers/entity-popovers";
import { openSearch, searchField, suggestion, suggestionsIn, typeSearch } from "./helpers/search";
import type { ChannelConfig } from "../../src/components/channels/channel-config";
import { allScenesChannel } from "../helpers/all-media";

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
    expect(suggestionsIn(listbox, "Performers")).toEqual([expect.stringContaining("Carol Chase")]);
    expect(suggestion(listbox, "Performers", "Carol Chase")).toHaveTextContent("2 scenes");
    click(suggestion(listbox, "Performers", "Carol Chase"));

    // Carol Chase is in "Cascade Calm" and "Foothill Flight" only
    await feedShows(app, "Cascade Calm");
    await feedDoesNotShow(app, FIRST_SCENE);
    expect((await temporaryChannelFilter())?.name).toBe("Carol Chase");

    await app.unmount();
  });

  it("shows a performer, tag or studio picked in random order, but not a search for text", async () => {
    const app = await bootApp(FIRST_SCENE);

    // With its shortcut, as the feed may be reloading for the last pick, with no slide's search button to click
    const openSearchWithShortcut = async () => {
      await userEvent.keyboard("/");
      await waitFor(searchField);
    };

    for (const [text, heading, name] of [
      ["carol", "Performers", "Carol Chase"],
      ["gamma", "Tags", "Gamma"],
      ["gamma", "Markers by tag", "Gamma"],
      ["prism", "Studios", "Prism Pictures"],
    ]) {
      await openSearchWithShortcut();
      click(suggestion(await typeSearch(text), heading, name));
      await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe(name));
      // In random order, so it's a mix of their scenes rather than the same ones first every time
      expect((await temporaryChannelFilter())?.find_filter?.sort).toBe("random");

      // A search for the text in between, so the wait above sees the next pick's filter
      await openSearchWithShortcut();
      await typeSearch(text);
      await userEvent.keyboard("{Enter}");
      await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe(`“${text}”`));
      expect((await temporaryChannelFilter())?.find_filter?.sort).toBeUndefined();
    }

    await app.unmount();
  });

  it("shuffles a performer's scenes afresh when they're picked again while showing", async () => {
    const seedsSent = () => integration.server.getRequests()
      .filter((request) => request.operationName === "FindFullScenesForTv")
      .map((request) => (request.variables.filter as { sort?: string } | undefined)?.sort)
      .filter((sort) => sort?.startsWith("random_"));
    const app = await bootApp(FIRST_SCENE);

    await openSearch(app);
    click(suggestion(await typeSearch("carol"), "Performers", "Carol Chase"));
    await waitFor(() => expect(seedsSent()).toHaveLength(1));

    // From the shortcut, as the feed may still be reloading, with no slide's search button to click
    await userEvent.keyboard("/");
    await waitFor(searchField);
    click(suggestion(await typeSearch("carol"), "Performers", "Carol Chase"));

    await waitFor(() => expect(new Set(seedsSent()).size).toBe(2));

    await app.unmount();
  });

  it("suggests a tag's scenes, and its markers when it has any", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    let listbox = await typeSearch("delta");
    expect(suggestionsIn(listbox, "Tags")).toEqual([expect.stringContaining("Delta")]);
    // No marker has "Delta"
    expect(within(listbox).queryByRole("group", { name: "Markers by tag" })).not.toBeInTheDocument();

    await userEvent.clear(searchField());
    listbox = await typeSearch("gamma");
    click(suggestion(listbox, "Markers by tag", "Gamma"));

    // The markers with "Gamma": "Finale" (one of its tags) and "Highlight" (its primary tag)
    await feedShows(app, "Highlight");
    await feedDoesNotShow(app, "Intro");

    await app.unmount();
  });

  it("suggests studios, showing their scenes when picked", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    const listbox = await typeSearch("prism");
    click(suggestion(listbox, "Studios", "Prism Pictures"));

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
    click(suggestion(listbox, "Channels", "Scenes: Alpha Scenes"));

    // "Alpha Scenes" doesn't have "Blueprint Boulevard"
    await feedDoesNotShow(app, "Blueprint Boulevard");
    expect(await temporaryChannelFilter()).toBeUndefined();
    expect((await tvConfig()).lastViewedChannelId).toBe("alpha");

    await app.unmount();
  });

  it("suggests filters that aren't channels below the channels, one picked becoming a temporary channel", async () => {
    const alphaChannel: ChannelConfig = { id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] };
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, "Drift Duration");
    await openSearch(app);

    const listbox = await typeSearch("scenes");
    await waitFor(() => expect(suggestionsIn(listbox, "Other filters")).toEqual([expect.stringContaining("Scenes: All Scenes")]));
    expect(suggestionsIn(listbox, "Channels")).toEqual([expect.stringContaining("Scenes: Alpha Scenes")]);
    // Below the channels
    const groups = within(listbox).getAllByRole("group");
    const channelsIndex = groups.indexOf(within(listbox).getByRole("group", { name: "Channels" }));
    expect(groups.indexOf(within(listbox).getByRole("group", { name: "Other filters" }))).toBeGreaterThan(channelsIndex);

    click(suggestion(listbox, "Other filters", "Scenes: All Scenes"));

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
    await waitFor(() => expect(suggestionsIn(nextListbox, "Channels")).toEqual([
      expect.stringContaining("Scenes: Alpha Scenes"),
      expect.stringContaining("Scenes: All Scenes"),
    ]));
    expect(suggestion(nextListbox, "Channels", "Scenes: All Scenes")).toHaveTextContent("Temporary");
    expect(suggestion(nextListbox, "Channels", "Scenes: All Scenes")).toHaveTextContent("Showing");
    expect(within(nextListbox).queryByRole("group", { name: "Other filters" })).not.toBeInTheDocument();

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
    expect((await temporaryChannels()).map((channel) => channel.sources[0]?.type === "temporary-filter" && channel.sources[0].filter.name))
      .toEqual(["Carol Chase", "“Foothill”"]);

    await app.unmount();
  });

  it("says when nothing but the text itself can be searched for", async () => {
    const app = await bootApp(FIRST_SCENE);
    await openSearch(app);

    const listbox = await typeSearch("zzqx");

    expect(within(listbox).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Scenes matching “zzqx”",
      "Markers matching “zzqx”",
    ]);
    expect(screen.getByText("No channels, filters, performers, tags or studios match.")).toBeInTheDocument();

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
