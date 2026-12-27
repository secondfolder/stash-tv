import { useEffect } from "react";
import { create } from "zustand";
import type { Point } from "../helpers/viewport-rotation";

/** The list opened by holding the video, worked without a pointer. Points are on the page */
export type HoldListDemo = {
  /** Opens it, without what's then pointed at playing the video */
  open(point: Point): void;
  pointAt(point: Point): void;
  release(): void;
  /** Whether it's been left open, to tap */
  isResting(): boolean;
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

/**
 * How the guide shows the current slide's gestures, with the slide's own UI: null where there's none to show.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export const useGestureDemos = create<{ holdList: HoldListDemo | null, timeline: TimelineDemo | null }>(() => ({
  holdList: null,
  timeline: null,
}));

/** Offers the guide one of the current slide's gestures. `demo` must be memoized */
export function useOfferGestureDemo<Kind extends "holdList" | "timeline">(
  kind: Kind,
  demo: ReturnType<typeof useGestureDemos.getState>[Kind],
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
