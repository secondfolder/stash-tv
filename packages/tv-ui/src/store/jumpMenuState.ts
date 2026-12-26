import { create } from "zustand";
import type { JumpDirection, JumpOption } from "../helpers/jump-options";
import type { HoldListHit, HoldListLayout } from "../helpers/hold-list-geometry";
import type { PieGeometry, PieHit } from "../helpers/jump-menu-geometry";
import type { Point } from "../helpers/viewport-rotation";

/**
 * The jump menu (the pie) that's open, if any. Kept apart from the slide's own state as it changes with every move of
 * the pointer, which mustn't re-render the slide.
 *
 * @see docs/video-player.md § "The jump menu"
 */
export type JumpPie = {
  /** The media item whose slide it's open on */
  mediaItemId: string;
  /** Its middle, from the slide's top left */
  centre: Point;
  jumps: readonly JumpOption[];
  rates: readonly number[];
  geometry: PieGeometry;
  /** Left open after a jump, with only the jumps showing, until it's used again or closed */
  resting: boolean;
  /** Whether it's been left open since it was opened, so has a button to close it in its middle */
  hasClose: boolean;
  /** Where the pointer (or a gamepad's stick) is from its middle */
  pointer: Point;
  /** What that's over, or null while nothing's pointing at it */
  hit: PieHit | null;
};

/**
 * The list of jumps, skim rates or speeds that's open, if any: `jump` and `skim` while their key's held, `speed` while a
 * seek key's held and its speed's being changed. A gamepad can leave `jump` open too (`leftOpen`).
 *
 * @see docs/video-player.md § "The jump and skim lists"
 */
export type JumpList = {
  mediaItemId: string;
  selected: number;
  /** The way of the seek key held down, if one is */
  heldDirection: JumpDirection | null;
  /** Opened by a gamepad's stick or d-pad for jumping, so it stays for a moment after that's let go of */
  leftOpen: boolean;
} & ({ kind: "jump", jumps: readonly JumpOption[] } | { kind: "skim" | "speed", rates: readonly number[] });

/**
 * The list opened by holding the video, if it's open: of speeds while it's held, or of jumps, left open to tap
 *
 * @see docs/video-player.md § "The hold list"
 */
export type HoldList = {
  mediaItemId: string;
  layout: HoldListLayout;
  /** What's pointed at, or null while nothing is */
  hit: HoldListHit | null;
} & ({ kind: "speeds", rates: readonly number[] } | {
  kind: "jumps",
  jumps: readonly JumpOption[],
  /** Which way tapping one jumps */
  direction: JumpDirection,
});

export const useJumpMenuState = create<{ pie: JumpPie | null, list: JumpList | null, holdList: HoldList | null }>()(
  () => ({ pie: null, list: null, holdList: null }),
);
