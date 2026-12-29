import { useMemo } from "react";
import { useWindowSize } from "../../hooks/useWindowSize";
import type { PageFrame } from "../../hooks/useViewportRotate";
import { useSafeInsets } from "../../hooks/useSafeInsets";
import { isSideways, type Point, type Rotation } from "../../helpers/viewport-rotation";

type PageSize = { width: number, height: number };

/** Room above the app for the guide's navigation */
export const NAVIGATION_HEIGHT = 56;
/** Room below the app for a note, where they're shown one at a time */
const NOTE_HEIGHT = 144;
/** Room on each side of the app for the notes, where they're all shown beside it */
const SIDE_WIDTH = 230;
/** An upright page narrower than this would leave too little of itself for the app with notes on both sides */
const ONE_NOTE_MAX_WIDTH = 920;

/** Whether notes are shown one at a time, below the app, rather than all of them beside it: on an upright phone or tablet */
export const showsOneNote = (page: PageSize) => page.width < ONE_NOTE_MAX_WIDTH && page.height > page.width;

/** The size the page is laid out at, before it's turned */
export function usePageSize(rotation: Rotation): PageSize {
  const { width, height } = useWindowSize();
  // The window's own size is swapped by useViewportRotate() once it's turned a quarter turn, but not on the first render
  const portraitScreen = window.matchMedia("(orientation: portrait)").matches;
  const tall = portraitScreen !== isSideways(rotation);
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  return useMemo(() => tall ? { width: short, height: long } : { width: long, height: short }, [tall, short, long]);
}

/** The whole screen, as without a frame, which the app grows back to as the guide closes */
const FULL_SCREEN: PageFrame = { scale: 1, x: 0, y: 0 };

/** Where the app's shown while the guide's open (or `closing`), or null while it isn't */
export function useGuideFrame(rotation: Rotation, open: boolean, closing = false): PageFrame | null {
  const page = usePageSize(rotation);
  const { top: insetTop, bottom: insetBottom } = useSafeInsets();
  return useMemo(() => {
    if (!open) return null;
    if (closing) return FULL_SCREEN;
    const { width, height } = page;
    if (showsOneNote(page)) {
      // Right under the navigation, leaving the rest for the note
      const scale = Math.min(0.75, (height - insetTop - insetBottom - NAVIGATION_HEIGHT - NOTE_HEIGHT) / height);
      return { scale, x: 0, y: -height * (1 - scale) / 2 + insetTop + NAVIGATION_HEIGHT + 4 };
    }
    const scale = Math.min(0.72, (height - NAVIGATION_HEIGHT - 16) / height, (width - 2 * SIDE_WIDTH) / width);
    return { scale, x: 0, y: NAVIGATION_HEIGHT / 2 - 4 };
  }, [open, closing, page, insetTop, insetBottom]);
}

/** Where a point on the page (as getBoundingClientRect() gives it) is on the guide's layer, which fills the screen */
export function pageToGuide(frame: PageFrame, { x, y }: Point, page: PageSize): Point {
  return {
    x: page.width / 2 + frame.x + (x - page.width / 2) * frame.scale,
    y: page.height / 2 + frame.y + (y - page.height / 2) * frame.scale,
  };
}
