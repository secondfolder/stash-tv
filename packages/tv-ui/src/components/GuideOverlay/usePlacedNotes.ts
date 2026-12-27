import { useLayoutEffect, useState } from "react";
import { useTvConfig } from "../../store/tvConfig";
import type { PageFrame } from "../../hooks/useViewportRotate";
import type { Point } from "../../helpers/viewport-rotation";
import { NAVIGATION_HEIGHT, pageToGuide } from "./guide-frame";
import type { GuideNote } from "./guide-screens";
import { type Box, findShown } from "./guide-targets";

/** Between the app and the notes beside it, and between one note and the next */
const BESIDE = 30;
const GAP = 18;
/** Around what's outlined */
const RING_PAD = 3;

export type PlacedNote = {
  /** The outline or dot over what it's about, if that's on screen */
  ring: Box | null;
  dot: Point | null;
  /** Beside the app: where its text goes, and the line from there */
  onRight: boolean;
  left: number;
  top: number;
  line: string | null;
};

type App = { left: number, right: number, top: number, bottom: number };

/**
 * Which notes go on the right: each on the side what it's about is nearest, but evened out between the sides where that
 * doesn't take its line far across the app
 */
function chooseSides(notes: readonly GuideNote[], targets: (Box | null)[], app: App, buttonsOnRight: boolean): boolean[] {
  const width = app.right - app.left;
  const imbalanceCost = 0.3;
  let best: { cost: number, onRight: boolean[] } | null = null;
  // There are only ever a few notes, so try every way
  for (let choice = 0; choice < 2 ** targets.length; choice++) {
    const onRight = targets.map((_, i) => !(choice & (1 << i)));
    if (notes.some((note, i) => note.buttonsSide && onRight[i] !== buttonsOnRight)) continue;
    const across = targets.map((target, i) => target
      ? Math.max(0, onRight[i] ? app.right - target.x - target.width : target.x - app.left) / width
      : 0);
    const right = onRight.filter(Boolean).length;
    const cost = across.reduce((sum, distance) => sum + distance, 0) + imbalanceCost * Math.abs(2 * right - targets.length);
    if (!best || cost < best.cost - 0.001) best = { cost, onRight };
  }
  return best!.onRight;
}

/** The notes' tops, down each side: level with what they're about, moved apart where they'd overlap */
function chooseTops(heights: number[], targetYs: (number | undefined)[], onRight: boolean[], app: App, pageHeight: number): number[] {
  const tops: number[] = [];
  for (const side of [true, false]) {
    const order = heights.map((_, i) => i).filter(i => onRight[i] === side)
      .sort((a, b) => (targetYs[a] ?? pageHeight) - (targetYs[b] ?? pageHeight));
    let next = app.top;
    for (const i of order) {
      tops[i] = Math.max(next, (targetYs[i] ?? next) - 10);
      next = tops[i] + heights[i] + GAP;
    }
    // Back up from the bottom, if they ran off it
    let limit = pageHeight - 12;
    for (const i of [...order].reverse()) {
      tops[i] = Math.min(tops[i], limit - heights[i]);
      limit = tops[i] - GAP;
    }
  }
  return tops;
}

/**
 * Where what each note's about is, and with them all shown (`beside` the app) where each goes: beside it, moved apart
 * where they'd overlap. Kept up to date every frame, as anything in the app can move.
 */
export function usePlacedNotes({ layerRef, notes, frame, page, beside }: {
  layerRef: React.RefObject<HTMLElement>,
  notes: readonly GuideNote[],
  frame: PageFrame | null,
  page: { width: number, height: number },
  beside: boolean,
}) {
  const [placed, setPlaced] = useState<PlacedNote[]>([]);
  useLayoutEffect(() => {
    if (!frame) return;
    const toGuide = (point: Point) => pageToGuide(frame, point, page);
    const place = (): PlacedNote[] => {
      const targets = notes.map(({ target, at = [0.5, 0.5] }) => {
        const box = target && findShown(target, page);
        return box ? {
          box: { ...toGuide(box), width: box.width * frame.scale, height: box.height * frame.scale },
          point: toGuide({ x: box.x + box.width * at[0], y: box.y + box.height * at[1] }),
        } : null;
      });
      const marks = notes.map(({ dot }, i) => {
        const target = targets[i];
        if (!target) return { ring: null, dot: null };
        const { x, y, width, height } = target.box;
        return dot
          ? { ring: null, dot: target.point }
          : { ring: { x: x - RING_PAD, y: y - RING_PAD, width: width + RING_PAD * 2, height: height + RING_PAD * 2 }, dot: null };
      });
      if (!beside) return marks.map(mark => ({ ...mark, onRight: true, left: 0, top: 0, line: null }));

      const [topLeft, bottomRight] = [toGuide({ x: 0, y: 0 }), toGuide({ x: page.width, y: page.height })];
      const app = { left: topLeft.x, top: Math.max(topLeft.y, NAVIGATION_HEIGHT), right: bottomRight.x, bottom: bottomRight.y };
      // What comes and goes mustn't move the notes as it does, so they go by where it'll be
      const anchors = notes.map(({ expectedAt }, i): { box: Box, y: number } | null => {
        if (!expectedAt) return targets[i] && { box: targets[i].box, y: targets[i].point.y };
        const { x, y } = toGuide({ x: expectedAt[0] * page.width, y: expectedAt[1] * page.height });
        return { box: { x, y, width: 0, height: 0 }, y };
      });
      const cards = [...layerRef.current?.querySelectorAll<HTMLElement>(".note") ?? []];
      const onRight = chooseSides(notes, anchors.map(anchor => anchor && anchor.box), app, !useTvConfig.getState().leftHandedUi);
      const tops = chooseTops(notes.map((_, i) => cards[i]?.offsetHeight ?? 0), anchors.map(anchor => anchor?.y), onRight, app, page.height);
      return marks.map((mark, i) => {
        const width = cards[i]?.offsetWidth ?? 0;
        const left = onRight[i] ? app.right + BESIDE : app.left - BESIDE - width;
        const top = tops[i];
        const target = targets[i];
        let line: string | null = null;
        if (target) {
          // Straight across from the note's title, then to what it's about: the near side of its outline, or its dot
          const y = top + 10;
          const end = mark.ring ? { x: onRight[i] ? mark.ring.x + mark.ring.width : mark.ring.x, y: target.point.y } : target.point;
          line = `M${onRight[i] ? left - 6 : left + width + 6} ${y}L${onRight[i] ? app.right - 2 : app.left + 2} ${y}L${end.x} ${end.y}`;
        }
        return { ...mark, onRight: onRight[i], left, top, line };
      });
    };
    let request: number;
    const update = () => {
      request = requestAnimationFrame(update);
      const next = place();
      setPlaced(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    update();
    return () => cancelAnimationFrame(request);
  }, [notes, frame, page, beside, layerRef]);
  return placed;
}
