/**
 * `?` (or the key the user gives it) opens the guide from anywhere in the feed, like Stash's `?` for
 * its manual.
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 */

import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useGuideKey } from "../../../src/features/guide/useGuideKey";
import { useGlobalState } from "../../../src/base/globalState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";

function Feed() {
  useGuideKey();
  return <input aria-label="A text field" />;
}

/** Whether the guide's been opened, at its start */
function expectGuideOpened(opened: boolean) {
  expect(useTvConfig.getState().showGuideOverlay).toBe(opened);
  expect(useGlobalState.getState().guidePageToOpen).toBe(opened ? "watching" : null);
}

beforeEach(() => {
  resetStores();
  // It's shown on the first visit
  useTvConfig.getState().set("showGuideOverlay", false);
});

describe("useGuideKey", () => {
  it("opens the guide when ? is pressed", async () => {
    render(<Feed />);

    await userEvent.keyboard("?");

    expectGuideOpened(true);
  });

  it("doesn't open it for a ? typed into a text field", async () => {
    render(<Feed />);

    await userEvent.type(screen.getByRole("textbox", { name: "A text field" }), "?");

    expectGuideOpened(false);
  });

  it("doesn't open it for ? with Ctrl, ⌘ or Alt held", async () => {
    render(<Feed />);

    for (const modifier of ["Control", "Meta", "Alt"]) {
      await userEvent.keyboard(`{${modifier}>}?{/${modifier}}`);
    }

    expectGuideOpened(false);
  });

  // @see docs/keyboard-shortcuts.md § "The registry"
  it("opens it with the key the user has given it instead", async () => {
    useTvConfig.getState().set("keyboardShortcuts", { "show-shortcuts": ["h"] });
    render(<Feed />);

    await userEvent.keyboard("?");
    expectGuideOpened(false);

    await userEvent.keyboard("h");
    expectGuideOpened(true);
  });

  // @see docs/keyboard-shortcuts.md § "Changing shortcuts"
  it("doesn't open it while a shortcut's key is being recorded", async () => {
    useGlobalState.getState().set("recordingShortcut", true);
    render(<Feed />);

    await userEvent.keyboard("?");

    expectGuideOpened(false);
  });

  it("stops listening once unmounted", async () => {
    render(<Feed />).unmount();

    await userEvent.keyboard("?");

    expectGuideOpened(false);
  });
});
