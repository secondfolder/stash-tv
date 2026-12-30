/**
 * The keyboard shortcut list shows the user's own keys, and only for Stash's configured rating system.
 *
 * @see docs/keyboard-shortcuts.md § "Help text"
 */

import { beforeEach, describe, expect, it } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import { RatingStarPrecision, RatingSystemType } from "stash-ui/dist/src/utils/rating";
import { KeyboardShortcutsList } from "../../../src/components/KeyboardShortcutsList";
import { shortcutHelpMarkdown } from "../../../src/components/KeyboardShortcutsList/help-text";
import { resolveShortcutBindings } from "../../../src/helpers/keyboard-shortcuts/definitions";
import { useTvConfig } from "../../../src/store/tvConfig";
import { useSyncRatingSystem } from "../../../src/hooks/useKeyboardShortcuts";
import { freshStashConfiguration, WithStashConfiguration } from "../support/render";
import { resetStores } from "../support/stores";

// Assertions key off the shortcut sequences (each row's first cell) so rewording a description doesn't break them
const STAR_ROWS = ["| `r {1-5}` |", "| `r 0` |"];
const DECIMAL_ROWS = ["| `r {0-9} {0-9}` |", "| `` r ` `` |"];

beforeEach(() => {
  resetStores();
});

/** The shortcut list, with Stash's rating system kept in step as the feed does */
function ShortcutList() {
  useSyncRatingSystem();
  return <KeyboardShortcutsList onEdit={() => {}} />;
}

describe("keyboard shortcut help text", () => {
  it("shows only star rating shortcuts when Stash uses stars", () => {
    const help = shortcutHelpMarkdown(resolveShortcutBindings({}, RatingSystemType.Stars), RatingSystemType.Stars);
    for (const row of STAR_ROWS) expect(help).toContain(row);
    for (const row of DECIMAL_ROWS) expect(help).not.toContain(row);
  });

  it("shows only decimal rating shortcuts when Stash uses decimal", () => {
    const help = shortcutHelpMarkdown(resolveShortcutBindings({}, RatingSystemType.Decimal), RatingSystemType.Decimal);
    for (const row of DECIMAL_ROWS) expect(help).toContain(row);
    for (const row of STAR_ROWS) expect(help).not.toContain(row);
  });

  it("shows the user's keys", () => {
    const help = shortcutHelpMarkdown(
      resolveShortcutBindings({ "toggle-mute": ["Shift+m", "g u"], "rate": ["g r"] }, RatingSystemType.Stars),
      RatingSystemType.Stars,
    );

    expect(help).toContain("| `Shift + m` or `g u` | Mute/unmute |");
    expect(help).toContain("| `g r {1-5}` |");
  });

  it("doesn't mention speeding up while rewinding, which only still works for whoever's used to it", () => {
    const helpWith = (key: string) =>
      shortcutHelpMarkdown(resolveShortcutBindings({ "seek-faster": [key] }, RatingSystemType.Stars), RatingSystemType.Stars);

    expect(helpWith("F9")).not.toContain("F9");
  });

  it("leaves out a shortcut with no keys", () => {
    const help = shortcutHelpMarkdown(resolveShortcutBindings({ "toggle-mute": [] }, RatingSystemType.Stars), RatingSystemType.Stars);

    expect(help).not.toContain("Mute/unmute");
  });
});

describe("KeyboardShortcutsList", () => {
  it("renders the help text, defaulting to star ratings when Stash has no rating config", async () => {
    // A fresh install has no rating config
    render(<ShortcutList />, { wrapper: WithStashConfiguration });

    expect(await screen.findByText("r {1-5}")).toBeInTheDocument();
    expect(screen.queryByText("r {0-9} {0-9}")).not.toBeInTheDocument();
  });

  it("shows decimal rating shortcuts when Stash uses decimal ratings", async () => {
    const configuration = {
      ...freshStashConfiguration,
      ui: { ...freshStashConfiguration.ui, ratingSystemOptions: { type: RatingSystemType.Decimal, starPrecision: RatingStarPrecision.Full } },
    };
    render(<ShortcutList />, {
      wrapper: ({ children }) => <WithStashConfiguration configuration={configuration}>{children}</WithStashConfiguration>,
    });

    expect(await screen.findByText("r {0-9} {0-9}")).toBeInTheDocument();
    expect(screen.queryByText("r {1-5}")).not.toBeInTheDocument();
  });

  it("shows a key the user changes while it's open", async () => {
    render(<KeyboardShortcutsList onEdit={() => {}} />, { wrapper: WithStashConfiguration });
    await screen.findByText("r {1-5}");

    useTvConfig.getState().set("keyboardShortcuts", { "rate": ["g"] });

    expect(await screen.findByText("g {1-5}")).toBeInTheDocument();
  });
});
