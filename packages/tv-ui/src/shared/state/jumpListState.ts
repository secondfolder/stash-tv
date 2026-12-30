import { create } from "zustand";
import type { JumpDirection, JumpOption } from "../helpers/jump-options";
import type { HoldListHit, HoldListLayout } from "../helpers/hold-list-geometry";

/**
 * The list of jumps, skim rates or speeds that's open, if any: `jump` and `skim` while their key's held, `speed` while a
 * seek key's held and its speed's being changed. A gamepad can leave `jump` open too (`leftOpen`), and double tapping the
 * jump list's key keeps `jump` and `skim` open (`keptOpen`).
 *
 * @see docs/video-player.md § "The jump and skim lists"
 */
export type JumpList = {
  mediaItemId: string;
  /** The option selected, by its index, or one past the last for the close button of a list that's kept open */
  selected: number;
  /** The way of the seek key held down, if one is */
  heldDirection: JumpDirection | null;
  /** Opened by a gamepad's stick or d-pad for jumping, so it stays for a moment after that's let go of */
  leftOpen: boolean;
  /** Kept open until it's closed, with a button for that after its options */
  keptOpen: boolean;
} & ({ kind: "jump"; jumps: readonly JumpOption[] } | { kind: "skim" | "speed"; rates: readonly number[] });

/** How many options a list has, not counting its close button */
export const optionCount = (list: JumpList) => (list.kind === "jump" ? list.jumps : list.rates).length;

/** Whether a list's close button is what's selected */
export const isCloseSelected = (list: JumpList) => list.keptOpen && list.selected === optionCount(list);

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
} & (
  | { kind: "speeds"; rates: readonly number[] }
  | {
      kind: "jumps";
      jumps: readonly JumpOption[];
      /** Which way tapping one jumps */
      direction: JumpDirection;
    }
);

/**
 * The lists open on the current slide's video, if any. Kept apart from the slide's own state as they change with every
 * move of the pointer, which mustn't re-render the slide.
 */
export const useJumpListState = create<{ list: JumpList | null; holdList: HoldList | null }>()(() => ({
  list: null,
  holdList: null,
}));

/** Whether there's a list open on the video for Escape, or B on a gamepad, to close */
export function isListOpen(): boolean {
  const { holdList, list } = useJumpListState.getState();
  return holdList !== null || Boolean(list?.leftOpen || list?.keptOpen);
}
