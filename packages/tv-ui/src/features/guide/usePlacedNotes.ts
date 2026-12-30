import { useRef } from "react";
import type { PageFrame } from "../../shared/hooks/useViewportRotate";
import type { Point } from "../../base/viewport-rotation";
import type { GuideLayout } from "../../base/globalState";
import { clamp } from "../../shared/helpers";
import { COLUMN_GAP, currentFrame, NAVIGATION_HEIGHT, NOTES_GAP, pageToGuide } from "./guide-frame";
import type { GuideNote } from "./guide-screens";
import { type Box, findShown } from "./guide-targets";
import { useWatched } from "./useWatched";

/** Between one note and the next beside the app, where there's room */
const GAP = 18;
/** Around what's outlined, unless its note says otherwise */
const RING_PAD = 3;
/** Left at the screen's edges */
const EDGE = 12;

export type PlacedNote = {
  title: string;
  /** Whether it applies right now: what it's about is showing, or it's not about anything in particular */
  shown: boolean;
  /** The outline or dot over what it's about, if that's on screen */
  ring: Box | null;
  dot: Point | null;
  /** Around the app: where its text goes, and the line from there */
  onRight: boolean;
  left: number;
  top: number;
  line: string | null;
};

type App = { left: number; right: number; top: number; bottom: number };
type Anchor = { box: Box; point: Point };
/** Where a note goes, beside or below the app */
type Place = Pick<PlacedNote, "onRight" | "left" | "top">;

/**
 * Which notes go on the right: each on the side what it's about is nearest, but evened out between the sides where that
 * doesn't take its line far across the app
 */
function chooseSides(targets: (Box | undefined)[], app: App): boolean[] {
  const width = app.right - app.left;
  const imbalanceCost = 0.3;
  let best: { cost: number; onRight: boolean[] } | null = null;
  // There are only ever a few notes, so try every way
  for (let choice = 0; choice < 2 ** targets.length; choice++) {
    const onRight = targets.map((_, i) => !(choice & (1 << i)));
    const across = targets.map((target, i) =>
      target ? Math.max(0, onRight[i] ? app.right - target.x - target.width : target.x - app.left) / width : 0,
    );
    const right = onRight.filter(Boolean).length;
    const cost =
      across.reduce((sum, distance) => sum + distance, 0) + imbalanceCost * Math.abs(2 * right - targets.length);
    if (!best || cost < best.cost - 0.001) best = { cost, onRight };
  }
  return best!.onRight;
}

/**
 * Where things of these `sizes` start along a line, each where it's wanted, moved apart where they'd overlap and kept
 * between `start` and `end`. They're closer together than `gap` if they wouldn't fit otherwise.
 */
export function spreadOut(wanted: number[], sizes: number[], gap: number, start: number, end: number): number[] {
  const spare = end - start - sizes.reduce((sum, size) => sum + size, 0);
  const between = clamp(0, spare / Math.max(1, sizes.length - 1), gap);
  const starts: number[] = [];
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  let next = start;
  for (const i of order) {
    starts[i] = Math.max(next, wanted[i]);
    next = starts[i] + sizes[i] + between;
  }
  // Back from the end, if they ran past it
  let limit = end;
  for (const i of [...order].reverse()) {
    starts[i] = Math.min(starts[i], limit - sizes[i]);
    limit = starts[i] - between;
  }
  return starts;
}

type Card = { width: number; height: number };

/** Beside the app, level with what each is about */
function placeBeside(
  cards: Card[],
  anchors: (Anchor | null)[],
  app: App,
  side: "both" | "left" | "right",
  pageHeight: number,
): Place[] {
  const sides =
    side === "both"
      ? chooseSides(
          anchors.map((anchor) => anchor?.box),
          app,
        )
      : cards.map(() => side === "right");
  const tops: number[] = [];
  for (const right of [true, false]) {
    const here = cards.map((_, i) => i).filter((i) => sides[i] === right);
    // One that's about nothing in particular goes after the others, or in the middle by itself
    const wanted = here.map((i) => {
      const anchor = anchors[i];
      if (anchor) return anchor.point.y - 10;
      return here.length === 1 ? (app.top + app.bottom - cards[i].height) / 2 : pageHeight;
    });
    spreadOut(
      wanted,
      here.map((i) => cards[i].height),
      GAP,
      NAVIGATION_HEIGHT,
      pageHeight - EDGE,
    ).forEach((top, i) => {
      tops[here[i]] = top;
    });
  }
  return cards.map(({ width }, i) => ({
    onRight: sides[i],
    left: sides[i] ? app.right + NOTES_GAP : app.left - NOTES_GAP - width,
    top: tops[i],
  }));
}

/** In a row below the app, each under what it's about */
function placeBelow(cards: Card[], anchors: (Anchor | null)[], app: App, pageWidth: number): Place[] {
  const wanted = cards.map(({ width }, i) => (anchors[i]?.point.x ?? pageWidth / 2) - width / 2);
  return spreadOut(
    wanted,
    cards.map(({ width }) => width),
    COLUMN_GAP,
    EDGE,
    pageWidth - EDGE,
  ).map((left) => ({ onRight: true, left, top: app.bottom + NOTES_GAP }));
}

/** The nearest to `value` that's on a side of an outline, away from its corners */
const alongSide = (value: number, start: number, length: number) => {
  const corner = Math.min(16, length / 2);
  return clamp(start + corner, value, start + length - corner);
};

/** The outline close around something */
const ringOf = ({ x, y, width, height }: Box): Box => ({
  x: x - RING_PAD,
  y: y - RING_PAD,
  width: width + RING_PAD * 2,
  height: height + RING_PAD * 2,
});

/** The outline around something, `padding` away from it but not out past the app's edges for that */
function ringAround({ x, y, width, height }: Box, [padX, padY]: readonly [x: number, y: number], app: App): Box {
  const left = Math.max(x - padX, Math.min(x, app.left) + RING_PAD);
  const right = Math.min(x + width + padX, Math.max(x + width, app.right) - RING_PAD);
  const bottom = Math.min(y + height + padY, Math.max(y + height, app.bottom) - RING_PAD);
  return { x: left, y: y - padY, width: right - left, height: bottom - y + padY };
}

/** From a note to what it's about: the near side of its outline, or its dot */
function lineTo(
  { ring, point }: { ring: Box | null; point: Point },
  place: Place,
  card: Card,
  app: App,
  below: boolean,
): string {
  if (below) {
    const x = place.left + card.width / 2;
    const end = ring ? { x: alongSide(x, ring.x, ring.width), y: ring.y + ring.height } : point;
    return `M${x} ${place.top - 6}L${x} ${app.bottom + 2}L${end.x} ${end.y}`;
  }
  // Straight across from the note's title to the app's edge first
  const { onRight, left } = place;
  const y = place.top + 10;
  const end = ring ? { x: onRight ? ring.x + ring.width : ring.x, y: alongSide(y, ring.y, ring.height) } : point;
  return `M${onRight ? left - 6 : left + card.width + 6} ${y}L${onRight ? app.right - 2 : app.left + 2} ${y}L${end.x} ${end.y}`;
}

/**
 * Where what each note's about is, and with them all shown around the app (`layout`) where each goes, moved apart where
 * they'd overlap. Kept up to date every frame, as anything in the app can move.
 *
 * @see docs/guide.md § "Layouts"
 */
export function usePlacedNotes({
  layerRef,
  notes,
  frame,
  page,
  layout,
  leftHanded,
}: {
  layerRef: React.RefObject<HTMLElement>;
  notes: readonly GuideNote[];
  /** Where the app is, or is on its way to */
  frame: PageFrame | null;
  page: { width: number; height: number };
  /** Null where they're shown one at a time */
  layout: GuideLayout | null;
  leftHanded: boolean;
}): PlacedNote[] {
  /** Where each note last was, for it to stay there as it fades out */
  const lastPlaces = useRef(new Map<string, Place>());

  const place = (): PlacedNote[] => {
    if (!frame) return [];
    const appBox = (inFrame: PageFrame): App => {
      const topLeft = pageToGuide(inFrame, { x: 0, y: 0 }, page);
      const bottomRight = pageToGuide(inFrame, { x: page.width, y: page.height }, page);
      return {
        left: topLeft.x,
        top: Math.max(topLeft.y, NAVIGATION_HEIGHT),
        right: bottomRight.x,
        bottom: bottomRight.y,
      };
    };
    // Notes go straight to where they'll be once the app's there, but outlines and lines go along with it
    const nowFrame = currentFrame(frame);
    const found = notes.map(({ target, nearest, notWith, at = [0.5, 0.5] }) => {
      const box = target && !(notWith && findShown([notWith], page)) && findShown(target, page, nearest);
      if (!box) return null;
      const middle = { x: box.x + box.width * at[0], y: box.y + box.height * at[1] };
      const inGuide = (inFrame: PageFrame): Anchor => ({
        box: {
          ...pageToGuide(inFrame, box, page),
          width: box.width * inFrame.scale,
          height: box.height * inFrame.scale,
        },
        point: pageToGuide(inFrame, middle, page),
      });
      return { now: inGuide(nowFrame), settled: inGuide(frame) };
    });
    const nowApp = appBox(nowFrame);
    const marks = notes.map(({ dot, outlinePadding, picture }, i) => {
      const target = found[i]?.now;
      if (!target || picture) return { ring: null, dot: null };
      return dot
        ? { ring: null, dot: target.point }
        : { ring: outlinePadding ? ringAround(target.box, outlinePadding, nowApp) : ringOf(target.box), dot: null };
    });
    const isShown = notes.map(({ target, shownWhile }, i) =>
      shownWhile ? findShown([shownWhile], page) !== null : !target || !!found[i],
    );
    if (!layout)
      return marks.map((mark, i) => ({
        ...mark,
        title: notes[i].title,
        shown: isShown[i],
        onRight: true,
        left: 0,
        top: 0,
        line: null,
      }));

    const app = appBox(frame);
    const below = layout.notes === "below";
    // What comes and goes mustn't move the notes as it does, so they go by where it'll be
    const anchors = notes.map(({ expectedAt }, i): Anchor | null => {
      if (!expectedAt) return found[i]?.settled ?? null;
      const point = pageToGuide(frame, { x: expectedAt[0] * page.width, y: expectedAt[1] * page.height }, page);
      return { point, box: { ...point, width: 0, height: 0 } };
    });
    const elements = layerRef.current?.querySelectorAll<HTMLElement>(".note") ?? [];
    const cards = notes.map(
      (_, i): Card => ({ width: elements[i]?.offsetWidth ?? 0, height: elements[i]?.offsetHeight ?? 0 }),
    );

    // One that isn't shown has no place, unless it's known where it'll be
    const isPlaced = notes.map((note, i) => !note.target || anchors[i] !== null);
    const only = <Item>(items: Item[]) => items.filter((_, i) => isPlaced[i]);
    const places = below
      ? placeBelow(only(cards), only(anchors), app, page.width)
      : placeBeside(
          only(cards),
          only(anchors),
          app,
          layout.notes === "both-sides" ? "both" : leftHanded ? "left" : "right",
          page.height,
        );
    return notes.map((note, i) => {
      const target = found[i]?.now;
      const own = (isPlaced[i] && places.shift()) ||
        lastPlaces.current.get(note.title) || { onRight: true, left: 0, top: 0 };
      lastPlaces.current.set(note.title, own);
      return {
        ...marks[i],
        ...own,
        title: note.title,
        shown: isShown[i],
        line:
          target && !note.picture
            ? lineTo({ ring: marks[i].ring, point: target.point }, own, cards[i], nowApp, below)
            : null,
      };
    });
  };
  const placed = useWatched(place, [], [notes, frame, page, layout, leftHanded]);
  // Not the last notes' places for new ones, until they've been placed themselves
  return notes.every((note, i) => placed[i]?.title === note.title) ? placed : [];
}
