import { useMemo } from "react";
import { useWindowSize } from "../../shared/hooks/useWindowSize";
import type { PageFrame } from "../../shared/hooks/useViewportRotate";
import { useSafeInsets } from "../../shared/hooks/useSafeInsets";
import { isSideways, type Point, type Rotation } from "../../base/viewport-rotation";
import { clamp } from "../../shared/helpers";
import type { SafeInsets } from "../../shared/hooks/useSafeInsets";
import { type GuideLayout, useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";

type PageSize = { width: number; height: number };

/** Room above the app for the guide's navigation */
export const NAVIGATION_HEIGHT = 56;
/** How high a note is where they're shown one at a time below the app: more in a step with a long one */
const oneNoteHeight = ({ longNotes }: GuideLayout) => (longNotes ? 168 : 132);
/** Between that and the app */
const ONE_NOTE_GAP = 12;
/** Room for the row above the app, if the page has one */
const ROW_HEIGHT = 44;
/** Room for the steps' buttons, on two lines, and the one to show a gesture again, below the app with one note at a time */
const STEPS_HEIGHT = 86;
/** ...of which this is the steps' buttons and the gap above them, as `GuideOverlay.css` has them */
const STEP_BUTTONS_HEIGHT = 56;
/** Room for notes, at the smallest text size: on each side of the app, all on one side of it, and below it */
const SIDE_WIDTH = 230;
const ONE_SIDE_WIDTH = 290;
const BELOW_HEIGHT = 134;
/** Between the app and the notes beside or below it, and between either and the screen's edge */
export const NOTES_GAP = 30;
const EDGE_GAP = 16;
/** Between notes next to each other below the app */
export const COLUMN_GAP = 20;
/** Notes' widths, at the smallest text size. Lines much longer than this are harder to read */
const NOTE_WIDTH = 184;
const MAX_NOTE_WIDTH = 250;
/** The notes' text size (px): bigger on a big screen, which has room for it and is seen from further away */
const TEXT_SIZE = { min: 15, max: 22, perPageSize: 0.0057 };
/** A page narrower or shorter than this would leave too little of itself for the app, or for its notes, with them all shown */
const ONE_NOTE_BELOW = { width: 920, height: 500 };
/** Room to the right of the app for one note at a time there, by the page's width, and how high that is at least */
const ONE_NOTE_SIDE = { min: 250, max: 340, perPageWidth: 0.32, height: 320 };

/** Whether notes are shown one at a time, rather than all of them around the app: on a phone, or an upright tablet */
export const showsOneNote = ({ width, height }: PageSize) =>
  width < ONE_NOTE_BELOW.width || height < ONE_NOTE_BELOW.height;

/** Whether one note at a time goes to the right of the app, rather than below it: on a phone held sideways */
export const isNoteAtSide = (page: PageSize) => showsOneNote(page) && page.height < page.width;

/** The size of the notes' text, by the size of the screen */
export const guideTextSize = ({ width, height }: PageSize) =>
  clamp(TEXT_SIZE.min, (width + height) * TEXT_SIZE.perPageSize, TEXT_SIZE.max);

/** How much bigger than its smallest the text is, and what's sized to fit it */
const textScale = (page: PageSize) => guideTextSize(page) / TEXT_SIZE.min;

/** The size the page is laid out at, before it's turned */
export function usePageSize(rotation: Rotation): PageSize {
  const { width, height } = useWindowSize();
  // The window's own size is swapped by useViewportRotate() once it's turned a quarter turn, but not on the first render
  const portraitScreen = window.matchMedia("(orientation: portrait)").matches;
  const tall = portraitScreen !== isSideways(rotation);
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  return useMemo(() => (tall ? { width: short, height: long } : { width: long, height: short }), [tall, short, long]);
}

/** The whole screen, as without a frame, which the app grows back to as the guide closes */
const FULL_SCREEN: PageFrame = { scale: 1, x: 0, y: 0 };

/** What's between the navigation and the screen's bottom edge */
const spaceUnderNavigation = ({ height }: PageSize, insets: SafeInsets) => {
  const top = insets.top + NAVIGATION_HEIGHT;
  return { top, height: height - top - insets.bottom - EDGE_GAP };
};

/** Where the app goes on the screen to leave room for the guide around it */
export function guideFrame(page: PageSize, layout: GuideLayout, insets: SafeInsets, leftHanded: boolean): PageFrame {
  const { width, height } = page;
  /** The offset, from the middle, that puts the app's top at `top` */
  const offsetForTop = (top: number, scale: number) => top - (height * (1 - scale)) / 2;
  const underNavigation = insets.top + NAVIGATION_HEIGHT;
  if (layout.notes === "list" && !showsOneNote(page)) {
    // Out of the list's way, but big enough to see what a shortcut does
    const edge = EDGE_GAP + (leftHanded ? insets.right : insets.left);
    const scale = Math.min(0.45, (height - underNavigation - insets.bottom - EDGE_GAP) / height);
    const offset = (width * (1 - scale)) / 2 - edge;
    return { scale, x: leftHanded ? offset : -offset, y: NAVIGATION_HEIGHT / 2 - 4 };
  }
  if (isNoteAtSide(page)) {
    const { top, height: room } = spaceUnderNavigation(page, insets);
    const edge = insets.left + EDGE_GAP;
    const noteRoom =
      clamp(ONE_NOTE_SIDE.min, width * ONE_NOTE_SIDE.perPageWidth, ONE_NOTE_SIDE.max) + insets.right + EDGE_GAP;
    const scale = Math.min(0.75, room / height, (width - edge - noteRoom) / width);
    return {
      scale,
      x: edge - (width * (1 - scale)) / 2,
      y: top + room / 2 - height / 2,
      hidden: layout.notes === "list",
    };
  }
  if (showsOneNote(page)) {
    // Right under the navigation, leaving the rest for the note, and the steps' buttons
    const below = insets.bottom + oneNoteHeight(layout) + ONE_NOTE_GAP + (layout.row === "steps" ? STEPS_HEIGHT : 0);
    const scale = Math.min(0.75, (height - underNavigation - below) / height);
    // There's no room for a list as well, so it has the whole screen, and the app fades where it is
    return { scale, x: 0, y: offsetForTop(underNavigation + 4, scale), hidden: layout.notes === "list" };
  }

  const text = textScale(page);
  const top = underNavigation + (layout.row ? ROW_HEIGHT * text : 0);
  if (layout.notes === "below") {
    const scale = Math.min(
      0.75,
      (height - top - insets.bottom - BELOW_HEIGHT * text) / height,
      (width - 2 * EDGE_GAP) / width,
    );
    return { scale, x: 0, y: offsetForTop(top, scale) };
  }
  const heightScale = (height - top - insets.bottom - EDGE_GAP) / height;
  // In the middle of what's under the navigation, or lower if the row above it needs that
  const centred = (scale: number) => Math.max(NAVIGATION_HEIGHT / 2 - 4, offsetForTop(top, scale));
  if (layout.notes === "buttons-side") {
    // Against the other edge of the screen
    const edge = EDGE_GAP + (leftHanded ? insets.right : insets.left);
    const scale = Math.min(0.75, heightScale, (width - edge - ONE_SIDE_WIDTH * text) / width);
    const offset = (width * (1 - scale)) / 2 - edge;
    return { scale, x: leftHanded ? offset : -offset, y: centred(scale) };
  }
  const scale = Math.min(0.72, heightScale, (width - 2 * SIDE_WIDTH * text) / width);
  return { scale, x: 0, y: centred(scale) };
}

/** Where the app's shown while the guide's open (or `closing`), or null while it isn't */
export function useGuideFrame(rotation: Rotation, open: boolean, closing = false): PageFrame | null {
  const page = usePageSize(rotation);
  const insets = useSafeInsets();
  const layout = useGlobalState((state) => state.guideLayout);
  const leftHanded = useTvConfig((state) => !!state.leftHandedUi);
  return useMemo(() => {
    if (!open) return null;
    return closing ? FULL_SCREEN : guideFrame(page, layout, insets, leftHanded);
  }, [open, closing, page, layout, insets, leftHanded]);
}

/**
 * Where the space for the note is, with one at a time, in the middle of which it goes: under the app and any steps'
 * buttons, or to the right of the app, with those buttons in it, level with the app and as high if that's enough
 */
export function oneNoteBox(
  page: PageSize,
  frame: PageFrame,
  { row }: GuideLayout,
  insets: SafeInsets,
): React.CSSProperties {
  const corner = pageToGuide(frame, { x: page.width, y: page.height }, page);
  if (isNoteAtSide(page)) {
    const space = spaceUnderNavigation(page, insets);
    const height = Math.min(space.height, Math.max(page.height * frame.scale, ONE_NOTE_SIDE.height));
    return {
      top: space.top + (space.height - height) / 2,
      height,
      left: corner.x + EDGE_GAP,
      right: insets.right + EDGE_GAP / 2,
    };
  }
  return { top: corner.y + (row === "steps" ? STEP_BUTTONS_HEIGHT : 0), bottom: insets.bottom + 8, left: 4, right: 4 };
}

/**
 * Where a list goes that's shown in place of notes: beside the app, or in its place on a phone. It goes right up
 * to the screen's edge, for its scroll bar to be there, with `--list-gap` for it to leave inside, before the bar.
 */
export function listBox(
  page: PageSize,
  frame: PageFrame,
  insets: SafeInsets,
  leftHanded: boolean,
): React.CSSProperties & { "--list-gap": string } {
  const bottom = insets.bottom + EDGE_GAP;
  const left = insets.left + EDGE_GAP;
  const atEdge = { right: 0, "--list-gap": `${insets.right + EDGE_GAP}px` };
  const top = insets.top + NAVIGATION_HEIGHT + EDGE_GAP;
  if (showsOneNote(page)) return { top, bottom, left, ...atEdge };
  return leftHanded
    ? {
        // Up to near the app instead
        top,
        bottom,
        left,
        right: page.width - pageToGuide(frame, { x: 0, y: 0 }, page).x + NOTES_GAP - EDGE_GAP,
        "--list-gap": `${EDGE_GAP}px`,
      }
    : { top, bottom, ...atEdge, left: pageToGuide(frame, { x: page.width, y: 0 }, page).x + NOTES_GAP };
}

/** How wide notes can be with all `count` of them shown around the app */
export function noteWidth(page: PageSize, frame: PageFrame, { notes }: GuideLayout, count: number): number {
  const max = MAX_NOTE_WIDTH * textScale(page);
  if (notes === "below") return Math.min(max, (page.width - 2 * EDGE_GAP - (count - 1) * COLUMN_GAP) / count);
  const beside = (page.width * (1 - frame.scale)) / 2 + Math.abs(frame.x) - NOTES_GAP - EDGE_GAP;
  return Math.min(notes === "both-sides" ? NOTE_WIDTH * 1.25 * textScale(page) : max, beside);
}

/**
 * The frame the app's in right now, on its way to another: `useViewportRotate()` transitions the properties it's set
 * with. `frame`, where it's going, where they aren't set.
 */
export function currentFrame(frame: PageFrame): PageFrame {
  const style = getComputedStyle(document.documentElement);
  const [scale, x, y] = ["--page-scale", "--page-offset-x", "--page-offset-y"].map((name) =>
    parseFloat(style.getPropertyValue(name)),
  );
  return scale && !Number.isNaN(x + y) ? { scale, x, y } : frame;
}

/** Where a point on the page (as getBoundingClientRect() gives it) is on the guide's layer, which fills the screen */
export function pageToGuide(frame: PageFrame, { x, y }: Point, page: PageSize): Point {
  return {
    x: page.width / 2 + frame.x + (x - page.width / 2) * frame.scale,
    y: page.height / 2 + frame.y + (y - page.height / 2) * frame.scale,
  };
}
