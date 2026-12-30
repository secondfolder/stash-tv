import { type DependencyList, useLayoutEffect, useRef } from "react";

type Targets = Element | null | undefined | Iterable<Element | null | undefined>;

/**
 * Calls `onResize` whenever any of the elements `getTargets` gives changes size, and once as it starts observing them
 * (in a layout effect, so before the browser paints). It only observes while `enabled`, and gets the elements again
 * whenever `deps` change. `onResize` is always the latest one passed, so it can read the latest state. It's given the
 * observer's entries, or none for that first call: one from the observer runs outside React, between the browser laying
 * out and painting, so a state update rendered then (with `flushSync`) shows in the same frame.
 */
export function useResizeObserver(
  getTargets: () => Targets,
  onResize: (entries?: ResizeObserverEntry[]) => void,
  { enabled = true, deps = [] }: { enabled?: boolean; deps?: DependencyList } = {},
) {
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the elements are got again only as `deps`, which are the caller's, change
  useLayoutEffect(() => {
    if (!enabled) return;
    const found = getTargets();
    const targets = (found instanceof Element || !found ? [found] : [...found]).filter(
      (target): target is Element => !!target,
    );
    if (!targets.length) return;
    onResizeRef.current();
    const observer = new ResizeObserver((entries) => onResizeRef.current(entries));
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [enabled, ...deps]);
}
