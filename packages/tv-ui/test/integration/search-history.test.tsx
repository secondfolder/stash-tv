/**
 * The recent searches the search palette lists until something's typed: what was last picked in it, kept in Stash.
 *
 * @see docs/search.md § "Recent searches"
 */

import { describe, expect, it } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { bootWithTvConfig, click, feedShows, temporaryChannels, tvConfig } from "./helpers/feed";
import { openSearch, rows, searchField, suggestion, typeSearch } from "./helpers/search";
import { allScenesChannel } from "../helpers/all-media";
import type { ChannelSource } from "../../src/components/channels/channel-config";
import { makeSearchFilter } from "../../src/components/channels/temporary-filter";

setupIntegrationTest();

// The feed starts on the newest scene, "Grotto Glow" (fixture scene-7)
const FIRST_SCENE = "Grotto Glow";

const cascadeSource: ChannelSource = {
  type: "temporary-filter",
  filter: makeSearchFilter(GQL.FilterMode.Scenes, "Cascade"),
};

/** Open the palette with its shortcut, as the feed may be reloading for the last pick, with no search button to click */
async function openWithShortcut() {
  await userEvent.keyboard("/");
  await waitFor(searchField);
}

const recentSearches = () => screen.getByRole("listbox", { name: "Search" });

describe("Recent searches", () => {
  it("lists what was picked, the latest first, still there after a reload", async () => {
    let app = await bootApp(FIRST_SCENE);
    await openSearch(app);
    expect(screen.queryByText("Recent searches")).not.toBeInTheDocument();

    await typeSearch("Cascade");
    await userEvent.keyboard("{Enter}");
    await feedShows(app, "Cascade Calm");
    await openWithShortcut();
    click(suggestion(await typeSearch("carol"), "Performer", "Carol Chase"));
    await waitFor(async () => expect((await tvConfig()).recentSearches).toHaveLength(2));
    const { stashConfigWritesSettled } = await import("../../src/helpers/stash-config-storage");
    await stashConfigWritesSettled();
    await app.unmount();

    app = await bootWithTvConfig(() => {}, FIRST_SCENE);
    await openSearch(app);

    expect(screen.getByText("Recent searches")).toBeInTheDocument();
    expect(rows(recentSearches())).toEqual(["Scenes: Carol ChasePerformer", "Scenes: “Cascade”Search"]);

    await app.unmount();
  });

  it("shows one picked again", async () => {
    const app = await bootWithTvConfig(
      (config) => config.set("recentSearches", [{ source: cascadeSource }]),
      FIRST_SCENE,
    );
    await openSearch(app);

    click(screen.getByRole("option", { name: /Cascade/ }));

    await feedShows(app, "Cascade Calm");
    expect((await temporaryChannels()).map((channel) => channel.sources[0])).toEqual([cascadeSource]);

    await app.unmount();
  });

  it("makes way for the results as soon as something's typed, coming back once it's cleared", async () => {
    const app = await bootWithTvConfig(
      (config) => config.set("recentSearches", [{ source: cascadeSource }]),
      FIRST_SCENE,
    );
    await openSearch(app);
    expect(rows(recentSearches())).toEqual(["Scenes: “Cascade”Search"]);

    // Before anything's been searched for
    await userEvent.keyboard("f");
    expect(screen.queryByText("Recent searches")).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Cascade/ })).not.toBeInTheDocument();

    await userEvent.clear(searchField());
    expect(rows(recentSearches())).toEqual(["Scenes: “Cascade”Search"]);

    await app.unmount();
  });

  it("forgets them all when cleared, ready to type a new search", async () => {
    const app = await bootWithTvConfig(
      (config) => config.set("recentSearches", [{ source: cascadeSource }]),
      FIRST_SCENE,
    );
    await openSearch(app);

    const clear = screen.getByRole("button", { name: "Clear" });
    // As a real click does, before the palette takes focus back
    act(() => clear.focus());
    click(clear);

    expect(screen.queryByText("Recent searches")).not.toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(searchField()).toHaveFocus();
    expect((await tvConfig()).recentSearches).toEqual([]);

    await app.unmount();
  });

  it("leaves out channels and Stash filters that are gone", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [allScenesChannel]);
      config.set("recentSearches", [
        { channelId: "removed" },
        { channelId: allScenesChannel.id },
        { source: { type: "stash-saved-filter", savedFilterId: "deleted" } },
        { source: { type: "stash-saved-filter", savedFilterId: "2" } },
      ]);
    }, FIRST_SCENE);
    await openSearch(app);

    await waitFor(() =>
      expect(rows(recentSearches())).toEqual(["All scenesChannel", "Scenes: Alpha ScenesSaved filter"]),
    );

    await app.unmount();
  });
});
