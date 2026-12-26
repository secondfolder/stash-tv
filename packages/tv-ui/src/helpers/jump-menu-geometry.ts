import type { JumpDirection, JumpOption } from "./jump-options";

/**
 * The shape of the jump menu: a pie of two rings around where it was opened, jumps in the inner one and skim rates in
 * the outer one, the right half forwards and the left half backwards. Used both to draw it and to tell what a pointer's
 * over, so they always agree.
 *
 * @see docs/video-player.md § "The jump menu"
 */

export type PieGeometry = {
  /** The inner ring's inner and outer edges, as distances from the centre */
  innerRing: { from: number, to: number, labels: number };
  outerRing: { from: number, to: number, labels: number };
};

/** The font sizes of the labels, which their widths are estimated from */
export const jumpLabelFontSize = 14;
export const smallLabelFontSize = 13;

const smallestLabelRadius = 48;
const largestLabelRadius = 150;
/** How far apart neighbouring labels are kept, and labels from the line between the halves */
const labelGap = 2;
const midlineGap = 3;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** A point `radius` from the centre, `angle` degrees clockwise from pointing right */
export function pointAt(radius: number, angle: number): { x: number, y: number } {
  return { x: radius * Math.cos(toRadians(angle)), y: radius * Math.sin(toRadians(angle)) };
}

/** Roughly how wide an option's label is, with some room around it (a percentage's sign is drawn small enough for this) */
export function labelWidth(option: JumpOption): number {
  if (option.kind === "marker") return 26;
  const fontSize = option.kind === "frame" ? smallLabelFontSize : jumpLabelFontSize;
  return option.shortLabel.length * 0.56 * fontSize + 6;
}

/**
 * The slices a half of a ring is split into for `count` options, as angles on the right half, from the top (-90°) to
 * the bottom (90°): all the same size, so the halves meet
 */
export function ringSlices(count: number): { from: number, middle: number, to: number }[] {
  const size = 180 / count;
  return Array.from({ length: count }, (_, index) => ({
    from: -90 + size * index,
    middle: -90 + size * (index + 0.5),
    to: -90 + size * (index + 1),
  }));
}

/** Whether the jumps' labels are clear of each other, and of the other half's, `radius` from the centre */
function labelsFit(jumps: readonly JumpOption[], radius: number): boolean {
  const labels = ringSlices(jumps.length).map(({ middle }, index) => ({
    ...pointAt(radius, middle),
    halfWidth: labelWidth(jumps[index]) / 2,
  }));
  const clearOfMidline = labels.every(({ x, halfWidth }) => x - halfWidth >= midlineGap);
  return clearOfMidline && labels.slice(1).every((label, index) => {
    const above = labels[index];
    const gapAcross = Math.abs(label.x - above.x) - label.halfWidth - above.halfWidth;
    const gapDown = Math.abs(label.y - above.y) - (jumpLabelFontSize + 1);
    return Math.max(gapAcross, gapDown) >= labelGap;
  });
}

/** The size of the pie for these jumps: only as big as it has to be for their labels not to crowd each other */
export function pieGeometry(jumps: readonly JumpOption[]): PieGeometry {
  let labels = smallestLabelRadius;
  while (labels < largestLabelRadius && !labelsFit(jumps, labels)) labels += 2;
  const innerTo = labels + 20;
  const outerFrom = innerTo + 7;
  const outerTo = outerFrom + 40;
  return {
    innerRing: { from: Math.min(44, labels - 14), to: innerTo, labels },
    outerRing: { from: outerFrom, to: outerTo, labels: (outerFrom + outerTo) / 2 },
  };
}

/** An option of the pie: a jump or a rate, by its index, and which way */
export type PieOption = { direction: JumpDirection, index: number };

/** What a point is over. `option` is null in the centre and beyond the rings, or in a ring with nothing in it */
export type PieHit = {
  zone: "centre" | "inner" | "outer" | "beyond",
  /** The half it's in, whichever zone that is */
  direction: JumpDirection,
  option: PieOption | null,
};

/** The option at an angle (degrees clockwise from pointing right) in a ring with `count` options in each half */
export function optionAtAngle(angle: number, count: number): PieOption | null {
  if (!count) return null;
  const direction = Math.abs(angle) <= 90 ? "forwards" : "backwards";
  // The left half's the right one mirrored
  let mirrored = direction === "forwards" ? angle : 180 - angle;
  if (mirrored > 180) mirrored -= 360;
  return { direction, index: Math.min(count - 1, Math.floor((mirrored + 90) / (180 / count))) };
}

/** What the point `x`, `y` from the pie's centre is over */
export function pieHit(
  { x, y }: { x: number, y: number },
  geometry: PieGeometry,
  counts: { jumps: number, rates: number },
): PieHit {
  const distance = Math.hypot(x, y);
  const angle = (Math.atan2(y, x) * 180) / Math.PI;
  const zone = distance < geometry.innerRing.from - 6 ? "centre"
    : distance < (geometry.innerRing.to + geometry.outerRing.from) / 2 ? "inner"
    : distance < geometry.outerRing.to + 8 ? "outer"
    : "beyond";
  return {
    zone,
    direction: x >= 0 ? "forwards" : "backwards",
    option: zone === "inner" ? optionAtAngle(angle, counts.jumps)
      : zone === "outer" ? optionAtAngle(angle, counts.rates)
      : null,
  };
}

/* ------------------------------ With a stick ------------------------------ */

/** How far a stick has to be pushed to point at a jump, and how far back it has to come to let go of the menu */
export const stickOpenAt = 0.3;
const stickCloseAt = 0.2;
/** How far it has to be pushed to point at a rate, and how far back it has to come to point at a jump again */
const stickOuterAt = 0.9;
const stickInnerAt = 0.8;
/** How long it has to stay on a jump to have rested on it, rather than be passing on its way back to the middle, in ms */
const stickRestTime = 60;

/** What's known of a stick working the jump menu since it was pushed */
export type StickPieState = {
  zone: "inner" | "outer",
  /** Whether it's skimmed. A stick can't go back to a jump after that, as letting go passes over them all. */
  skimmed: boolean,
  /** The jump it's on, and since when */
  on: { option: PieOption, since: number } | null,
  /** The jump it last rested on */
  rested: PieOption | null,
  /** The jump it was on when it was pushed furthest, if it never rests on one (a flick) */
  furthest: { option: PieOption, amount: number } | null,
};

/**
 * Works the jump menu with a stick, whose angle picks the slice and how far it's pushed the ring: jumps part of the way
 * and rates nearly all of the way. Given what's known from before (null while it isn't pushed) and where it is now (each
 * way from -1 to 1), gives what it's pointing at, or once it's let go of (`state` null again), the jump that chose.
 *
 * A stick let go of snaps back over whatever's on the way, so what's chosen is the last jump it rested on.
 */
export function stickPie(
  previous: StickPieState | null,
  { x, y }: { x: number, y: number },
  counts: { jumps: number, rates: number },
  now: number,
): { state: StickPieState | null, hit: PieHit | null, chosen: PieOption | null } {
  const amount = Math.hypot(x, y);
  if (!previous && amount < stickOpenAt) return { state: null, hit: null, chosen: null };

  // It only tells us when it moves, so it's been where it was until now
  const rested = previous?.on && now - previous.on.since >= stickRestTime ? previous.on.option : previous?.rested ?? null;
  if (previous && amount < stickCloseAt) {
    return { state: null, hit: null, chosen: previous.skimmed ? null : rested ?? previous.furthest?.option ?? null };
  }

  const zone = counts.rates && amount >= (previous?.zone === "outer" ? stickInnerAt : stickOuterAt) ? "outer" : "inner";
  const skimmed = (previous?.skimmed ?? false) || zone === "outer";
  const angle = (Math.atan2(y, x) * 180) / Math.PI;
  const option = zone === "outer" ? optionAtAngle(angle, counts.rates)
    : skimmed ? null
    : optionAtAngle(angle, counts.jumps);
  const jump = zone === "inner" ? option : null;
  const isSame = previous?.on && jump && previous.on.option.direction === jump.direction && previous.on.option.index === jump.index;
  return {
    state: {
      zone,
      skimmed,
      on: jump && (isSame ? previous.on : { option: jump, since: now }),
      rested,
      furthest: jump && amount > (previous?.furthest?.amount ?? 0) ? { option: jump, amount } : previous?.furthest ?? null,
    },
    hit: { zone, direction: x >= 0 ? "forwards" : "backwards", option },
    chosen: null,
  };
}
