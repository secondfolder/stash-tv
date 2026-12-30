/**
 * Which of the guide's notes are shown and where they go, and the shortcuts they mention.
 *
 * @see docs/guide.md § "Notes"
 */

import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import type { GuideNote } from "../../../src/components/GuideOverlay/guide-screens";
import { pickNotes } from "../../../src/components/GuideOverlay/pick-notes";
import { spreadOut } from "../../../src/components/GuideOverlay/usePlacedNotes";
import { ShortcutHints, type ShortcutHint } from "../../../src/components/GuideOverlay/ShortcutHints";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";

beforeEach(() => resetStores());

describe("pickNotes", () => {
  type Note = Pick<GuideNote, "title" | "slot" | "target" | "notWith" | "onlyWhileShown">;
  const always: Note = { title: "Always" };
  const speeds = { title: "Speeds", slot: "across", target: [".speeds"] };
  const jumps = { title: "Jumps", slot: "across", target: [".jumps"], onlyWhileShown: true };
  const change = { title: "Change", target: [".speeds"], notWith: ".jumps" };
  const pin = { title: "Pin", target: [".pin"], onlyWhileShown: true };
  const notes = [always, speeds, jumps, change, pin];
  const pick = (showing: string[], oneAtATime: boolean) =>
    pickNotes(notes, (selectors) => selectors.some((selector) => showing.includes(selector)), oneAtATime).map(
      ({ title }) => title,
    );

  it("has the first of a slot until another's target shows", () => {
    expect(pick([], true)).toEqual(["Always", "Speeds", "Change"]);
    expect(pick([".speeds"], true)).toEqual(["Always", "Speeds", "Change"]);
    expect(pick([".jumps"], true)).toEqual(["Always", "Jumps"]);
  });

  it("has those only for something while it shows", () => {
    expect(pick([".pin"], true)).toContain("Pin");
  });

  it("keeps the places of those hidden around the app", () => {
    expect(pick([".jumps"], false)).toEqual(["Always", "Jumps", "Change", "Pin"]);
  });
});

describe("spreadOut", () => {
  it("leaves things where they're wanted when there's room", () => {
    expect(spreadOut([0, 50, 100], [20, 20, 20], 10, 0, 200)).toEqual([0, 50, 100]);
  });

  it("moves apart those that would overlap, in the order they're wanted", () => {
    expect(spreadOut([52, 50], [20, 20], 10, 0, 200)).toEqual([80, 50]);
  });

  it("keeps them all between the start and the end", () => {
    expect(spreadOut([-20, 190], [20, 20], 10, 0, 200)).toEqual([0, 180]);
  });

  it("closes them up when they wouldn't fit otherwise", () => {
    expect(spreadOut([40, 40, 40], [30, 30, 30], 20, 0, 100)).toEqual([0, 35, 70]);
  });
});

describe("ShortcutHints", () => {
  const hints: ShortcutHint[] = [
    { actions: ["toggle-mute"], does: "mute" },
    { actions: ["list-increase", "list-decrease"], whileHolding: ["toggle-looping"], does: "change speed" },
  ];
  const shown = () => render(<ShortcutHints hints={hints} />).container;

  it("shows the user's own keys", () => {
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g m"] });
    expect(shown()).toHaveTextContent(/g then m mute.*hold l\+↑ ↓ change speed/);
  });

  it("leaves out one whose keys, or those held with it, have been taken away", () => {
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": [], "list-decrease": [] });
    const container = shown();
    expect(container).not.toHaveTextContent("mute");
    expect(container).toHaveTextContent(/↑ change speed/);

    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": [], "toggle-looping": [] });
    expect(shown()).toBeEmptyDOMElement();
  });
});
