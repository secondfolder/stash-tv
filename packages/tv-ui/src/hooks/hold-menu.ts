import { useEffect } from "react";
import type { Point } from "../helpers/viewport-rotation";
import { useGlobalState } from "../store/globalState";
import { useJumpMenuState } from "../store/jumpMenuState";

/**
 * A menu opened by holding the video, as `useGestureControls()` works it: the pie (`useJumpMenu()`) or the list
 * (`useHoldList()`). It can be left open when it's let go of ("resting"), to be tapped. Points are on the page.
 *
 * @see docs/video-player.md § "Gestures"
 */
export type HoldMenu = {
  /** Whether it's been left open */
  isResting(): boolean;
  open(point: Point): void;
  /** Point at whatever's at a point, while it's held */
  pointAt(point: Point): void;
  /**
   * What's at a point on the menu left open: an option to tap, somewhere a drag does `more` than a tap, as a hold would,
   * without waiting for one, or null for anywhere else, where a press only closes it
   */
  whatsAt(point: Point): "option" | "more" | null;
  /** Press on an option of the menu left open, highlighting it */
  press(point: Point): void;
  /** Highlight an option of the menu left open, or its close button if pressing there would close it */
  highlight(point: Point, options: { canClose: boolean }): void;
  /** Let go of it, doing whatever's pointed at */
  release(): void;
  /** Leave it open, with nothing pointed at */
  rest(): void;
  close(options?: { endSeek?: boolean }): void;
};

/** Closes a menu along with the slide it was opened on, or when a thumbnail panel or the keyboard's list takes its place */
export function useMenuClosing(menu: Pick<HoldMenu, "close">, isCurrentVideo: boolean) {
  // It belongs to the slide it was opened on, whose seek ends with it (see useSeeking)
  useEffect(() => {
    if (!isCurrentVideo) menu.close({ endSeek: false });
  }, [isCurrentVideo]);
  useEffect(() => () => menu.close({ endSeek: false }), []);

  const thumbnailPanelOpen = useGlobalState((state) => state.thumbnailPanel !== null);
  useEffect(() => {
    if (thumbnailPanelOpen) menu.close();
  }, [thumbnailPanelOpen]);

  // Subscribed to rather than read, so opening the list doesn't re-render the slide
  useEffect(() => {
    if (!isCurrentVideo) return;
    return useJumpMenuState.subscribe(({ list }, previous) => {
      if (list && !previous.list) menu.close();
    });
  }, [isCurrentVideo]);
}
