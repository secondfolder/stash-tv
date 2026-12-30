import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGlobalState } from "../../../src/base/globalState";
import type { JumpOption } from "../../../src/shared/helpers/jump-options";
import type { ShortcutActionId } from "../../../src/features/input/shortcut-actions/actions";
import { dispatchGamepadAction } from "../../../src/features/input/shortcut-actions/input";
import type { Jumps } from "../../../src/features/playback/useJumps";
import type { Seeking } from "../../../src/features/playback/useSeeking";
import { useShortcutSeeking } from "../../../src/features/playback/useShortcutSeeking";
import { useJumpListState } from "../../../src/shared/state/jumpListState";
import { WithPlayer } from "../support/render";
import { resetStores } from "../support/stores";

/**
 * What the keys and gamepad controls that seek do to the video, and the lists they show, down to their timing.
 *
 * Mostly pressed as a gamepad's controls, which are for whatever action they're said to be for. With a keyboard, Shift
 * is the jump list's key.
 *
 * @see docs/video-player.md § "The jump and skim lists"
 * @see docs/gamepad.md § "Analog seeking"
 */

const jumpOptions: JumpOption[] = [
  { id: "30s", kind: "time", seconds: 30, label: "30s" },
  { id: "5s", kind: "time", seconds: 5, label: "5s" },
  { id: "frame", kind: "frame", frameRate: 30, label: "1 frame" },
];
const defaultRates = [10, 4, 2, 1.5];

/** What's been done to the video since it was last asked for */
let done: string[] = [];
let rates = defaultRates;
let seeking = false;
const player = {
  paused: () => false,
  play: () => done.push("play"),
  pause: () => done.push("pause"),
  on: () => {},
  off: () => {},
  isDisposed: () => false,
};
const jumpsStub = {
  options: () => jumpOptions,
  rates: () => rates,
  skip: (direction: string) => done.push(`skip ${direction}`),
  jump: (jump: JumpOption, direction: string) => done.push(`jump ${jump.id} ${direction}`),
  target: () => ({ time: 0, name: null }),
} as unknown as Jumps;
const seekingStub = {
  seek: (speed: number) => {
    seeking = true;
    done.push(`seek ${speed}`);
  },
  end: () => {
    if (seeking) done.push("stop");
    seeking = false;
  },
  isSeeking: () => seeking,
} as unknown as Seeking;

function Slide({ id, isCurrentVideo }: { id: string; isCurrentVideo: boolean }) {
  useShortcutSeeking({ mediaItemId: id, isCurrentVideo, jumps: jumpsStub, seeking: seekingStub });
  return null;
}
const slide = (id = "scene:1", isCurrentVideo = true) => (
  <WithPlayer player={player}>
    <Slide id={id} isCurrentVideo={isCurrentVideo} />
  </WithPlayer>
);

const press = (...actionIds: ShortcutActionId[]) => act(() => dispatchGamepadAction({ kind: "press", actionIds }));
const release = (...actionIds: ShortcutActionId[]) => act(() => dispatchGamepadAction({ kind: "release", actionIds }));
const stick = (value: number) => act(() => dispatchGamepadAction({ kind: "analog-seek", value }));
const jumpStick = (direction: "up" | "down" | "left" | "right", pressed = true) =>
  act(() => dispatchGamepadAction({ kind: "jump-direction", direction, pressed }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const key = (type: "keydown" | "keyup", init: KeyboardEventInit) =>
  act(() => window.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })));

/** The list that's open, as what it is and what's selected */
function shownList() {
  const { list } = useJumpListState.getState();
  if (!list) return null;
  const options: readonly (string | number)[] = list.kind === "jump" ? list.jumps.map(({ id }) => id) : list.rates;
  return `${list.kind}: ${options[list.selected] ?? "close"}`;
}
/** What's been done to the video since this was last called */
function whatsDone() {
  const actions = done;
  done = [];
  return actions;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetStores();
  useJumpListState.setState({ list: null, holdList: null });
  done = [];
  rates = defaultRates;
  seeking = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a seek key", () => {
  it("skips when it's tapped", () => {
    render(slide());
    press("seek-forwards");
    wait(299);
    expect(whatsDone()).toEqual([]);
    release("seek-forwards");
    expect(whatsDone()).toEqual(["skip forwards"]);
    wait(1000);
    expect(whatsDone()).toEqual([]);
  });

  it("seeks at 2x once it's been held for 0.3s, until it's let go of", () => {
    render(slide());
    press("seek-backwards");
    wait(300);
    expect(whatsDone()).toEqual(["seek -2"]);
    release("seek-backwards");
    expect(whatsDone()).toEqual(["stop"]);
  });

  it("takes over from the other, whose release then does nothing", () => {
    render(slide());
    press("seek-forwards");
    wait(100);
    press("seek-backwards");
    release("seek-forwards");
    wait(300);
    expect(whatsDone()).toEqual(["seek -2"]);
  });

  it("doesn't start anything over while its key repeats", () => {
    render(slide());
    key("keydown", { key: "ArrowRight", code: "ArrowRight" });
    wait(200);
    key("keydown", { key: "ArrowRight", code: "ArrowRight", repeat: true });
    wait(100);
    expect(whatsDone()).toEqual(["seek 2"]);
  });

  it("does nothing while the feed overview's open, or on a slide that isn't current", () => {
    const { rerender } = render(slide());
    useGlobalState.getState().set("thumbnailPanel", { kind: "feed", columns: 1 });
    press("seek-forwards");
    release("seek-forwards");
    useGlobalState.getState().set("thumbnailPanel", null);
    rerender(slide("scene:1", false));
    press("seek-forwards");
    release("seek-forwards");
    expect(whatsDone()).toEqual([]);
  });

  it("stops when the page loses focus", () => {
    render(slide());
    press("seek-forwards");
    wait(300);
    whatsDone();
    act(() => window.dispatchEvent(new Event("blur")));
    expect(whatsDone()).toEqual(["stop"]);
  });
});

describe("the faster and slower keys, with a seek key held", () => {
  it("open a list of speeds, one up or down from 2x, without waiting for the hold", () => {
    render(slide());
    press("seek-forwards");
    press("seek-faster", "previous");
    expect(shownList()).toBe("speed: 4");
    expect(whatsDone()).toEqual(["seek 2", "seek 4"]);
    press("seek-slower", "next");
    press("seek-slower", "next");
    press("seek-slower", "next");
    press("seek-slower", "next");
    // No slower than normal speed, which only this list has
    expect(shownList()).toBe("speed: 1");
    expect(whatsDone()).toEqual(["seek 2", "seek 1.5", "seek 1", "seek 1"]);
  });

  it("leave the list open for 0.25s after it's let go of, for the other to carry on at its speed", () => {
    render(slide());
    press("seek-forwards");
    press("seek-faster");
    release("seek-forwards");
    wait(249);
    press("seek-backwards");
    expect(shownList()).toBe("speed: 4");
    expect(whatsDone()).toEqual(["seek 2", "seek 4", "seek -4"]);
    release("seek-backwards");
    wait(250);
    expect(shownList()).toBeNull();
    expect(whatsDone()).toEqual(["stop"]);
  });

  it("do nothing on their own", () => {
    render(slide());
    press("seek-faster");
    expect(shownList()).toBeNull();
    expect(whatsDone()).toEqual([]);
  });
});

describe("the jump list", () => {
  it("opens on 5s, and jumps by what's selected", () => {
    render(slide());
    press("jump-list");
    expect(shownList()).toBe("jump: 5s");
    press("seek-forwards");
    expect(useJumpListState.getState().list?.heldDirection).toBe("forwards");
    release("seek-forwards");
    expect(useJumpListState.getState().list?.heldDirection).toBeNull();
    press("previous");
    press("previous");
    press("seek-backwards");
    expect(shownList()).toBe("jump: 30s");
    expect(whatsDone()).toEqual(["jump 5s forwards", "jump 30s backwards"]);
  });

  it("stays for 0.4s from being pressed however soon it's let go of", () => {
    render(slide());
    press("jump-list");
    wait(100);
    release("jump-list");
    wait(299);
    expect(shownList()).toBe("jump: 5s");
    wait(1);
    expect(shownList()).toBeNull();

    wait(1); // Too late for a double tap
    press("jump-list");
    wait(400);
    release("jump-list");
    expect(shownList()).toBeNull();
  });

  it("stays open once double tapped, until it's double tapped again", () => {
    render(slide());
    const tap = () => {
      press("jump-list");
      release("jump-list");
    };
    tap();
    wait(400);
    expect(shownList()).toBeNull();
    tap();
    wait(399);
    tap();
    wait(5000);
    expect(shownList()).toBe("jump: 5s");
    tap();
    wait(401);
    tap();
    expect(shownList()).toBe("jump: 5s");
    wait(300);
    tap();
    expect(shownList()).toBeNull();
  });

  it("isn't double tapped with something else pressed between", () => {
    render(slide());
    press("jump-list");
    release("jump-list");
    press("seek-forwards");
    release("seek-forwards");
    press("jump-list");
    release("jump-list");
    wait(1000);
    expect(shownList()).toBeNull();
  });

  it("doesn't open while a seek key's held for its own speeds", () => {
    render(slide());
    press("seek-forwards");
    press("jump-list");
    expect(shownList()).toBeNull();
  });

  it("closes when its key turns out to be held for typing something else", () => {
    render(slide());
    key("keydown", { key: "Shift", code: "ShiftLeft", shiftKey: true });
    expect(shownList()).toBe("jump: 5s");
    key("keydown", { key: "?", code: "Slash", shiftKey: true });
    expect(shownList()).toBeNull();
  });

  it("closes when the page loses focus, unless it's kept open", () => {
    render(slide());
    press("jump-list");
    act(() => window.dispatchEvent(new Event("blur")));
    expect(shownList()).toBeNull();
    press("jump-list");
    press("jump-list");
    act(() => window.dispatchEvent(new Event("blur")));
    expect(shownList()).toBe("jump: 5s");
  });
});

describe("a list kept open", () => {
  const keepOpen = () => {
    press("jump-list");
    release("jump-list");
    press("jump-list");
    release("jump-list");
  };

  it("has a close button after its last option, which play/pause presses, except while jumping", () => {
    render(slide());
    keepOpen();
    press("next");
    press("seek-forwards");
    press("next");
    expect(shownList()).toBe("jump: frame");
    release("seek-forwards");
    press("next");
    expect(shownList()).toBe("jump: close");
    whatsDone();
    press("seek-forwards");
    expect(whatsDone()).toEqual([]);
    press("play-pause");
    expect(shownList()).toBeNull();
    expect(whatsDone()).toEqual([]);
  });

  it("switches to the skim list and back with a tap of its key, each as it was left", () => {
    render(slide());
    keepOpen();
    press("previous");
    press("skim-list");
    release("skim-list");
    expect(shownList()).toBe("skim: 1.5");
    press("previous");
    press("skim-list");
    release("skim-list");
    expect(shownList()).toBe("jump: 30s");
    press("skim-list");
    release("skim-list");
    expect(shownList()).toBe("skim: 2");
  });

  it("shows the skim list only while its key's held, or used", () => {
    render(slide());
    keepOpen();
    press("skim-list");
    wait(300);
    release("skim-list");
    expect(shownList()).toBe("jump: 5s");

    press("skim-list");
    press("seek-forwards");
    expect(whatsDone()).toEqual(["seek 1.5"]);
    release("skim-list");
    expect(shownList()).toBe("jump: 5s");
    expect(whatsDone()).toEqual(["stop"]);
  });

  it("is taken on by the next slide, with the same option selected", () => {
    const { rerender } = render(slide());
    keepOpen();
    press("previous");
    rerender(slide("scene:2"));
    rerender(slide("scene:2", false));
    expect(shownList()).toBe("jump: 30s");
    rerender(slide("scene:2"));
    expect(useJumpListState.getState().list?.mediaItemId).toBe("scene:2");
  });

  it("closes with what closes a menu", () => {
    render(slide());
    keepOpen();
    act(() => dispatchGamepadAction({ kind: "close-menu" }));
    expect(shownList()).toBeNull();
  });
});

describe("the skim list", () => {
  it("skims at the rate selected while a seek key's held, the slowest to begin with", () => {
    render(slide());
    press("skim-list");
    expect(shownList()).toBe("skim: 1.5");
    press("seek-backwards");
    press("previous");
    release("seek-backwards");
    expect(whatsDone()).toEqual(["seek -1.5", "seek -2", "stop"]);
  });

  it("goes back to the jump list if that's still held", () => {
    render(slide());
    press("jump-list");
    press("skim-list");
    expect(shownList()).toBe("skim: 1.5");
    release("skim-list");
    expect(shownList()).toBe("jump: 5s");
  });

  it("isn't shown for a video too short to skim", () => {
    rates = [];
    render(slide());
    press("jump-list");
    press("skim-list");
    expect(shownList()).toBe("jump: 5s");
  });
});

describe("a stick that seeks", () => {
  it("skips when it's flicked", () => {
    render(slide());
    stick(-0.8);
    wait(249);
    stick(0);
    expect(whatsDone()).toEqual(["skip backwards"]);
  });

  it("seeks once it's been held for 0.25s, faster the further it's pushed", () => {
    render(slide());
    stick(0.3);
    wait(250);
    stick(1);
    stick(-1);
    stick(0);
    expect(whatsDone()).toEqual(["seek 1.5", "seek 10", "seek -10", "stop"]);
  });

  it("is a seek key while a list's open, until it's let go of", () => {
    render(slide());
    press("jump-list");
    stick(0.4);
    expect(whatsDone()).toEqual([]);
    stick(0.6);
    stick(0.9);
    expect(whatsDone()).toEqual(["jump 5s forwards"]);
    stick(0.2);
    stick(0.6);
    expect(whatsDone()).toEqual(["jump 5s forwards"]);
    wait(400);
    release("jump-list");
    stick(0.9);
    wait(1000);
    expect(whatsDone()).toEqual([]);
    stick(0);
    stick(0.9);
    wait(250);
    expect(whatsDone()).toEqual(["seek 10"]);
  });
});

describe("a stick or d-pad for jumping", () => {
  it("opens the jump list and jumps straight away sideways, or chooses up and down, closing 2s after it's let go of", () => {
    render(slide());
    jumpStick("right");
    expect(whatsDone()).toEqual(["jump 5s forwards"]);
    jumpStick("right", false);
    wait(1500);
    jumpStick("up");
    expect(shownList()).toBe("jump: 30s");
    jumpStick("up", false);
    wait(1999);
    expect(shownList()).toBe("jump: 30s");
    wait(1);
    expect(shownList()).toBeNull();
  });

  it("does nothing while something's seeking, or a thumbnail panel's open", () => {
    render(slide());
    press("seek-forwards");
    jumpStick("up");
    expect(shownList()).toBeNull();
    release("seek-forwards");
    useGlobalState.getState().set("thumbnailPanel", { kind: "timeline" });
    jumpStick("up");
    expect(shownList()).toBeNull();
  });
});

it("plays and pauses with play/pause", () => {
  render(slide());
  press("play-pause");
  expect(whatsDone()).toEqual(["pause"]);
});

it("stops and closes its list when its slide stops being current", () => {
  const { rerender } = render(slide());
  press("jump-list");
  stick(0);
  rerender(slide("scene:1", false));
  expect(shownList()).toBeNull();
  press("seek-forwards");
  wait(300);
  expect(whatsDone()).toEqual([]);
});
