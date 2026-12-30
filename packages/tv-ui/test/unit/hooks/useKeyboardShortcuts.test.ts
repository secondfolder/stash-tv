/**
 * Matching key presses against the user's shortcuts: single keys and sequences of them, typed one after another.
 *
 * @see docs/keyboard-shortcuts.md § "Matching"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RatingSystemType } from "stash-ui/dist/src/utils/rating";
import { matchShortcut, shortcutDigits, trackHeldKeys } from "../../../src/features/input/useKeyboardShortcuts";
import type { ShortcutActionId } from "../../../src/features/input/shortcut-actions/actions";
import { useGlobalState } from "../../../src/base/globalState";
import { useJumpListState } from "../../../src/shared/state/jumpListState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";

/** Press a key, giving which of the actions it's for */
function press(key: string, actionIds: ShortcutActionId[], init: KeyboardEventInit = {}) {
  return matchShortcut(new KeyboardEvent("keydown", { key, ...init }), actionIds);
}

beforeEach(() => {
  resetStores();
  // A key no shortcut has forgets any sequence an earlier test left part way through
  press("F24", []);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("matching shortcuts", () => {
  it("matches a sequence once its last key is pressed, and not before", () => {
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g m"] });

    expect(press("g", ["toggle-mute"])).toBeNull();
    expect(press("m", ["toggle-mute"])).toBe("toggle-mute");
  });

  it("starts afresh with a key that doesn't carry on the sequence typed", () => {
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g m"] });

    press("g", ["toggle-mute"]);

    expect(press("l", ["toggle-looping"])).toBe("toggle-looping");
    expect(press("m", ["toggle-mute"])).toBeNull();
  });

  it("forgets a sequence whose next key doesn't come within a second", () => {
    vi.useFakeTimers();
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g m"] });

    press("g", ["toggle-mute"]);
    vi.advanceTimersByTime(1001);

    expect(press("m", ["toggle-mute"])).toBeNull();
  });

  it("gives each key of a sequence a second of its own", () => {
    vi.useFakeTimers();
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g x m"] });

    press("g", ["toggle-mute"]);
    vi.advanceTimersByTime(900);
    press("x", ["toggle-mute"]);
    vi.advanceTimersByTime(900);

    expect(press("m", ["toggle-mute"])).toBe("toggle-mute");
  });

  it("keeps matching the last key of a sequence while it's held down", () => {
    useTvConfig.getState().set("keyboardShortcuts", { "seek-forwards": ["g l"] });

    press("g", ["seek-forwards"]);
    expect(press("l", ["seek-forwards"])).toBe("seek-forwards");

    expect(press("l", ["seek-forwards"], { repeat: true })).toBe("seek-forwards");
    expect(press("l", ["seek-forwards"], { repeat: true })).toBe("seek-forwards");
  });

  it("turns arrow keys with the rotated page at every step", () => {
    // ← alone would seek backwards first
    useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["ArrowLeft ArrowDown"], "seek-backwards": [] });
    useTvConfig.getState().set("viewportRotation", 270);

    // → and ↓ with the page turned 90° anticlockwise are ↓ and ← on it
    press("ArrowDown", ["toggle-mute"]);

    expect(press("ArrowRight", ["toggle-mute"])).toBe("toggle-mute");
  });

  it("gives every listener asking about a key press the same answer", () => {
    const event = new KeyboardEvent("keydown", { key: "m" });

    expect(matchShortcut(event, ["toggle-mute"])).toBe("toggle-mute");
    expect(matchShortcut(event, ["toggle-mute"])).toBe("toggle-mute");
  });

  describe("with keys held down", () => {
    let stopTracking: () => void;
    beforeEach(() => {
      stopTracking = trackHeldKeys();
    });
    afterEach(() => stopTracking());

    const hold = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    const release = (key: string) => window.dispatchEvent(new KeyboardEvent("keyup", { key }));

    it("matches a key pressed while holding another as a chord with it, rather than the key alone", () => {
      hold("ArrowLeft");
      expect(press("ArrowUp", ["seek-faster", "previous"])).toBe("seek-faster");
      release("ArrowLeft");

      expect(press("ArrowUp", ["seek-faster", "previous"])).toBe("previous");
    });

    it("matches the key alone when no shortcut has the chord, as when typing quickly", () => {
      useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g m"] });

      press("g", ["toggle-mute"]);
      // m goes down before g comes up
      hold("g");

      expect(press("m", ["toggle-mute"])).toBe("toggle-mute");
    });

    it("forgets the keys held when the page loses focus, as their release never comes", () => {
      hold("ArrowLeft");
      window.dispatchEvent(new Event("blur"));

      expect(press("ArrowUp", ["seek-faster", "previous"])).toBe("previous");
    });
  });

  // @see docs/keyboard-shortcuts.md § "Modifiers on their own"
  describe("with a modifier on its own", () => {
    const listActions = ["jump-list", "skim-list"] as const;

    it("matches it for the jump list, and with the skim list's held too, in either order, for that", () => {
      expect(press("Shift", [...listActions], { shiftKey: true })).toBe("jump-list");
      expect(press("Control", [...listActions], { shiftKey: true, ctrlKey: true })).toBe("skim-list");
      expect(press("Shift", [...listActions], { shiftKey: true, ctrlKey: true })).toBe("skim-list");
      expect(press("Control", [...listActions], { ctrlKey: true })).toBeNull();
    });

    it("doesn't interrupt a sequence being typed", () => {
      useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["g Shift+m"] });

      press("g", ["toggle-mute"]);
      press("Shift", ["toggle-mute"], { shiftKey: true });

      expect(press("M", ["toggle-mute"], { shiftKey: true })).toBe("toggle-mute");
    });

    it("ignores it for an action that doesn't last while its key's held", () => {
      useTvConfig.getState().set("keyboardShortcuts", { "toggle-mute": ["Alt"] });

      expect(press("Alt", ["toggle-mute"], { altKey: true })).toBeNull();
    });

    it("matches the skim list's key on its own only while a list's kept open, whatever its key is", () => {
      const list = {
        mediaItemId: "scene:1",
        kind: "jump",
        jumps: [],
        selected: 0,
        heldDirection: null,
        leftOpen: false,
      } as const;
      useJumpListState.setState({ list: { ...list, keptOpen: true } });
      expect(press("Control", [...listActions], { ctrlKey: true })).toBe("skim-list");
      expect(press("Shift", [...listActions], { shiftKey: true, ctrlKey: true })).toBe("jump-list");
      useTvConfig.getState().set("keyboardShortcuts", { "jump-list": ["j"], "skim-list": ["k"] });
      expect(press("k", [...listActions])).toBe("skim-list");
      expect(press("j", [...listActions])).toBe("jump-list");
      // Nor does it take the browser's shortcuts
      expect(press("k", [...listActions], { metaKey: true })).toBeNull();

      useJumpListState.setState({ list: { ...list, keptOpen: false } });
      expect(press("k", [...listActions])).toBeNull();
      useJumpListState.setState({ list: null });
    });

    it("matches the keys that work a list without its modifier only while it's open", () => {
      const pressLeft = () => press("ArrowLeft", ["seek-backwards", "jump-list"], { shiftKey: true });
      expect(pressLeft()).toBeNull();

      useJumpListState.setState({
        list: {
          mediaItemId: "scene:1",
          kind: "jump",
          jumps: [],
          selected: 0,
          heldDirection: null,
          leftOpen: false,
          keptOpen: false,
        },
      });
      expect(pressLeft()).toBe("seek-backwards");
      // Nothing else is
      expect(press("M", ["toggle-mute"], { shiftKey: true })).toBeNull();
      useJumpListState.setState({ list: null });
    });

    it("chooses from a list with its own keys, or the previous and next keys that aren't one of those", () => {
      const choices = ["previous", "next", "list-increase", "list-decrease"] as const;
      const list = {
        mediaItemId: "scene:1",
        kind: "jump",
        jumps: [],
        selected: 0,
        heldDirection: null,
        leftOpen: false,
      } as const;
      useJumpListState.setState({ list: { ...list, keptOpen: false } });
      expect(press("ArrowUp", [...choices], { shiftKey: true })).toBe("list-increase");
      expect(press("ArrowDown", [...choices], { shiftKey: true })).toBe("list-decrease");

      // The other way up to the previous and next keys
      useTvConfig.getState().set("keyboardShortcuts", { "list-increase": ["ArrowDown"], "list-decrease": ["x"] });
      expect(press("ArrowDown", [...choices], { shiftKey: true })).toBe("list-increase");
      expect(press("X", [...choices], { shiftKey: true })).toBe("list-decrease");
      expect(press("ArrowUp", [...choices], { shiftKey: true })).toBe("previous");

      // With nothing held, while it's kept open
      useJumpListState.setState({ list: { ...list, keptOpen: true } });
      expect(press("x", [...choices])).toBe("list-decrease");
      useJumpListState.setState({ list: null });
    });
  });

  // @see docs/keyboard-shortcuts.md § "Changing shortcuts"
  it("matches nothing while a shortcut's key is being recorded", () => {
    useGlobalState.getState().set("recordingShortcut", true);

    expect(press("m", ["toggle-mute"])).toBeNull();
  });

  // @see docs/keyboard-shortcuts.md § "Matching"
  it("matches nothing pressed in a command palette, even on one of its buttons rather than its field", () => {
    const pressOn = (element: HTMLElement) => {
      let match: ShortcutActionId | null = null;
      element.addEventListener("keydown", (event) => {
        match = matchShortcut(event, ["toggle-mute"]);
      });
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
      return match;
    };
    const palette = document.createElement("div");
    palette.className = "CommandPalette";
    const paletteButton = palette.appendChild(document.createElement("button"));
    const otherButton = document.createElement("button");
    document.body.append(palette, otherButton);

    expect(pressOn(paletteButton)).toBeNull();
    expect(pressOn(otherButton)).toBe("toggle-mute");

    palette.remove();
    otherButton.remove();
  });
});

// @see docs/keyboard-shortcuts.md § "Rating shortcuts"
describe("matching the rating shortcut", () => {
  function rate(keys: string[]) {
    let event = new KeyboardEvent("keydown");
    for (const key of keys) {
      event = new KeyboardEvent("keydown", { key });
      matchShortcut(event, ["rate"]);
    }
    return { action: matchShortcut(event, ["rate"]), digits: shortcutDigits(event) };
  }

  it("gives the star typed after the rating key", () => {
    expect(rate(["r", "4"])).toEqual({ action: "rate", digits: ["4"] });
  });

  it("gives both digits typed after the rating key for decimal ratings", () => {
    useGlobalState.getState().set("ratingSystem", RatingSystemType.Decimal);

    expect(rate(["r", "3"]).action).toBeNull();
    expect(rate(["6"])).toEqual({ action: "rate", digits: ["3", "6"] });
  });

  it("follows the rating key the user has given it, which may be a sequence", () => {
    useTvConfig.getState().set("keyboardShortcuts", { rate: ["g r"] });

    expect(rate(["g", "r", "5"])).toEqual({ action: "rate", digits: ["5"] });
  });
});
