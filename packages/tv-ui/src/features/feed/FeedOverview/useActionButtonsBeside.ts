import { useEffect, useState } from "react";

/** Where the current slide's action buttons are, by layout, from the top of the screen and its `side` edge, in px */
export type ActionButtonsBeside = { top: number; bottom: number; reach: number };

/**
 * Where `element` is on the screen. Its bounding box, not its offsets, as the feed's slides are placed with transforms
 * (which offsets leave out). Forced landscape remaps bounding boxes to the rotated page's axes (`useViewportRotate`).
 */
function screenBox(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
}

function measure(side: "left" | "right"): ActionButtonsBeside | undefined {
  const stack = document.querySelector<HTMLElement>(".MediaSlide.current-video .ActionButtonStack.active");
  if (!stack) return;
  // The page's own box rather than the viewport's width (`clientWidth`): the buttons' boxes are measured from it, and
  // forced landscape on an iPhone makes it wider than the screen by the status bar, which it reaches up under
  const { left: pageLeft, width: pageWidth } = screenBox(document.documentElement);
  const screenWidth = pageLeft + pageWidth;
  // The stack scrolls its buttons: only the part of it in view counts
  const scrollArea = stack.querySelector<HTMLElement>(".stack");
  const scrollAreaBox = scrollArea && screenBox(scrollArea);
  let found: ActionButtonsBeside | undefined;
  // The buttons in the stack, not the little ones previewing a folder's contents in it
  for (const button of stack.querySelectorAll<HTMLElement>(".ActionButton, .folder")) {
    if (button.parentElement?.closest(".folder")) continue;
    const box = screenBox(button);
    let top = box.top;
    let bottom = box.top + box.height;
    if (scrollAreaBox && scrollArea?.contains(button)) {
      top = Math.max(top, scrollAreaBox.top);
      bottom = Math.min(bottom, scrollAreaBox.top + scrollAreaBox.height);
    }
    if (bottom <= top || box.width === 0) continue;
    const reach = Math.max(0, side === "right" ? screenWidth - (box.left + box.width) : box.left - pageLeft);
    found = found
      ? { top: Math.min(found.top, top), bottom: Math.max(found.bottom, bottom), reach: Math.min(found.reach, reach) }
      : { top, bottom, reach };
  }
  return found;
}

/**
 * Where the current slide's action buttons are beside the feed overview's handle, so its hit area can stop short of
 * them. Measured again as the page or the stack scrolls, the window resizes, or `deps` change.
 *
 * @see docs/thumbnail-panels.md § "The handle"
 */
export function useActionButtonsBeside(
  side: "left" | "right",
  enabled: boolean,
  deps: unknown[],
): ActionButtonsBeside | undefined {
  const [beside, setBeside] = useState<ActionButtonsBeside>();
  useEffect(() => {
    if (!enabled) {
      setBeside(undefined);
      return;
    }
    let frame: number | undefined;
    const update = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        const measured = measure(side);
        setBeside((previous) =>
          previous?.top === measured?.top &&
          previous?.bottom === measured?.bottom &&
          previous?.reach === measured?.reach
            ? previous
            : measured,
        );
      });
    };
    update();
    // Scrolling the feed moves the buttons, and so does the stack's own scrolling (scroll events don't bubble)
    document.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    // Folders opening, and buttons being added or removed
    const stack = document.querySelector(".MediaSlide.current-video .ActionButtonStack");
    const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    if (stack) resizeObserver?.observe(stack);
    // Transitions as the UI shows move them without anything else happening
    document.addEventListener("transitionend", update, { capture: true });
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      document.removeEventListener("transitionend", update, { capture: true });
      resizeObserver?.disconnect();
    };
  }, [side, enabled, ...deps]);
  return beside;
}
