/**
 * The keyboard shortcut list shows the user's own keys, and only for Stash's configured rating system.
 *
 * @see docs/keyboard-shortcuts.md § "Help text"
 */

import { beforeEach, describe, expect, it } from "vitest";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { RatingStarPrecision, RatingSystemType } from "stash-ui/dist/src/utils/rating";
import { KeyboardShortcutsList } from "../../../src/features/input/KeyboardShortcutsList";
import type { ShortcutBindingOverrides } from "../../../src/features/input/keyboard-shortcuts/definitions";
import { useTvConfig } from "../../../src/config/tvConfig";
import { useSyncRatingSystem } from "../../../src/features/input/useKeyboardShortcuts";
import { freshStashConfiguration, WithStashConfiguration } from "../support/render";
import { resetStores } from "../support/stores";

beforeEach(() => {
  resetStores();
});

/** The shortcut list, with Stash's rating system kept in step as the feed does */
function ShortcutList() {
  useSyncRatingSystem();
  return <KeyboardShortcutsList onEdit={() => {}} />;
}

const renderWith = (keyboardShortcuts: ShortcutBindingOverrides) => {
  useTvConfig.getState().set("keyboardShortcuts", keyboardShortcuts);
  render(<ShortcutList />, { wrapper: WithStashConfiguration });
};

const decimalConfiguration = {
  ...freshStashConfiguration,
  ui: {
    ...freshStashConfiguration.ui,
    ratingSystemOptions: { type: RatingSystemType.Decimal, starPrecision: RatingStarPrecision.Full },
  },
};

/** Each row's keys. Assertions go by these so rewording a description doesn't break them */
const shownKeys = () => screen.getAllByRole("row").map((row) => row.firstElementChild?.textContent);

describe("KeyboardShortcutsList", () => {
  it("shows only star rating shortcuts when Stash has no rating config", () => {
    // As a fresh install doesn't
    renderWith({});

    expect(shownKeys()).toEqual(expect.arrayContaining(["r then 1-5", "r then 0"]));
    expect(shownKeys()).not.toContain("r then 0-9 then 0-9");
  });

  it("shows only decimal rating shortcuts when Stash uses decimal", () => {
    render(<ShortcutList />, {
      wrapper: ({ children }) => (
        <WithStashConfiguration configuration={decimalConfiguration}>{children}</WithStashConfiguration>
      ),
    });

    expect(shownKeys()).toEqual(expect.arrayContaining(["r then 0-9 then 0-9", "r then `"]));
    expect(shownKeys()).not.toContain("r then 1-5");
  });

  it("shows the user's keys", () => {
    renderWith({ "toggle-mute": ["Shift+m", "g u"], rate: ["g r"] });

    expect(screen.getByRole("row", { name: /^Shift ?\+ ?m or g then u Mute\/unmute$/ })).toBeInTheDocument();
    expect(shownKeys()).toContain("g then r then 1-5");
  });

  it("shows a key the user changes while it's open", async () => {
    renderWith({});

    act(() => useTvConfig.getState().set("keyboardShortcuts", { rate: ["g"] }));

    expect(shownKeys()).toContain("g then 1-5");
  });

  it("doesn't mention speeding up while rewinding, which only still works for whoever's used to it", () => {
    renderWith({ "seek-faster": ["F9"] });

    expect(screen.queryByText("F9")).toBeNull();
  });

  it("leaves out a shortcut with no keys", () => {
    renderWith({ "toggle-mute": [] });

    expect(screen.queryByText("Mute/unmute")).toBeNull();
  });
});
