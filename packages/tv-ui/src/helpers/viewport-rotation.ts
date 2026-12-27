/**
 * Turning the page (the viewport rotation, `tvConfig.viewportRotation`) or a slide's video by quarter turns: which way
 * a turn goes, and where a point, a box or an arrow key on the screen is once the page has been turned.
 *
 * @see docs/state-and-config.md § "Viewport rotation"
 */

export const ROTATIONS = [0, 90, 180, 270] as const;
/** How far something's turned, in degrees clockwise */
export type Rotation = typeof ROTATIONS[number];

export const ROTATION_DIRECTIONS = ["anticlockwise", "clockwise"] as const;
export type RotationDirection = typeof ROTATION_DIRECTIONS[number];

export function isRotation(value: unknown): value is Rotation {
  return ROTATIONS.includes(value as Rotation);
}

/** `rotation` turned another quarter turn `direction` */
export function rotateBy(rotation: Rotation, direction: RotationDirection): Rotation {
  return ((rotation + (direction === "clockwise" ? 90 : 270)) % 360) as Rotation;
}

/** Whether a turn swaps width and height (a quarter turn either way) */
export function isSideways(rotation: Rotation): boolean {
  return rotation === 90 || rotation === 270;
}

export type Point = { x: number; y: number };

/**
 * Where a point on the screen is on the page turned by `rotation`, the page being `size` (its width and height as it's
 * laid out, before it's turned). Moves are turned the same way with `rotateMovement`.
 */
export function rotatePoint(rotation: Rotation, { x, y }: Point, size: { width: number; height: number }): Point {
  switch (rotation) {
    case 0: return { x, y };
    // Turned 90° anticlockwise, so the page's left is the screen's bottom and its top the screen's left
    case 270: return { x: size.width - y, y: x };
    // Turned 90° clockwise, so the page's left is the screen's top and its top the screen's right
    case 90: return { x: y, y: size.height - x };
    case 180: return { x: size.width - x, y: size.height - y };
  }
}

/** A move across the screen as a move across the page turned by `rotation` */
export function rotateMovement(rotation: Rotation, { x, y }: Point): Point {
  switch (rotation) {
    case 0: return { x, y };
    case 270: return { x: -y, y: x };
    case 90: return { x: y, y: -x };
    case 180: return { x: -x, y: -y };
  }
}

type Rect = { x: number; y: number; width: number; height: number };

/**
 * An element's box as the page turned by `rotation` sees it, from its box on the screen and the page's (the root
 * element's) box on the screen. Browsers give the box a turned element covers on the screen, so its sides are the
 * page's sides turned: which of the page's sides each is measured from depends on the turn.
 */
export function rotateRect(rotation: Rotation, page: Rect, element: Rect): Rect {
  const pageRight = page.x + page.width;
  const pageBottom = page.y + page.height;
  const right = element.x + element.width;
  const bottom = element.y + element.height;
  switch (rotation) {
    case 0: return { x: element.x - page.x, y: element.y - page.y, width: element.width, height: element.height };
    case 270: return { x: pageBottom - bottom, y: element.x - page.x, width: element.height, height: element.width };
    case 90: return { x: element.y - page.y, y: pageRight - right, width: element.height, height: element.width };
    case 180: return { x: pageRight - right, y: pageBottom - bottom, width: element.width, height: element.height };
  }
}

const ARROW_KEYS = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"] as const;

/**
 * An arrow key pressed on a screen whose page is turned by `rotation`, as the arrow it points along on the page: with
 * the page turned 90° anticlockwise, → points down the page. Other keys are left as they are.
 */
export function rotateArrowKey(rotation: Rotation, key: string): string {
  const index = ARROW_KEYS.indexOf(key as typeof ARROW_KEYS[number]);
  if (index === -1) return key;
  // Each quarter turn the page's turned clockwise, a key points a quarter turn further anticlockwise on it
  return ARROW_KEYS[(index - rotation / 90 + 4) % 4];
}

export type Orientation = "landscape" | "portrait" | "square";

/** The orientation a turn of `rotation` gives a page that's `orientation` unturned */
export function rotatedOrientation(orientation: Orientation, rotation: Rotation): Orientation {
  if (!isSideways(rotation) || orientation === "square") return orientation;
  return orientation === "landscape" ? "portrait" : "landscape";
}
