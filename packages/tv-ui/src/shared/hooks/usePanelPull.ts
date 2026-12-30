import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type PanelLines,
  type PanelStop,
  TAB_FADE_OUT_DURATION,
  rubberBandBetween,
  stopIndexOf,
} from "../helpers/thumbnail-panel";
import { prefersReducedMotion } from "../helpers/reduced-motion";

/** How long a panel takes to settle on a stop */
const SETTLE_DURATION = 220;
/** How much of the way to where a pull has it the panel moves each frame, so it eases over a rubber band's give */
const PULL_FOLLOW = 0.45;

/**
 * How far a thumbnail panel's pulled out: the extent of the stop it's set to (`lines`), easing there when that changes,
 * or, while it's pulled, where the pull has it, held to the nearest of `stops` by a rubber band and easing over the
 * band's give. A change of the stops' extents (the thumbnails' size changing) is followed straight away, as it's
 * dragged.
 *
 * Each feature has its own gestures: they call `startPull()`, then `pull()` as the pointer moves (with how far it would
 * be pulled out, unheld), and `endPull()` when it's let go, which says which stop it's let go nearest, for the feature
 * to set `lines` to.
 *
 * @see docs/thumbnail-panels.md § "Levels"
 */
export function usePanelPull(stops: readonly PanelStop[], lines: PanelLines) {
  // Already open when it's mounted (the feed overview, back after its channel changed), it starts where it was
  const [extent, setExtent] = useState(() => stops[stopIndexOf(stops, lines)].extent);
  const extentRef = useRef(0);
  extentRef.current = extent;
  const animationRef = useRef<number>();
  const stopAnimation = useCallback(() => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    animationRef.current = undefined;
  }, []);
  useEffect(() => stopAnimation, [stopAnimation]);

  const settleTo = useCallback(
    (target: number) => {
      stopAnimation();
      const from = extentRef.current;
      if (from === target) return;
      if (prefersReducedMotion()) {
        setExtent(target);
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / SETTLE_DURATION);
        setExtent(from + (target - from) * (1 - Math.pow(1 - progress, 3)));
        animationRef.current = progress < 1 ? requestAnimationFrame(step) : undefined;
      };
      animationRef.current = requestAnimationFrame(step);
    },
    [stopAnimation],
  );

  // A pull's panel follows the pointer, easing over the jump when the rubber band gives and it moves to the next stop
  const followTargetRef = useRef(0);
  const followTo = useCallback((target: number) => {
    followTargetRef.current = target;
    if (prefersReducedMotion()) {
      setExtent(target);
      return;
    }
    if (animationRef.current) return;
    const step = () => {
      const from = extentRef.current;
      const to = followTargetRef.current;
      const next = Math.abs(to - from) < 0.5 ? to : from + (to - from) * PULL_FOLLOW;
      extentRef.current = next;
      setExtent(next);
      animationRef.current = next === to ? undefined : requestAnimationFrame(step);
    };
    animationRef.current = requestAnimationFrame(step);
  }, []);

  const stateIndex = stopIndexOf(stops, lines);
  const stateStop = stops[stateIndex];

  // The stop a pull is nearest, and which way it was last heading (a rubber band gives way all the way to the stop
  // it's heading for), from where it was then
  const [pullIndex, setPullIndex] = useState<number>();
  const pullRef = useRef<{ index?: number; direction: number; at: number }>();

  // Follow the stop when it's set (by the feature letting go of a pull, closing, a shortcut...), easing there. A change
  // of the stop's extent with the same lines follows it straight away
  const settledLinesRef = useRef(lines);
  useLayoutEffect(() => {
    if (pullRef.current) return;
    const sameLines = settledLinesRef.current === lines && !animationRef.current && extentRef.current > 0;
    settledLinesRef.current = lines;
    if (sameLines) setExtent(stateStop.extent);
    else settleTo(stateStop.extent);
  }, [stateStop.extent, lines, settleTo]);

  // Let go with the panel closed right under it, its tab (detached, see-through) fades out, rather than going at once:
  // the feature keeps the panel for as long
  const [fadingOut, setFadingOut] = useState(false);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const stopFading = useCallback(() => {
    clearTimeout(fadeTimerRef.current);
    setFadingOut(false);
  }, []);
  useEffect(() => () => clearTimeout(fadeTimerRef.current), []);

  /** A pull starts, from where the panel is: it stops where it was going */
  const startPull = useCallback(() => {
    stopFading();
    stopAnimation();
    pullRef.current = { direction: 0, at: extentRef.current };
  }, [stopAnimation, stopFading]);

  /** The pull has the panel `pulled` out, unheld: it's shown held to the nearest stop. Returns that stop's index */
  const pull = (pulled: number) => {
    const state = pullRef.current ?? (pullRef.current = { direction: 0, at: pulled });
    // Which way it's heading, ignoring a pixel's wobble
    if (Math.abs(pulled - state.at) >= 1) {
      state.direction = Math.sign(pulled - state.at);
      state.at = pulled;
    }
    const { index, shown } = rubberBandBetween(
      stops.map((stop) => stop.extent),
      pulled,
      state.direction,
    );
    state.index = index;
    setPullIndex(index);
    followTo(shown);
    return index;
  };

  /**
   * The pull's let go: the stop it's nearest, or with `cancelled` the one it's set to, which it settles on. The feature
   * sets `lines` to it.
   */
  const endPull = (cancelled = false): PanelStop => {
    const index = pullRef.current?.index;
    pullRef.current = undefined;
    setPullIndex(undefined);
    const stop = stops[cancelled || index === undefined ? stopIndexOf(stops, lines) : index];
    if (stop.extent === 0 && extentRef.current <= 0) {
      clearTimeout(fadeTimerRef.current);
      setFadingOut(true);
      fadeTimerRef.current = setTimeout(() => setFadingOut(false), TAB_FADE_OUT_DURATION);
    }
    settleTo(stop.extent);
    return stop;
  };

  /** Closes it at once, dropping any pull. The feature sets `lines` to 0 */
  const closeAtOnce = useCallback(() => {
    stopFading();
    stopAnimation();
    pullRef.current = undefined;
    setPullIndex(undefined);
    extentRef.current = 0;
    setExtent(0);
  }, [stopAnimation, stopFading]);

  // The lines laid out: those of the stop a pull is nearest (the first stop's while it's nearest closed, peeking),
  // otherwise the stop it's at or settling on. Closing keeps the lines it had while it slides away
  const lastOpenStopRef = useRef<PanelStop>();
  const layoutStop =
    pullIndex !== undefined
      ? stops[Math.max(pullIndex, Math.min(1, stops.length - 1))]
      : stateStop.lines !== 0
        ? stateStop
        : (lastOpenStopRef.current ?? stops[Math.min(1, stops.length - 1)]);
  lastOpenStopRef.current = layoutStop;

  return {
    extent,
    /** The extent now, for event handlers, which may run before a render */
    extentRef,
    /** Whether a pull's going on */
    pulling: pullIndex !== undefined,
    /** Let go closed right under its tab: the tab's fading out, and the feature keeps the panel while it does */
    fadingOut,
    /** Whether it's settling closed, let go or closed (its tab goes once it's out of sight) */
    closing: pullIndex === undefined && stateStop.extent === 0 && extent > 0,
    layoutStop,
    startPull,
    pull,
    endPull,
    closeAtOnce,
  };
}
