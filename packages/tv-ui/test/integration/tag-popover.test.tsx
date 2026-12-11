/**
 * Tags in the scene info panel open a popover with the tag's card (linking to it in Stash) and buttons: show its scenes
 * in the feed (in the temporary channel, in random order), or add it to the temporary channel's tag filter or remove it
 * from it, keeping its order.
 *
 * @see docs/entity-popovers.md
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { setupIntegrationTest } from "./helpers/harness";
import { bootWithPanelOpenShowing, entityLink, openEntityPopover, showTemporaryEntityFilter, temporaryChannelFilter } from "./helpers/entity-popovers";
import { feedShows, click, feedDoesNotShow } from "./helpers/feed";

setupIntegrationTest();

// The first slide's scene (fixture scene-7) is tagged "Beta" only. The next is "Foothill Flight", which isn't.
const NOT_BETA_SCENE = "Foothill Flight";

afterEach(() => {
  vi.restoreAllMocks();
});

/** The temporary channel's source, saying whether it's in random order */
describe("Tag popover", () => {
  it("opens with the tag's card when a tag is clicked", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);

    const popover = await openEntityPopover(app, "Beta");

    // The card's title, and its count of the tag's scenes
    expect(await within(popover).findByRole("heading", { name: "Beta" })).toBeInTheDocument();
    expect(within(popover).getByRole("button", { name: "Show scenes with this tag" })).toBeInTheDocument();

    await app.unmount();
  });

  it("opens when a tag is hovered over, and closes once the pointer leaves", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);

    fireEvent.mouseEnter(entityLink(app, "Beta"));
    expect(await screen.findByRole("dialog", { name: "Beta" })).toBeInTheDocument();
    fireEvent.mouseLeave(entityLink(app, "Beta"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Beta" })).not.toBeInTheDocument());

    await app.unmount();
  });

  it("opens links in the tag's card in Stash, in a new tab", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const app = await bootWithPanelOpenShowing(["tags"]);

    const popover = await openEntityPopover(app, "Beta");
    click(await within(popover).findByRole("heading", { name: "Beta" }));

    expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/tags\/tag-beta$/), "_blank");

    await app.unmount();
  });

  it("leaves buttons in links in the tag's card (its favourite button) to do what they do, not open Stash", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const app = await bootWithPanelOpenShowing(["tags"]);

    const popover = await openEntityPopover(app, "Beta");
    await within(popover).findByRole("heading", { name: "Beta" });
    // Stash gives it no accessible name
    const favouriteButton = popover.querySelector<HTMLElement>(".favorite-button");
    if (!favouriteButton) throw new Error("No favourite button in the tag's card");
    click(favouriteButton);

    expect(open).not.toHaveBeenCalled();

    await app.unmount();
  });

  it("shows the tag's scenes in the feed, in a temporary channel", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);

    const popover = await openEntityPopover(app, "Beta");
    click(within(popover).getByRole("button", { name: "Show scenes with this tag" }));

    await feedShows(app, "Blueprint Boulevard");
    await feedDoesNotShow(app, NOT_BETA_SCENE);
    expect((await temporaryChannelFilter())?.name).toBe("Beta");

    await app.unmount();
  });

  it("shows the tag's scenes in random order, as the search does", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);

    const popover = await openEntityPopover(app, "Beta");
    click(within(popover).getByRole("button", { name: "Show scenes with this tag" }));

    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("Beta"));
    expect((await temporaryChannelFilter())?.find_filter?.sort).toBe("random");

    await app.unmount();
  });

  it("keeps the temporary channel's order when adding a tag to its filter or removing one", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);
    // In the filter's own order: "Foothill Flight", the newest with "Alpha", is first, and also has "Epsilon"
    await showTemporaryEntityFilter("tag", { id: "tag-alpha", name: "Alpha" });
    await feedShows(app, "Aurora Ascending");

    let popover = await openEntityPopover(app, "Epsilon");
    click(within(popover).getByRole("button", { name: "Add to channel filter" }));
    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("Alpha & Epsilon"));
    expect((await temporaryChannelFilter())?.find_filter?.sort).toBeUndefined();

    // Sorted randomly: "Foothill Flight" is the only scene with both, so it's still the one showing
    await act(async () => {
      const { useTvConfig } = await import("../../src/store/tvConfig");
      const { inRandomOrder } = await import("../../src/components/channels/temporary-filter");
      useTvConfig.getState().set("channels", (channels) => channels.map((channel) => channel.id === "temporary"
        ? {
          ...channel,
          sources: channel.sources.map((source) => source.type === "temporary-filter"
            ? { ...source, filter: inRandomOrder(source.filter) }
            : source),
        }
        : channel));
    });
    popover = await openEntityPopover(app, "Epsilon");
    click(within(popover).getByRole("button", { name: "Remove from channel filter" }));
    await waitFor(async () => expect((await temporaryChannelFilter())?.name).toBe("Alpha"));
    expect((await temporaryChannelFilter())?.find_filter?.sort).toBe("random");

    await app.unmount();
  });

  it("offers to add the tag to the temporary channel's tag filter, showing scenes with all of its tags", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);
    // "Alpha" is on "Aurora Ascending", "Drift Duration" and "Foothill Flight", the newest, which is also "Epsilon"
    await showTemporaryEntityFilter("tag", { id: "tag-alpha", name: "Alpha" });
    await feedShows(app, "Aurora Ascending");

    const popover = await openEntityPopover(app, "Epsilon");
    click(within(popover).getByRole("button", { name: "Add to channel filter" }));

    await feedDoesNotShow(app, "Aurora Ascending");
    await feedShows(app, "Foothill Flight");
    expect((await temporaryChannelFilter())?.name).toBe("Alpha & Epsilon");

    await app.unmount();
  });

  it("doesn't offer to add the tag without a temporary channel, or to a filter already requiring it", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);

    let popover = await openEntityPopover(app, "Beta");
    expect(within(popover).queryByRole("button", { name: "Add to channel filter" })).not.toBeInTheDocument();
    click(within(popover).getByRole("button", { name: "Show scenes with this tag" }));
    await feedDoesNotShow(app, NOT_BETA_SCENE);

    popover = await openEntityPopover(app, "Beta");
    expect(within(popover).getByRole("button", { name: "Show scenes with this tag" })).toBeInTheDocument();
    expect(within(popover).queryByRole("button", { name: "Add to channel filter" })).not.toBeInTheDocument();

    await app.unmount();
  });

  it("offers to remove the tag from the temporary channel's filter while it'd still filter by another", async () => {
    const app = await bootWithPanelOpenShowing(["tags"]);
    // "Foothill Flight" is the newest scene with "Alpha"
    await showTemporaryEntityFilter("tag", { id: "tag-alpha", name: "Alpha" });
    let popover = await openEntityPopover(app, "Epsilon");
    click(within(popover).getByRole("button", { name: "Add to channel filter" }));
    await feedDoesNotShow(app, "Aurora Ascending");

    popover = await openEntityPopover(app, "Epsilon");
    click(within(popover).getByRole("button", { name: "Remove from channel filter" }));

    await feedShows(app, "Aurora Ascending");
    expect((await temporaryChannelFilter())?.name).toBe("Alpha");
    // Alpha's the only tag left, and without it the filter would show everything
    popover = await openEntityPopover(app, "Alpha");
    expect(within(popover).queryByRole("button", { name: "Remove from channel filter" })).not.toBeInTheDocument();

    await app.unmount();
  });

  it("offers to add the tag to a temporary channel filtering by something else, requiring both", async () => {
    const app = await bootWithPanelOpenShowing(["performers", "tags"]);

    // "Bob Bold" is in "Grotto Glow" (tagged "Beta"), "Blueprint Boulevard" (also "Beta") and "Ember Evening" (not). In
    // the filter's own order (not random, as "Show scenes with this performer" would be), "Grotto Glow" is first.
    await showTemporaryEntityFilter("performer", { id: "performer-bob", name: "Bob Bold" });
    await feedShows(app, "Ember Evening");

    const popover = await openEntityPopover(app, "Beta");
    expect(within(popover).getByRole("button", { name: "Show scenes with this tag" })).toBeInTheDocument();
    click(within(popover).getByRole("button", { name: "Add to channel filter" }));

    await feedDoesNotShow(app, "Ember Evening");
    await feedShows(app, "Blueprint Boulevard");
    expect((await temporaryChannelFilter())?.name).toBe("Bob Bold & Beta");

    await app.unmount();
  });
});
