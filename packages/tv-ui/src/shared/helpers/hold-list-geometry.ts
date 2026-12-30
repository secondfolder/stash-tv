import { clamp } from "../../helpers";
import type { JumpDirection } from "./jump-options";
import type { Point } from "../../base/viewport-rotation";

/**
 * The shape of the list opened by holding the video: a stack of rows going up from where it was held (or down, where
 * there isn't room), with the skip buttons the other way and a close button past them. Used both to draw it and to tell
 * what a pointer's over.
 *
 * @see docs/video-player.md § "The hold list"
 */

export type HoldListLayout = {
  /** Which way the rows go from the first, which is where the video was held */
  goes: "up" | "down";
  /** The middle of the first row, from the slide's top left */
  first: Point;
  /** Where the labels are centred: over the first row's middle, but kept on the slide */
  labelsX: number;
  rowHeight: number;
  rowCount: number;
  /** How far the middle of the skip buttons is from the first row, away from the others: as far as the next row is */
  skipDistance: number;
  /** How much bigger than usual it all is: with the page scaled down for the guide, about as much as that's smaller */
  scale: number;
  /** How far left and right of where it was held points that way */
  reach: { backwards: number; forwards: number };
};

/** What a point's over: a row (and which way it's to the side of the middle, if any), or one of the buttons */
export type HoldListHit =
  | { on: "row"; index: number; direction: JumpDirection | null }
  | { on: "skip"; direction: JumpDirection }
  | { on: "close" };

const fullRowHeight = 40;
/** Rows get shorter to fit, but no shorter than a finger can tell apart */
const shortestRowHeight = 26;
/** How far each skip button is from the middle */
export const skipButtonOffset = 28;
/** How far the close button is past the skip buttons */
export const closeButtonDistance = 48;
/** Half the size of the buttons, as they're pressed */
const buttonReach = 24;
const edgeMargin = 12;
/** How far to the side points that way, and how far back towards the middle no longer does */
const sideReach = 12;
const sideReleaseShare = 0.6;
/** How far a press on a jump is swiped to the side to jump that way */
const swipeDistance = 20;
/** Half the room a row's label and what's beside it take */
const labelHalfWidth = 64;
/** How far from the middle a jump can be tapped: a marker's name can be this wide */
const rowReach = 100;

/**
 * How much bigger to show a list of so many rows, towards `wanted`: no more than leaves them room without getting any
 * shorter for their size than they can be.
 */
export function holdListScale(point: Point, slide: { height: number }, rowCount: number, wanted: number): number {
  const room = Math.max(point.y, slide.height - point.y) - edgeMargin;
  return clamp(1, room / ((rowCount - 0.5) * shortestRowHeight), Math.max(1, wanted));
}

/**
 * Where the list's rows go for a video held at `point` on a slide of this size. Upwards if they fit, so further up is
 * more, as in the other lists; otherwise down if they fit there, or whichever has more room. Given the `previous` list
 * its options are taking the place of, it goes the same way and is the same `scale`, with the skip buttons where they were
 * and rows no taller.
 */
export function holdListLayout(
  point: Point,
  slide: { width: number; height: number },
  rowCount: number,
  { previous, scale = previous?.scale ?? 1 }: { previous?: HoldListLayout; scale?: number } = {},
): HoldListLayout {
  const fullHeight = fullRowHeight * scale;
  const halfWidth = labelHalfWidth * scale;
  const above = point.y - edgeMargin;
  const below = slide.height - point.y - edgeMargin;
  const fits = (rowsRoom: number, skipsRoom: number) =>
    rowsRoom >= (rowCount - 0.5) * fullHeight && skipsRoom >= 1.5 * fullHeight;
  const goes =
    previous?.goes ?? (fits(above, below) ? "up" : fits(below, above) ? "down" : above >= below ? "up" : "down");

  const rowHeight = clamp(
    shortestRowHeight * scale,
    (goes === "up" ? above : below) / (rowCount - 0.5),
    previous?.rowHeight ?? fullHeight,
  );
  // Held near an edge there's less room to point past it
  const reachTo = (room: number) => Math.min(sideReach * scale, Math.max(8, room / 2));
  return {
    goes,
    first: point,
    labelsX: clamp(halfWidth, point.x, Math.max(halfWidth, slide.width - halfWidth)),
    rowHeight,
    rowCount,
    scale,
    skipDistance: previous?.skipDistance ?? rowHeight,
    reach: { backwards: reachTo(point.x), forwards: reachTo(slide.width - point.x) },
  };
}

/**
 * The options there's room to list with the first where the video's held, so it can stay there: all of them, or on a
 * slide too short (a phone on its side) as many as fit, spread evenly and always with the first and last. `goes` is
 * which way they have to go, if it's settled already.
 */
export function optionsThatFit<Option>(
  options: readonly Option[],
  point: Point,
  slide: { height: number },
  { goes, scale = 1 }: { goes?: HoldListLayout["goes"]; scale?: number } = {},
): readonly Option[] {
  const above = point.y;
  const below = slide.height - point.y;
  const room = (goes === "up" ? above : goes === "down" ? below : Math.max(above, below)) - edgeMargin;
  const count = Math.max(2, Math.floor(room / (shortestRowHeight * scale) + 0.5));
  if (options.length <= count) return options;
  return Array.from({ length: count }, (_, index) => options[Math.round((index * (options.length - 1)) / (count - 1))]);
}

/** The middle of a row, by its index from where the video was held, from the top of the slide */
export function rowY({ first, goes, rowHeight }: HoldListLayout, index: number): number {
  return first.y + (goes === "up" ? -1 : 1) * index * rowHeight;
}

/** The middle of the skip buttons (or of something `past` them), from the top of the slide */
export function skipButtonsY({ first, goes, skipDistance }: HoldListLayout, past = 0): number {
  return first.y + (goes === "up" ? 1 : -1) * (skipDistance + past);
}

/** How far a point is from the first row, along the way the others go */
const alongRows = ({ first, goes }: HoldListLayout, y: number) => (goes === "up" ? first.y - y : y - first.y);

const sideOf = (across: number): JumpDirection => (across >= 0 ? "forwards" : "backwards");

/**
 * What a pointer sliding along the list as it's held is on. There's always something: past the last row is still the
 * last, and towards the skip buttons is whichever's nearer. `previous` is what it was on, so a pointer resting on the
 * edge of pointing to a side doesn't flicker.
 */
export function slideHit(layout: HoldListLayout, { x, y }: Point, previous: HoldListHit | null): HoldListHit {
  const along = alongRows(layout, y);
  if (along < -layout.skipDistance / 2) return { on: "skip", direction: sideOf(x - layout.labelsX) };
  const across = x - layout.first.x;
  const side = sideOf(across);
  const wasThatWay = previous?.on === "row" && previous.direction === side;
  const pointsThatWay = Math.abs(across) >= layout.reach[side] * (wasThatWay ? sideReleaseShare : 1);
  return {
    on: "row",
    index: clamp(0, Math.round(along / layout.rowHeight), layout.rowCount - 1),
    direction: pointsThatWay ? side : null,
  };
}

/** What a tap on the list left open is on, or null if it's outside it */
export function tapHit(layout: HoldListLayout, { x, y }: Point): HoldListHit | null {
  const across = x - layout.labelsX;
  const along = alongRows(layout, y);
  // The first row's half of the space between them is its own
  const { scale } = layout;
  const onSkips = along < -layout.skipDistance / 2 && along >= -layout.skipDistance - buttonReach * scale;
  if (onSkips && Math.abs(across) <= (skipButtonOffset + buttonReach) * scale) {
    return { on: "skip", direction: sideOf(across) };
  }
  if (Math.hypot(across, y - skipButtonsY(layout, closeButtonDistance * scale)) <= buttonReach * scale)
    return { on: "close" };
  const index = Math.round(along / layout.rowHeight);
  if (Math.abs(across) > rowReach * scale || index < 0 || index >= layout.rowCount) return null;
  return { on: "row", index, direction: null };
}

/**
 * What a press on the list left open, from `start`, has got to. It's as a tap there would be, until it's swiped to a
 * side: then it's still on its row, however far across, and points that way. `previous` is what it was on.
 */
export function pressHit(
  layout: HoldListLayout,
  start: Point,
  point: Point,
  previous: HoldListHit | null,
): HoldListHit | null {
  const onRow = previous?.on === "row" ? previous : null;
  const across = point.x - start.x;
  const side = sideOf(across);
  const swiped = Math.abs(across) >= swipeDistance * layout.scale * (onRow?.direction === side ? sideReleaseShare : 1);
  if (!swiped || tapHit(layout, start)?.on !== "row") return tapHit(layout, point);
  // A swipe's rarely level, so it keeps to its row until it's well off it
  if (onRow && Math.abs(point.y - rowY(layout, onRow.index)) <= layout.rowHeight) return { ...onRow, direction: side };
  const hit = tapHit(layout, { x: layout.labelsX, y: point.y });
  return hit?.on === "row" ? { ...hit, direction: side } : null;
}
