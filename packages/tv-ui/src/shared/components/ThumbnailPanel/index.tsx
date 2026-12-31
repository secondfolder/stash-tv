import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import { observeElementRect } from "@tanstack/react-virtual";
import {
  type TileLayout,
  contentLength,
  layoutChanged,
  lineCount,
  lineStep,
  scrollOffsetFor,
  tilePosition,
} from "../../helpers/thumbnail-panel";
import ThumbnailPanelTab, { TAB_WIDTH, type ThumbnailPanelTabProps } from "../ThumbnailPanelTab";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import "./ThumbnailPanel.scss";
import { prefersReducedMotion } from "../../helpers/reduced-motion";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useVirtualizer } from "../../hooks/useVirtualizer";

/** How long tiles take to move to their places in a new layout */
const MORPH_DURATION = 240;
/** How long scrolling to a tile takes */
const SCROLL_DURATION = 300;
/** The shortest the scroll bar's thumb gets, however much there is to scroll: big enough for a finger */
const SCROLL_THUMB_MIN_LENGTH = 48;
/** How far a mouse press must move along the scroll axis before it scrolls the panel */
const DRAG_SCROLL_THRESHOLD = 5;
/** How much of a flung scroll's speed is kept each frame (at 60fps) */
const FLING_FRICTION = 0.94;

export type ThumbnailPanelEdge = "right" | "left" | "bottom";

export type ThumbnailPanelHandle = {
  /** Scroll so tile `index` is in the middle of the panel */
  scrollToIndex: (index: number, behavior?: ScrollBehavior) => void;
  /** The tile in the middle of the panel */
  middleIndex: () => number;
  /** Scroll to `fraction` of the way through the panel (0 at the start, 1 at the end) */
  scrollToFraction: (fraction: number) => void;
};

/** How far the panel's scrolled, and how far it could be, along its scroll axis in px */
export type ThumbnailPanelScroll = { scroll: number; viewport: number; content: number };

export type ThumbnailPanelProps = {
  /** The screen edge the panel pulls out of */
  edge: ThumbnailPanelEdge;
  /** How far it's pulled out, in px: its width from a side edge, its height from the bottom */
  extent: number;
  layout: TileLayout;
  /**
   * The tile kept in place as the layout changes. When `followFocus` is set, changing it slides the tiles so the new
   * one is where the old one was (the timeline's strip under a scrub); otherwise only layout changes move them.
   */
  focusIndex: number;
  followFocus?: boolean;
  /** Render tile `index` with the given style (its place and size) */
  renderTile: (index: number, style: React.CSSProperties) => React.ReactNode;
  /** Shown over the tiles at the start of the scroll axis, in the room the layout leaves for it */
  header?: React.ReactNode;
  /** Called with the first and last tile at least partly in view, as they change */
  onVisibleRangeChange?: (first: number, last: number) => void;
  /**
   * Called as the panel's pinched (two fingers, or a trackpad's pinch, which browsers send as a wheel with Ctrl), with
   * how much bigger the thumbnails should get since the last call
   */
  onPinch?: (factor: number) => void;
  /** Called with the tile a mouse or a pen moves onto (never a finger), and `null` as it moves off the tiles */
  onTileHover?: (index: number | null) => void;
  /** Called as the panel scrolls, or its size or layout changes (for a scroll thumb) */
  onScrollChange?: (scroll: ThumbnailPanelScroll) => void;
  /**
   * For a layout scrolling sideways, a scroll bar of its own along its bottom, in the room the layout leaves below the
   * tiles (`crossEnd`): a thumb as long as the part in view is of the whole, dragged to scroll it, and gone if it all
   * fits
   */
  scrollBar?: boolean;
  /**
   * A backdrop over what's beside the panel, as the settings' has: its opacity (as the panel comes out), and what
   * tapping it does (closing the panel)
   */
  backdrop?: { opacity: number; onClick: () => void; "data-testid"?: string };
  /**
   * The tab on the panel's inner edge (see `ThumbnailPanelTab`). Inside the panel it's `farInset` px from its far edge
   * (the screen's safe area). It's shown once the panel's been out, and from then on for as long as the panel's here,
   * even pulled right closed (detached then): gone, a drag on it would lose its pointer
   */
  tab?: Omit<ThumbnailPanelTabProps, "edge" | "style" | "detached"> & { farInset?: number };
  /** It's settling closed (`usePanelPull()`'s `closing`): its tab goes once the panel's out of sight */
  closing?: boolean;
  /** It was let go closed right under its tab (`usePanelPull()`'s `fadingOut`): the tab fades out */
  tabFadingOut?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** The area the panel comes out into, its backdrop covers and its tab's placed in (by default, all its container) */
  frameClassName?: string;
  frameStyle?: React.CSSProperties;
} & Pick<
  React.HTMLAttributes<HTMLDivElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onWheel"
>;

type Placement = { layout: TileLayout; extent: number; scroll: number };

/**
 * The panel the feed overview and the timeline frames pull out: a scrolling, virtualised layout of tiles that keeps the
 * focused tile where it is on screen as the panel is resized or its layout changes, moving the other tiles to their new
 * places, with a backdrop beside it and a tab on its edge. The gestures that open and resize it belong to each feature.
 *
 * @see docs/thumbnail-panels.md § "The panel"
 */
export const ThumbnailPanel = forwardRef<ThumbnailPanelHandle, ThumbnailPanelProps>(
  (
    {
      edge,
      extent,
      layout,
      focusIndex,
      followFocus = false,
      renderTile,
      header,
      onVisibleRangeChange,
      onPinch,
      onTileHover,
      onScrollChange,
      scrollBar = false,
      backdrop,
      tab,
      closing = false,
      tabFadingOut = false,
      className,
      style,
      frameClassName,
      frameStyle,
      ...pointerHandlers
    },
    ref,
  ) => {
    const rootRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    // Pinching changes the thumbnails' size. Native listeners, as React's wheel listeners are passive and can't stop the
    // page zooming
    const onPinchRef = useRef(onPinch);
    onPinchRef.current = onPinch;
    const canPinch = !!onPinch;
    useEffect(() => {
      const root = rootRef.current;
      if (!root || !canPinch) return;
      const onWheel = (event: WheelEvent) => {
        if (!event.ctrlKey) return;
        event.preventDefault();
        onPinchRef.current?.(Math.exp(-event.deltaY * 0.01));
      };
      const touches = new Map<number, { x: number; y: number }>();
      const spread = () => {
        const [a, b] = [...touches.values()];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
      };
      const onPointerDown = (event: PointerEvent) => {
        if (event.pointerType === "touch") touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      };
      const onPointerMove = (event: PointerEvent) => {
        if (!touches.has(event.pointerId)) return;
        const before = spread();
        touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const after = spread();
        if (touches.size === 2 && before > 0 && after > 0) onPinchRef.current?.(after / before);
      };
      const onPointerEnd = (event: PointerEvent) => {
        touches.delete(event.pointerId);
      };
      root.addEventListener("wheel", onWheel, { passive: false });
      root.addEventListener("pointerdown", onPointerDown, { capture: true });
      root.addEventListener("pointermove", onPointerMove, { capture: true });
      root.addEventListener("pointerup", onPointerEnd, { capture: true });
      root.addEventListener("pointercancel", onPointerEnd, { capture: true });
      return () => {
        root.removeEventListener("wheel", onWheel);
        root.removeEventListener("pointerdown", onPointerDown, { capture: true });
        root.removeEventListener("pointermove", onPointerMove, { capture: true });
        root.removeEventListener("pointerup", onPointerEnd, { capture: true });
        root.removeEventListener("pointercancel", onPointerEnd, { capture: true });
      };
    }, [canPinch]);

    // Dragging it with a mouse or a pen scrolls it, as a finger does (which the browser handles), carrying on a little
    // when it's let go moving. The click that comes with letting go isn't a tap on the tile it lands on.
    const horizontalRef = useRef(layout.axis === "horizontal");
    horizontalRef.current = layout.axis === "horizontal";
    const flingRef = useRef<number>();
    useEffect(() => {
      const root = rootRef.current;
      const element = scrollRef.current;
      if (!root || !element) return;
      const along = (event: PointerEvent) => (horizontalRef.current ? event.clientX : event.clientY);
      const across = (event: PointerEvent) => (horizontalRef.current ? event.clientY : event.clientX);
      const scroll = () => (horizontalRef.current ? element.scrollLeft : element.scrollTop);
      const setScrollTo = (value: number) => {
        if (horizontalRef.current) element.scrollLeft = value;
        else element.scrollTop = value;
      };
      let drag:
        | {
            pointerId: number;
            along: number;
            across: number;
            scroll: number;
            scrolling: boolean;
            samples: { at: number; time: number }[];
          }
        | undefined;
      let suppressClick = false;
      const stopFling = () => {
        if (flingRef.current) cancelAnimationFrame(flingRef.current);
        flingRef.current = undefined;
      };
      const onPointerDown = (event: PointerEvent) => {
        // A mouse or a pen, which (unlike a finger) the browser doesn't scroll with, and its main button or tip
        if (event.pointerType === "touch" || event.button !== 0) return;
        stopFling();
        drag = {
          pointerId: event.pointerId,
          along: along(event),
          across: across(event),
          scroll: scroll(),
          scrolling: false,
          samples: [],
        };
      };
      const onPointerMove = (event: PointerEvent) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        const moved = along(event) - drag.along;
        if (!drag.scrolling) {
          if (Math.abs(moved) < DRAG_SCROLL_THRESHOLD) return;
          // Across the scroll axis it's the feature's: resizing the panel
          if (Math.abs(across(event) - drag.across) > Math.abs(moved)) {
            drag = undefined;
            return;
          }
          drag.scrolling = true;
          element.setPointerCapture(event.pointerId);
          root.classList.add("drag-scrolling");
        }
        setScrollTo(drag.scroll - moved);
        drag.samples = [...drag.samples, { at: along(event), time: event.timeStamp }].filter(
          (sample) => event.timeStamp - sample.time < 100,
        );
      };
      const onPointerUp = (event: PointerEvent) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        const { scrolling, samples } = drag;
        drag = undefined;
        if (!scrolling) return;
        root.classList.remove("drag-scrolling");
        suppressClick = true;
        setTimeout(() => {
          suppressClick = false;
        }, 100);
        // Cancelled, as when the browser takes over to scroll it itself (as Safari does with an Apple Pencil)
        if (event.type === "pointercancel") return;
        // Flung: carry on at the speed it was let go, slowing down
        const first = samples[0];
        const last = samples[samples.length - 1];
        let velocity =
          first && last && last.time > first.time ? (-(last.at - first.at) / (last.time - first.time)) * 16 : 0;
        if (Math.abs(velocity) < 1 || prefersReducedMotion()) return;
        const step = () => {
          setScrollTo(scroll() + velocity);
          velocity *= FLING_FRICTION;
          flingRef.current = Math.abs(velocity) > 0.5 ? requestAnimationFrame(step) : undefined;
        };
        flingRef.current = requestAnimationFrame(step);
      };
      const onClick = (event: MouseEvent) => {
        if (!suppressClick) return;
        suppressClick = false;
        event.stopPropagation();
        event.preventDefault();
      };
      // A wheel or a touch takes over from a fling
      const onTakeOver = () => stopFling();
      element.addEventListener("pointerdown", onPointerDown);
      element.addEventListener("pointermove", onPointerMove);
      element.addEventListener("pointerup", onPointerUp);
      element.addEventListener("pointercancel", onPointerUp);
      element.addEventListener("wheel", onTakeOver, { passive: true });
      element.addEventListener("touchstart", onTakeOver, { passive: true });
      root.addEventListener("click", onClick, { capture: true });
      return () => {
        stopFling();
        element.removeEventListener("pointerdown", onPointerDown);
        element.removeEventListener("pointermove", onPointerMove);
        element.removeEventListener("pointerup", onPointerUp);
        element.removeEventListener("pointercancel", onPointerUp);
        element.removeEventListener("wheel", onTakeOver);
        element.removeEventListener("touchstart", onTakeOver);
        root.removeEventListener("click", onClick, { capture: true });
      };
    }, []);
    const horizontal = layout.axis === "horizontal";
    // The panel's length along its scroll axis
    const viewportLength = () => {
      const element = scrollRef.current;
      if (!element) return 0;
      return horizontal ? element.clientWidth : element.clientHeight;
    };
    const scrollOf = (element: HTMLElement) => (horizontal ? element.scrollLeft : element.scrollTop);
    const setScroll = (element: HTMLElement, value: number) => {
      if (horizontal) element.scrollLeft = value;
      else element.scrollTop = value;
    };

    // The panel's size as its props have it, for when it can't be measured (jsdom has no layout)
    const sizeFromProps = {
      width: edge === "bottom" ? window.innerWidth : extent,
      height: edge === "bottom" ? extent : window.innerHeight,
    };
    const sizeFromPropsRef = useRef(sizeFromProps);
    sizeFromPropsRef.current = sizeFromProps;
    const virtualizer = useVirtualizer({
      count: lineCount(layout),
      horizontal,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => lineStep(layout),
      paddingStart: layout.leadingSpace,
      overscan: 2,
      initialRect: sizeFromProps,
      observeElementRect: (instance, callback) =>
        observeElementRect(instance, (rect) => callback(rect.width && rect.height ? rect : sizeFromPropsRef.current)),
    });
    // biome-ignore lint/correctness/useExhaustiveDependencies: the lines' size is what these change
    useEffect(() => {
      virtualizer.measure();
    }, [layout.axis, layout.perLine, layout.tileWidth, layout.leadingSpace]);

    /**
     * Where a tile's middle is on screen, along both axes, for a given placement. Measured from the edge the panel pulls
     * out of, so a panel growing out of the bottom edge keeps a tile the same distance from it.
     */
    const screenMiddle = (placement: Placement, index: number) => {
      const { x, y } = tilePosition(placement.layout, index);
      const middle = { x: x + placement.layout.tileWidth / 2, y: y + placement.layout.tileHeight / 2 };
      if (placement.layout.axis === "horizontal") middle.x -= placement.scroll;
      else middle.y -= placement.scroll;
      // The tiles are laid out from the edge the panel pulls out of
      if (edge === "right") middle.x -= placement.layout.across;
      if (edge === "bottom") middle.y -= placement.extent;
      return middle;
    };

    const previousRef = useRef<Placement & { focusIndex: number }>();
    const morphRef = useRef<{ id: number; start: number; from: Placement } | undefined>();
    const morphIdRef = useRef(0);

    // Keep the focused tile where it was on screen, along the scroll axis, whenever the panel or its layout changes
    // biome-ignore lint/correctness/useExhaustiveDependencies: only these changing moves the tiles; the rest is read as they do
    useLayoutEffect(() => {
      const element = scrollRef.current;
      if (!element) return;
      const previous = previousRef.current;
      const length = viewportLength();
      let scroll: number;
      if (!previous || previous.extent === 0) {
        // Opening: the focused tile in the middle
        scroll = scrollOffsetFor(layout, focusIndex, length / 2, length);
      } else {
        const anchorIndex =
          followFocus || isInView(previous, previous.focusIndex) ? previous.focusIndex : middleOf(previous);
        const keptIndex = followFocus ? focusIndex : anchorIndex;
        const wanted = screenMiddle(previous, anchorIndex);
        // Where the kept tile's middle should be in the viewport for it to be at `wanted` on screen
        const placementAtZero = screenMiddle({ layout, extent, scroll: 0 }, keptIndex);
        const offset = horizontal ? placementAtZero.x - wanted.x : placementAtZero.y - wanted.y;
        const { x, y } = tilePosition(layout, keptIndex);
        const middle = horizontal ? x + layout.tileWidth / 2 : y + layout.tileHeight / 2;
        scroll = scrollOffsetFor(layout, keptIndex, middle - offset, length);
        if (layoutChanged(previous.layout, layout) && !prefersReducedMotion()) {
          morphRef.current = { id: ++morphIdRef.current, start: performance.now(), from: previous };
        }
      }
      setScroll(element, scroll);
      previousRef.current = { layout, extent, scroll: scrollOf(element), focusIndex };
      reportScroll();
    }, [layout, extent, focusIndex]);

    const onScrollChangeRef = useRef(onScrollChange);
    onScrollChangeRef.current = onScrollChange;
    const [scroll, setScrollState] = useState<ThumbnailPanelScroll>();
    const reportScroll = () => {
      const element = scrollRef.current;
      if (!element) return;
      const now = { scroll: scrollOf(element), viewport: viewportLength(), content: contentLength(layout) };
      onScrollChangeRef.current?.(now);
      if (scrollBar)
        setScrollState((previous) =>
          previous?.scroll === now.scroll && previous.viewport === now.viewport && previous.content === now.content
            ? previous
            : now,
        );
    };

    // Keep the placement current as the user scrolls, so the next change starts from where the tiles really are
    const onScroll = () => {
      const element = scrollRef.current;
      if (element && previousRef.current) previousRef.current = { ...previousRef.current, scroll: scrollOf(element) };
      reportScroll();
    };

    // The panel's length along a placement's scroll axis, which may not be the current one's
    const lengthAlong = (placement: Placement) => {
      const element = scrollRef.current;
      if (!element) return 0;
      if (placement.layout.axis === "horizontal") return element.clientWidth;
      return edge === "bottom" ? placement.extent : element.clientHeight;
    };
    const isInView = (placement: Placement, index: number) => {
      const middle = screenMiddle({ ...placement, extent: 0 }, index);
      const along = placement.layout.axis === "horizontal" ? middle.x : middle.y;
      return along >= 0 && along <= lengthAlong(placement);
    };
    const middleOf = (placement: Placement) => {
      const step = lineStep(placement.layout);
      const line = Math.floor((placement.scroll + lengthAlong(placement) / 2 - placement.layout.leadingSpace) / step);
      return Math.min(placement.layout.count - 1, Math.max(0, line * placement.layout.perLine));
    };

    // Tiles moving to a new layout, animated from where the old layout had them. Tiles rendered for the first time
    // part way through (scrolled into view by the change) come from where they would have been, for the time left.
    useLayoutEffect(() => {
      const morph = morphRef.current;
      const content = contentRef.current;
      const element = scrollRef.current;
      if (!morph || !content || !element) return;
      const elapsed = performance.now() - morph.start;
      if (elapsed >= MORPH_DURATION) {
        morphRef.current = undefined;
        return;
      }
      const now: Placement = { layout, extent, scroll: scrollOf(element) };
      for (const tile of content.querySelectorAll<HTMLElement>("[data-tile-index]")) {
        // Not every browser (or jsdom) can animate an element
        if (tile.dataset.morphId === String(morph.id) || typeof tile.animate !== "function") continue;
        tile.dataset.morphId = String(morph.id);
        const index = Number(tile.dataset.tileIndex);
        const from = screenMiddle(morph.from, index);
        const to = screenMiddle(now, index);
        const scaleX = morph.from.layout.tileWidth / layout.tileWidth;
        const scaleY = morph.from.layout.tileHeight / layout.tileHeight;
        tile.animate(
          [
            { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${scaleX}, ${scaleY})` },
            { transform: "none" },
          ],
          { duration: MORPH_DURATION - elapsed, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" },
        );
      }
    });

    // Scrolling to a tile animates itself: the browser's smooth scrolling never moved the panel (something cancels it)
    const scrollAnimationRef = useRef<number>();
    useEffect(
      () => () => {
        if (scrollAnimationRef.current) cancelAnimationFrame(scrollAnimationRef.current);
      },
      [],
    );
    const animateScrollTo = (target: number) => {
      const element = scrollRef.current;
      if (!element) return;
      if (scrollAnimationRef.current) cancelAnimationFrame(scrollAnimationRef.current);
      scrollAnimationRef.current = undefined;
      const from = scrollOf(element);
      if (prefersReducedMotion() || from === target) {
        setScroll(element, target);
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / SCROLL_DURATION);
        setScroll(element, from + (target - from) * (1 - Math.pow(1 - progress, 3)));
        scrollAnimationRef.current = progress < 1 ? requestAnimationFrame(step) : undefined;
      };
      scrollAnimationRef.current = requestAnimationFrame(step);
    };

    const scrollToIndex = useStableCallback((index: number, behavior: ScrollBehavior = "smooth") => {
      const element = scrollRef.current;
      if (!element) return;
      const length = viewportLength();
      const offset = scrollOffsetFor(layout, index, length / 2, length);
      if (behavior === "smooth") animateScrollTo(offset);
      else setScroll(element, offset);
    });
    const middleIndex = useStableCallback(() => middleOf(previousRef.current ?? { layout, extent, scroll: 0 }));
    const scrollToFraction = useStableCallback((fraction: number) => {
      const element = scrollRef.current;
      if (!element) return;
      setScroll(element, Math.max(0, Math.min(1, fraction)) * Math.max(0, contentLength(layout) - viewportLength()));
    });
    useImperativeHandle(ref, () => ({ scrollToIndex, middleIndex, scrollToFraction }), []);

    const virtualLines = virtualizer.getVirtualItems();
    const tilesPerLine = layout.perLine;
    const firstIndex = virtualLines.length ? virtualLines[0].index * tilesPerLine : 0;
    const lastIndex = virtualLines.length
      ? Math.min(layout.count - 1, (virtualLines[virtualLines.length - 1].index + 1) * tilesPerLine - 1)
      : -1;

    // The tiles actually in view (the virtualizer's range includes some either side)
    const reportVisibleRange = useStableCallback(() => {
      const element = scrollRef.current;
      if (!element || !onVisibleRangeChange) return;
      const step = lineStep(layout);
      const scroll = scrollOf(element);
      const firstLine = Math.max(0, Math.floor((scroll - layout.leadingSpace) / step));
      const lastLine = Math.max(firstLine, Math.floor((scroll + viewportLength() - layout.leadingSpace) / step));
      onVisibleRangeChange(
        Math.min(layout.count - 1, firstLine * tilesPerLine),
        Math.min(layout.count - 1, (lastLine + 1) * tilesPerLine - 1),
      );
    });
    // biome-ignore lint/correctness/useExhaustiveDependencies: any of these changes what's in view, or who's told
    useEffect(reportVisibleRange, [layout, onVisibleRangeChange, firstIndex, lastIndex, extent]);

    const tiles: React.ReactNode[] = [];
    for (let index = firstIndex; index <= lastIndex; index++) {
      const { x, y } = tilePosition(layout, index);
      tiles.push(renderTile(index, { left: x, top: y, width: layout.tileWidth, height: layout.tileHeight }));
    }

    const length = contentLength(layout);
    // The scroll bar: its thumb as long as the part in view is of the whole, where it's scrolled to, and dragged, scrolling
    // it as far as the thumb's moved
    const [trackLength, setTrackLength] = useState(0);
    const trackRef = useRef<HTMLDivElement>(null);
    const hasScrollBar = scrollBar && horizontal;
    useResizeObserver(
      () => trackRef.current,
      () => setTrackLength(trackRef.current?.clientWidth ?? 0),
      { enabled: hasScrollBar, deps: [hasScrollBar] },
    );
    const scrollable = !!scroll && scroll.content > scroll.viewport + 1;
    const thumbLength = scrollable
      ? Math.min(
          trackLength,
          Math.max(Math.min(SCROLL_THUMB_MIN_LENGTH, trackLength), (trackLength * scroll.viewport) / scroll.content),
        )
      : 0;
    const thumbAt = scrollable ? (scroll.scroll / (scroll.content - scroll.viewport)) * (trackLength - thumbLength) : 0;
    // When there's more or less to scroll (the tiles' size or number, or the rows, changing), the thumb moves and grows
    // or shrinks to its new place, rather than jumping there, as the tiles move to theirs. Scrolling moves it at once
    const thumbRef = useRef<HTMLDivElement>(null);
    const previousThumbRef = useRef<{ at: number; length: number; content: number }>();
    useLayoutEffect(() => {
      const previous = previousThumbRef.current;
      previousThumbRef.current = scrollable ? { at: thumbAt, length: thumbLength, content: scroll.content } : undefined;
      const thumb = thumbRef.current;
      if (!previous || !scrollable || !thumb || previous.content === scroll.content) return;
      if (previous.at === thumbAt && previous.length === thumbLength) return;
      if (prefersReducedMotion() || typeof thumb.animate !== "function") return;
      thumb.animate(
        [
          { left: `${previous.at}px`, width: `${previous.length}px` },
          { left: `${thumbAt}px`, width: `${thumbLength}px` },
        ],
        { duration: MORPH_DURATION, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" },
      );
    }, [thumbAt, thumbLength, scrollable, scroll?.content]);
    const thumbDragRef = useRef<{ pointerId: number; at: number; fraction: number }>();
    const thumbHandlers = {
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
        // Its own: not a pull of the panel
        event.stopPropagation();
        if (!scroll || (event.pointerType !== "touch" && event.button !== 0)) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const fraction = scroll.content > scroll.viewport ? scroll.scroll / (scroll.content - scroll.viewport) : 0;
        thumbDragRef.current = { pointerId: event.pointerId, at: event.clientX, fraction };
      },
      onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
        const drag = thumbDragRef.current;
        const element = scrollRef.current;
        if (!drag || drag.pointerId !== event.pointerId || !element) return;
        event.stopPropagation();
        const fraction = drag.fraction + (event.clientX - drag.at) / Math.max(1, trackLength - thumbLength);
        setScroll(element, Math.max(0, Math.min(1, fraction)) * Math.max(0, contentLength(layout) - viewportLength()));
      },
      onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
        event.stopPropagation();
        if (thumbDragRef.current?.pointerId === event.pointerId) thumbDragRef.current = undefined;
      },
      onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
        event.stopPropagation();
        thumbDragRef.current = undefined;
      },
    };

    // The tab's shown once the panel's been out. Until then (a pull just starting, or the feed overview's handle dragged
    // along the edge) there's nothing for it to be on
    const tabShownRef = useRef(false);
    if (extent > 0) tabShownRef.current = true;
    // Settling closed, it goes as soon as the panel's out of sight: easing, the panel's last pixel takes a while, and the
    // tab was left on nothing
    const tabGone = closing && extent < 1;
    /** The tab's on the panel's inner edge, in the middle, or inside it against its far edge */
    const renderTab = ({ farInset = 0, ...tabProps }: NonNullable<ThumbnailPanelProps["tab"]>) => (
      // Detached once the panel's closed under it, while it's still pulled
      <ThumbnailPanelTab
        {...tabProps}
        edge={edge}
        detached={extent <= 0}
        fadingOut={tabFadingOut}
        style={{
          [edge]: tabProps.inside ? extent - farInset - TAB_WIDTH : extent,
          ...(edge === "bottom"
            ? { left: "50%", transform: "translateX(-50%)" }
            : { top: "50%", transform: "translateY(-50%)" }),
        }}
      />
    );
    return (
      <div className={cx("thumbnail-panel-frame", frameClassName)} style={frameStyle}>
        {backdrop && (
          <div
            className="thumbnail-panel-backdrop"
            data-testid={backdrop["data-testid"]}
            style={{ opacity: backdrop.opacity }}
            // Its presses are its own: nothing underneath (the video's tap to play or pause) gets them
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              backdrop.onClick();
            }}
          />
        )}
        <div
          ref={rootRef}
          className={cx("ThumbnailPanel", `edge-${edge}`, className)}
          style={{ ...style, [edge === "bottom" ? "height" : "width"]: extent }}
          data-testid="ThumbnailPanel"
          {...pointerHandlers}
        >
          {header && <div className="thumbnail-panel-header">{header}</div>}
          <div
            className={cx("thumbnail-panel-scroll", { horizontal })}
            ref={scrollRef}
            onScroll={() => {
              onScroll();
              reportVisibleRange();
            }}
            // Here, not on the tiles: one scrolled out from under the pointer is taken away without being left
            onPointerOver={
              onTileHover &&
              ((event) => {
                if (event.pointerType === "touch") return;
                const tile =
                  event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tile-index]") : null;
                onTileHover(tile ? Number(tile.dataset.tileIndex) : null);
              })
            }
            onPointerLeave={onTileHover && (() => onTileHover(null))}
          >
            <div
              className="thumbnail-panel-content"
              ref={contentRef}
              // Laid out from the edge the panel pulls out of, so tiles keep their size as it's pulled about: an inner column
              // is cut off as it closes, rather than every tile shrinking
              style={
                horizontal
                  ? { width: length, height: "100%" }
                  : { height: length, width: layout.across, ...(edge === "right" ? { left: "auto", right: 0 } : {}) }
              }
            >
              {tiles}
            </div>
          </div>
          {hasScrollBar && (
            <div className="thumbnail-panel-scroll-bar" ref={trackRef} style={{ height: layout.crossEnd }}>
              {scrollable && (
                <div
                  ref={thumbRef}
                  className="scroll-thumb"
                  role="scrollbar"
                  aria-orientation="horizontal"
                  aria-valuenow={Math.round((100 * scroll.scroll) / Math.max(1, scroll.content - scroll.viewport))}
                  data-testid="ThumbnailPanel--scroll-thumb"
                  style={{ left: thumbAt, width: thumbLength }}
                  {...thumbHandlers}
                >
                  <span className="scroll-thumb-bar" />
                </div>
              )}
            </div>
          )}
        </div>
        {tab && tabShownRef.current && !tabGone && renderTab(tab)}
      </div>
    );
  },
);

ThumbnailPanel.displayName = "ThumbnailPanel";

export default ThumbnailPanel;
