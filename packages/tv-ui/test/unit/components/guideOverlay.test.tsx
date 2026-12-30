import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuideOverlay from "../../../src/components/GuideOverlay";
import { openGuide } from "../../../src/helpers/open-guide";
import { useGlobalState } from "../../../src/store/globalState";
import { useTvConfig } from "../../../src/store/tvConfig";
import { renderOnSlide } from "../support/render";
import { resetStores } from "../support/stores";

// It's beside <body>, which `screen` is only the inside of
const inPage = within(document.documentElement);

beforeEach(() => resetStores());

describe("GuideOverlay", () => {
  it("closes on Escape, once the app's grown back", async () => {
    const onClose = vi.fn();
    renderOnSlide(<GuideOverlay onClose={onClose} />);

    await userEvent.keyboard("{Escape}");

    expect(useGlobalState.getState().guideClosing).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("leaves Escape to the search open over it", async () => {
    const onClose = vi.fn();
    renderOnSlide(<GuideOverlay onClose={onClose} />);
    useGlobalState.getState().set("searchOpen", true);

    await userEvent.keyboard("{Escape}");

    expect(useGlobalState.getState().guideClosing).toBe(false);
  });
});

// @see docs/guide.md § "Shortcuts page"
describe("the guide's shortcuts", () => {
  it.each(["before", "after"])("opens at them when asked to %s it's shown", async (when) => {
    if (when === "before") openGuide("shortcuts");
    renderOnSlide(<GuideOverlay onClose={() => {}} />);
    if (when === "after") openGuide("shortcuts");

    expect(await inPage.findByRole("region", { name: "Keyboard Shortcuts" })).toBeInTheDocument();
    await waitFor(() => expect(useGlobalState.getState().guidePageToOpen).toBeNull());
  });

  // @see docs/keyboard-shortcuts.md § "Changing shortcuts"
  it("closes and opens the settings at the keyboard shortcuts when Edit shortcuts is pressed", async () => {
    openGuide("shortcuts");
    renderOnSlide(<GuideOverlay onClose={() => {}} />);

    await userEvent.click(await inPage.findByRole("button", { name: "Edit shortcuts" }));

    const state = useGlobalState.getState();
    expect(state.guideClosing).toBe(true);
    expect(state.showSettings).toBe(true);
    expect(state.settingsSection).toBe("keyboard-shortcuts");
  });
});

// @see docs/guide.md § "Notes"
describe("what the guide's notes say", () => {
  const touchPoints = Object.getOwnPropertyDescriptor(navigator, "maxTouchPoints");
  const setTouchPoints = (count: number) =>
    Object.defineProperty(navigator, "maxTouchPoints", { value: count, configurable: true });
  afterEach(() => {
    if (touchPoints) Object.defineProperty(navigator, "maxTouchPoints", touchPoints);
    else Reflect.deleteProperty(navigator, "maxTouchPoints");
  });

  it("is for a mouse without a touch screen, whatever's used, as a pen isn't a finger", async () => {
    setTouchPoints(0);
    renderOnSlide(<GuideOverlay onClose={() => {}} />);
    expect(await inPage.findByText(/^Scroll down/)).toBeInTheDocument();

    await userEvent.pointer({ keys: "[TouchA]", target: document.body });

    expect(inPage.getByText(/^Scroll down/)).toBeInTheDocument();
  });

  it("is for a finger with a touch screen, with the user's own shortcuts too", async () => {
    setTouchPoints(5);
    useTvConfig.getState().set("keyboardShortcuts", { next: ["j"], previous: [] });
    renderOnSlide(<GuideOverlay onClose={() => {}} />);

    const note = (await inPage.findByText(/^Swipe up/)).closest(".note");
    expect(note).toHaveTextContent(/j next/);
    // Its keys were taken away
    expect(note).not.toHaveTextContent(/back$/);
  });
});
