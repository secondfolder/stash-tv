/** Finding what the guide's notes point at, as it is on screen right now: the app's still usable, so any of it can move,
 * scroll, be covered or go away */

export type Box = { x: number; y: number; width: number; height: number };

export const currentSlide = '[data-testid="MediaSlide--container"][data-current-video="true"]';

/** What covers the rest of the app while it's open */
const covers = ".command-palette, .modal.show, body .TitlePicker.expanded";

/** Whether something's open over the app, so what's under it isn't missing, only waiting */
export const isCovered = () => !!document.querySelector(covers);

/** How much of something has to be showing for it to be pointed at: this share of it, or for something big, this many px */
const MIN_SHOWN = 0.35;
const MIN_SHOWN_PX = 90;

/** Each selector's matches in the current slide, then anywhere in the app */
function* candidates(selectors: readonly string[]) {
  const slide = document.querySelector(currentSlide);
  for (const selector of selectors) {
    if (slide) yield* slide.querySelectorAll(selector);
    yield* document.body.querySelectorAll(selector);
  }
}

function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width < 0 || height < 0 ? null : { x, y, width, height };
}

/** The part of an element that's showing, in page coordinates, or null if it's hidden, scrolled away or covered */
function shownBox(element: Element, page: { width: number; height: number }): Box | null {
  // Not in older browsers, where something faded out counts as showing
  if (element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return null;
  const cover = document.querySelector(covers);
  if (cover && !cover.contains(element)) return null;

  const { x, y, width, height } = element.getBoundingClientRect();
  // Things drawn around a point (the hold list's options) have no size of their own
  const listScale = parseFloat(getComputedStyle(element).getPropertyValue("--list-scale")) || 1;
  const whole =
    width || height
      ? { x, y, width, height }
      : { x: x - 26 * listScale, y: y - 17 * listScale, width: 52 * listScale, height: 34 * listScale };
  let shown = intersect(whole, { x: 0, y: 0, ...page });
  let position = getComputedStyle(element).position;
  for (
    let parent = element.parentElement;
    shown && parent && parent !== document.body && position !== "fixed";
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent);
    // Something absolute is only clipped from the ancestor it's placed against, up
    if (position === "absolute" && style.position === "static") continue;
    position = style.position;
    if (style.overflowX !== "visible" || style.overflowY !== "visible")
      shown = intersect(shown, parent.getBoundingClientRect());
  }
  if (!shown) return null;
  const isEnough = (part: number, all: number) => !all || part / all >= MIN_SHOWN || part >= MIN_SHOWN_PX;
  return isEnough(shown.width, whole.width) && isEnough(shown.height, whole.height) ? shown : null;
}

/** How far a place in the app, as fractions of its size, is from the middle of an element */
function distanceFrom(
  [x, y]: readonly [x: number, y: number],
  element: Element,
  page: { width: number; height: number },
) {
  const box = element.getBoundingClientRect();
  return Math.hypot(x * page.width - box.x - box.width / 2, y * page.height - box.y - box.height / 2);
}

/**
 * The first thing matching any of the selectors, in their order, that's showing, and the part of it that is. With
 * `nearest`, a place in the app as fractions of its size, it's the nearest to there instead, whichever it matches.
 */
export function findShownElement(
  selectors: readonly string[],
  page: { width: number; height: number },
  nearest?: readonly [x: number, y: number],
): { element: Element; box: Box } | null {
  const elements = nearest
    ? [...new Set(candidates(selectors))]
        .map((element) => ({ element, distance: distanceFrom(nearest, element, page) }))
        .sort((a, b) => a.distance - b.distance)
        .map(({ element }) => element)
    : candidates(selectors);
  for (const element of elements) {
    const box = shownBox(element, page);
    if (box) return { element, box };
  }
  return null;
}

export const findShown = (...args: Parameters<typeof findShownElement>): Box | null =>
  findShownElement(...args)?.box ?? null;

/** Scrolls the first thing matching into view in whatever it scrolls in, never the feed itself */
export function scrollToTarget(selectors: readonly string[]) {
  const element = candidates(selectors).next().value;
  for (
    let parent = element?.parentElement;
    element && parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    if (parent.scrollHeight <= parent.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(parent).overflowY))
      continue;
    const box = element.getBoundingClientRect();
    const room = parent.getBoundingClientRect();
    parent.scrollTo({ top: parent.scrollTop + box.y + box.height / 2 - room.y - room.height / 2, behavior: "smooth" });
    return;
  }
}
