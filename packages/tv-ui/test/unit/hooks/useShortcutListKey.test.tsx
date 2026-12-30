/**
 * `?` (or the key the user gives it) opens the guide's list of keyboard shortcuts from anywhere in the feed, like Stash's `?` for
 * its manual.
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 */

import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useShortcutListKey } from "../../../src/hooks/useShortcutListKey";
import { useGlobalState } from "../../../src/store/globalState";
import { useTvConfig } from "../../../src/store/tvConfig";
import { resetStores } from "../support/stores";

function Feed() {
  useShortcutListKey();
  return <input aria-label="A text field" />;
}

/** Whether the guide's been opened, at its list of shortcuts */
function expectShortcutsOpened(opened: boolean) {
  expect(useTvConfig.getState().showGuideOverlay).toBe(opened);
  expect(useGlobalState.getState().guidePageToOpen).toBe(opened ? "shortcuts" : null);
}

beforeEach(() => {
  resetStores();
  // It's shown on the first visit
  useTvConfig.getState().set("showGuideOverlay", false);
});

describe("useShortcutListKey", () => {
  it("opens the keyboard shortcut list when ? is pressed", async () => {
    render(<Feed />);

    await userEvent.keyboard("?");

    expectShortcutsOpened(true);
  });

  it("doesn't open it for a ? typed into a text field", async () => {
    render(<Feed />);

    await userEvent.type(screen.getByRole("textbox", { name: "A text field" }), "?");

    expectShortcutsOpened(false);
  });

  it("doesn't open it for ? with Ctrl, ⌘ or Alt held", async () => {
    render(<Feed />);

    for (const modifier of ["Control", "Meta", "Alt"]) {
      await userEvent.keyboard(`{${modifier}>}?{/${modifier}}`);
    }

    expectShortcutsOpened(false);
  });

  // @see docs/keyboard-shortcuts.md § "The registry"
  it("opens it with the key the user has given it instead", async () => {
    useTvConfig.getState().set("keyboardShortcuts", { "show-shortcuts": ["h"] });
    render(<Feed />);

    await userEvent.keyboard("?");
    expectShortcutsOpened(false);

    await userEvent.keyboard("h");
    expectShortcutsOpened(true);
  });

  // @see docs/keyboard-shortcuts.md § "Changing shortcuts"
  it("doesn't open it while a shortcut's key is being recorded", async () => {
    useGlobalState.getState().set("recordingShortcut", true);
    render(<Feed />);

    await userEvent.keyboard("?");

    expectShortcutsOpened(false);
  });

  it("stops listening once unmounted", async () => {
    render(<Feed />).unmount();

    await userEvent.keyboard("?");

    expectShortcutsOpened(false);
  });
});
