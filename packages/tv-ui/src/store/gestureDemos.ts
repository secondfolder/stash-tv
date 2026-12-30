import { useEffect } from "react";
import { create } from "zustand";
import type { JumpDirection } from "../helpers/jump-options";
import type { Point } from "../helpers/viewport-rotation";

/** The slide's video, for the lists' demonstrations to play and jump through */
export type VideoDemo = {
  /** Remembers how the video is, to go back to at the `end()`. False if it hasn't loaded yet */
  begin(): boolean;
  /** How far through what's played of the video it is, as a fraction */
  position(): number;
  end(): void;
};

/** The list opened by holding the video, worked without a pointer. Points are on the page */
export type HoldListDemo = {
  /** Opens it. With `still`, what's then pointed at doesn't play the video */
  open(point: Point, options: { still: boolean }): void;
  pointAt(point: Point): void;
  release(): void;
  /** Whether it's been left open, to tap */
  isResting(): boolean;
  close(): void;
};

/** The lists opened by holding the jump and skim lists' keys, worked without a keyboard */
export type JumpListDemo = {
  /** Opens one, or shows it in place of the other. False if the video has nothing for it */
  open(kind: "jump" | "skim"): boolean;
  /** Moves up (-1) or down the list */
  choose(step: 1 | -1): void;
  /** Holds a seek key, jumping or skimming with what's chosen (unless `still`), or with null lets go of it */
  use(direction: JumpDirection | null, options?: { still: boolean }): void;
  /** Closes it, unless the user has one of their own open by now */
  close(): void;
};

/** The progress bar and the timeline frames, worked without a pointer */
export type TimelineDemo = {
  hasFrames: boolean;
  /** How far up the progress bar has to be pulled for a strip of frames */
  stripHeight(): number;
  /** Pauses the video and remembers where it was, to go back to at the `end()`. False if it hasn't loaded yet */
  begin(): boolean;
  /** How far through the video it is, as a fraction */
  position(): number;
  scrubTo(position: number): void;
  /** Pulls the frames `height` px up out of the bar, as dragging up from it does, until `letGo()` */
  pull(height: number): void;
  letGo(): void;
  show(): void;
  hide(): void;
  /** Goes to one of the frames, leaving them open, as tapping it does */
  pick(index: number): void;
  isOpen(): boolean;
  /** Puts everything back at once, or with `leaveOpen` leaves the frames as they are for the user, who's started using them */
  end(options?: { leaveOpen?: boolean }): void;
};

/** The feed overview, pulled out without a pointer. Points are on the page */
export type OverviewDemo = {
  /** The middle of the handle it's pulled out by */
  handle(): Point;
  /** How far into the screen it has to be pulled for its first column, and which way (-1 for left) */
  firstColumn(): { distance: number, inwards: 1 | -1 };
  /** Pulls it `distance` px out from the screen's edge, as dragging the handle does, until `letGo()` */
  pull(distance: number): void;
  /** Leaves it open at the nearest column */
  letGo(): void;
  /** Lets go without opening it, if it's being pulled */
  cancel(): void;
};

/** What the app offers to demonstrate: the current slide's gestures, and the feed overview */
export type GestureDemos = {
  video: VideoDemo | null,
  holdList: HoldListDemo | null,
  jumpList: JumpListDemo | null,
  timeline: TimelineDemo | null,
  overview: OverviewDemo | null,
};

/**
 * How the guide shows gestures, with the app's own UI: null where there's none to show.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export const useGestureDemos = create<GestureDemos>(() => ({
  video: null,
  holdList: null,
  jumpList: null,
  timeline: null,
  overview: null,
}));

/** Offers the guide one of the gestures. `demo` must be memoized */
export function useOfferGestureDemo<Kind extends keyof GestureDemos>(
  kind: Kind,
  demo: GestureDemos[Kind],
) {
  useEffect(() => {
    if (!demo) return;
    useGestureDemos.setState({ [kind]: demo });
    return () => {
      // The next slide may have offered its own by now
      if (useGestureDemos.getState()[kind] === demo) useGestureDemos.setState({ [kind]: null });
    };
  }, [kind, demo]);
}
