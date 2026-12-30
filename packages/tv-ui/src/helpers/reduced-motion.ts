/** Whether the user's asked for less motion, so an animation should be skipped. Asked each time, as it can change. */
export function prefersReducedMotion(): boolean {
  // (jsdom has no matchMedia)
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
