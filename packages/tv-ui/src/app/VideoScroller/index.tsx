import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import "./VideoScroller.scss";
import MediaSlide from "../MediaSlide";
import cx from "classnames";
import { useTvConfig } from "../../config/tvConfig";
import { windowScroll, elementScroll } from "@tanstack/react-virtual";
import throttle from "throttleit";
import { clamp } from "../../shared/helpers";
import { getMostVisibleIndex } from "../mostVisibleIndex";
import { feedNavigation } from "../../features/feed/feed-store";
import { useMediaItems } from "../../features/feed/useMediaItems";
import { isCollapsed, isLoadedItem, nearestShownPosition } from "../../features/feed/feed-positions";
import { FEED_WINDOW_MARGIN, FEED_WINDOW_SIZE, feedWindow, nearWindowEdge } from "../../features/feed/feed-window";
import FeedPlaceholder from "../../features/feed/FeedPlaceholder";
import { useWindowSize } from "../../shared/hooks/useWindowSize";
import hashObject from "object-hash";
import { getLogger } from "@logtape/logtape";
import { useGlobalState } from "../../base/globalState";
import { useJumpListState } from "../../shared/state/jumpListState";
import { onShortcut } from "../../features/input/shortcut-actions/input";
import { useShallow } from "zustand/react/shallow";
import { useStableCallback } from "../../shared/hooks/useStableCallback";
import { useMountLogging } from "../../shared/hooks/useMountLogging";
import { useVirtualizer, useWindowVirtualizer } from "../../shared/hooks/useVirtualizer";

const logger = getLogger(["stash-tv", "VideoScroller"]);

interface VideoScrollerProps {}

// Its top is behind the status bar where the page is drawn there. @see docs/state-and-config.md § "Behind the status bar"
const mediaSlideHeight = "calc(var(--y-unit-large) * 100 + var(--status-bar-room))";

/** How far down a slide the feed's scrolled to when it's the current one: what's above is behind the status bar */
const statusBarRoom = () =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--status-bar-room")) || 0;

export type ScrollToIndexOptions = { behavior?: ScrollBehavior };

const VideoScroller: React.FC<VideoScrollerProps> = memo(() => {
  const {
    viewportRotation,
    showGuideOverlay,
    onlyShowMatchingOrientation,
    showDebuggingInfo,
    scenePreviewOnly,
    markerPreviewOnly,
    renderedMediaItemsBuffer,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      viewportRotation: state.viewportRotation,
      showGuideOverlay: !!state.showGuideOverlay,
      onlyShowMatchingOrientation: state.onlyShowMatchingOrientation,
      showDebuggingInfo: state.showDebuggingInfo,
      scenePreviewOnly: state.scenePreviewOnly,
      markerPreviewOnly: state.markerPreviewOnly,
      renderedMediaItemsBuffer: state.renderedMediaItemsBuffer,
      set: state.set,
    })),
  );
  // A rotated page scrolls its body rather than the window (see useViewportRotate.css)
  const isViewportRotated = viewportRotation !== 0 || showGuideOverlay;
  const { orientation } = useWindowSize();
  const rootElmRef = useRef<HTMLDivElement | null>(null);

  useMountLogging("VideoScroller");

  /* ------------------------ Handle loading new videos ----------------------- */

  const { positions, requestMediaItems, removeMediaItem, startIndex, clearFeedStart } = useMediaItems();
  const total = positions.length;
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  // Only a window of the feed's positions is laid out, so a big channel isn't taller than browsers allow. Most fit in
  // one window, which then never moves. @see docs/media-loading.md § "The feed's window"
  const [windowStartState, setWindowStart] = useState(0);
  const feedWindowRange = useMemo(() => {
    const start = Math.min(windowStartState, Math.max(0, total - FEED_WINDOW_SIZE));
    return { start, end: Math.min(total, start + FEED_WINDOW_SIZE) };
  }, [windowStartState, total]);

  // How many shown (not collapsed) positions come before each one in the window: a slide's place in the layout.
  // Collapsed positions take no room.
  const layoutSlots = useMemo(() => {
    const slots: (number | undefined)[] = [];
    let shown = 0;
    for (let position = feedWindowRange.start; position < feedWindowRange.end; position++) {
      if (isCollapsed(positions[position])) {
        slots.push(undefined);
      } else {
        slots.push(shown++);
      }
    }
    return slots;
  }, [positions, feedWindowRange]);
  const layoutSlotsRef = useRef({ slots: layoutSlots, start: feedWindowRange.start });
  layoutSlotsRef.current = { slots: layoutSlots, start: feedWindowRange.start };
  const layoutSlotOf = useCallback(
    (position: number) => layoutSlotsRef.current.slots[position - layoutSlotsRef.current.start],
    [],
  );

  const estimateSizeTesterElement = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    return () => {
      if (estimateSizeTesterElement.current) {
        estimateSizeTesterElement.current.remove();
        estimateSizeTesterElement.current = null;
      }
    };
  }, []);

  const previousEstimatedSizeRef = useRef<number | null>(null);

  const slideHeight = useCallback(() => {
    if (!estimateSizeTesterElement.current) {
      const el = document.createElement("div");
      el.style.height = mediaSlideHeight;
      el.style.position = "absolute";
      el.className = "VideoScroller--size-tester";
      el.style.visibility = "hidden";
      document.body.appendChild(el);
      estimateSizeTesterElement.current = el;
    }

    const itemHeight = estimateSizeTesterElement.current.offsetHeight;
    if (previousEstimatedSizeRef.current !== itemHeight) {
      logger.debug(`Updated estimated item height from ${previousEstimatedSizeRef.current} to ${itemHeight}`);
      previousEstimatedSizeRef.current = itemHeight;
    }

    return itemHeight;
  }, []);

  const sharedOptions = {
    count: feedWindowRange.end - feedWindowRange.start,
    debug: showDebuggingInfo.includes("virtualizer-debugging"),
    // We already render a few items either side of the current one so add a little buffer either side when
    // scrolling/resizing before we recalculate displayed items. This helps avoid rapidly unmounting and remounting
    // items when the user is scrolling or when the window is being resized.
    paddingStart: 100,
    paddingEnd: 100,
    // Collapsed positions take no room
    estimateSize: (index: number) => (layoutSlotsRef.current.slots[index] === undefined ? 0 : slideHeight()),
    overscan: renderedMediaItemsBuffer,
  };
  const windowRowVirtualizer = useWindowVirtualizer({
    ...sharedOptions,
    enabled: !isViewportRotated,
    scrollToFn: (...args) => {
      logger.debug(`Window virtualizer scrolling to height: ${args[0]}`);
      return windowScroll(...args);
    },
  });
  const elementRowVirtualizer = useVirtualizer({
    ...sharedOptions,
    enabled: isViewportRotated,
    getScrollElement: () => document.querySelector("body"),
    scrollToFn: (...args) => {
      logger.debug(`Element virtualizer scrolling to height: ${args[0]}`);
      return elementScroll(...args);
    },
  });

  const rowVirtualizer = isViewportRotated ? elementRowVirtualizer : windowRowVirtualizer;

  // The virtualizer keeps the sizes it measured, so it's told when positions collapse
  const collapsedKey = layoutSlots.map((slot) => (slot === undefined ? "c" : "")).join("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: positions collapsing is what changes their sizes
  useEffect(() => {
    rowVirtualizer.measure();
  }, [collapsedKey]);

  const [currentIndex, _setCurrentIndex] = useReducer(
    (currentState: number, newState: React.SetStateAction<number>) => {
      newState = typeof newState === "function" ? newState(currentState) : newState;
      return clamp(0, newState, total ? total - 1 : 0);
    },
    0,
  );

  /**
   * The currentIndex value in ref form for when it needs to be accessed in
   * async functions without being a dependency that causes re-renders.
   *
   * It's state may sometimes differ from currentIndex as the updating of currentIndex
   * is throttled to avoid excessive re-renders. However currentIndex should eventually
   * catch up to this value.
   * */
  const currentIndexRef = useRef(currentIndex);

  // A position to scroll to once the window has moved to it (see the layout effects below). Until then, it's the position
  // that moves count from: React may take a while to render the moved window, and a key can be pressed meanwhile.
  const pendingScrollRef = useRef<number | undefined>(undefined);

  // The position to move to when asked for `index`: never a collapsed one, which has no slide
  // (positionsRef rather than a dependency, so the throttle instance below stays stable as the feed changes --
  // recreating throttleit's returned closure resets its internal cooldown/pending timer state, which once orphaned
  // in-flight throttled index updates after a delete, so rapid scrolling seemed to stop responding)
  const resolvePosition = useCallback((index: React.SetStateAction<number>) => {
    const from = pendingScrollRef.current ?? currentIndexRef.current;
    const target = typeof index === "function" ? index(from) : index;
    return nearestShownPosition(positionsRef.current, from, target);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: made again as the page turns, for what observes the slides below to start again with the other virtualizer
  const setCurrentIndex = useMemo(() => {
    const throttledSetCurrentIndex = throttle((newIndex: number) => {
      logger.debug(`setCurrentIndex received: ${newIndex}`);
      _setCurrentIndex(newIndex);
    }, 100);
    return (newIndex: React.SetStateAction<number>) => {
      currentIndexRef.current = resolvePosition(newIndex);
      return throttledSetCurrentIndex(currentIndexRef.current);
    };
  }, [rowVirtualizer, resolvePosition]);

  const scrollSnappingReenableTimeoutRef = useRef<NodeJS.Timeout | undefined>();
  const scrollSnappingReenableTimeoutMs = 100;
  const reenableScrollSnappingSoon = useCallback(() => {
    clearTimeout(scrollSnappingReenableTimeoutRef.current);
    scrollSnappingReenableTimeoutRef.current = setTimeout(() => {
      scrollSnappingReenableTimeoutRef.current = undefined;
      rootElmRef.current?.classList.add("scrollSnappingEnabled");
    }, scrollSnappingReenableTimeoutMs);
  }, []);

  // Temporarily disable scroll snapping to help with bugs that occur when trying to programmatically scroll
  // when scroll snapping is on. Also if scroll snapping is enabled when page is loaded then iOS restores the scroll
  // position so we disable it for a short while at load to avoid this.
  const temporarilyDisableScrollSnapping = useCallback(() => {
    reenableScrollSnappingSoon();
    logger.debug("Temporarily disabling scroll snapping");
    rootElmRef.current?.classList.remove("scrollSnappingEnabled");
  }, [reenableScrollSnappingSoon]);

  // Delay reenabling scroll snapping if a scroll occurs within the timeout period
  useEffect(() => {
    const scrollHandler = () => {
      if (scrollSnappingReenableTimeoutRef.current) reenableScrollSnappingSoon();
    };
    window.addEventListener("scroll", scrollHandler);
    return () => window.removeEventListener("scroll", scrollHandler);
  }, [reenableScrollSnappingSoon]);
  // The slide last scrolled to instantly, so it can skip the transitions it has when it's scrolled to (see MediaSlide.scss)
  const [jumpedToIndex, setJumpedToIndex] = useState<number>();

  // When the feed last scrolled itself: what was seen on screen before then no longer says which slide is current
  const scrolledItselfAtRef = useRef(0);

  const scrollToIndex = useCallback(
    (index: React.SetStateAction<number>, options?: ScrollToIndexOptions) => {
      index = resolvePosition(index);
      // We don't use TanStack Virtual's `scrollToIndex()` here since it won't scroll to the position for an item that
      // isn't rendered yet + it seems to be a bit buggy around smooth scrolling since it scrolls then immediately
      // checks to see if it's finished scrolling and will try again if not (causing jumpiness).
      const container = rowVirtualizer.scrollElement;
      if (!container) return;
      const layoutSlot = layoutSlotOf(index);
      if (layoutSlot === undefined) return; // Outside the window: moveWindowTo() it first
      const newScrollTop = layoutSlot * slideHeight() + statusBarRoom();
      temporarilyDisableScrollSnapping();
      logger.debug(`Scrolling to index ${index} at height ${newScrollTop}`);
      // A smooth scroll may never finish while the page is hidden (e.g. watching in picture-in-picture from another
      // tab) which would stop the rendered slides keeping up with currentIndex as the feed auto-advances
      const behavior = document.hidden ? "instant" : (options?.behavior ?? "smooth");
      setJumpedToIndex(behavior === "instant" ? index : undefined);
      scrolledItselfAtRef.current = performance.now();
      rowVirtualizer.scrollElement?.scrollTo({ top: newScrollTop, behavior });
    },
    [rowVirtualizer, resolvePosition, layoutSlotOf, slideHeight, temporarilyDisableScrollSnapping],
  );

  // Keep the current slide where it is on screen when the layout before it changes (a position collapsing as its page
  // arrives). Runs before the window's own scroll below, which it leaves alone.
  const anchorRef = useRef<{ position: number; layoutSlot: number } | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the layout changing is what moves it
  useLayoutEffect(() => {
    const position = currentIndexRef.current;
    const layoutSlot = layoutSlotOf(position);
    const previous = anchorRef.current;
    anchorRef.current = layoutSlot === undefined ? undefined : { position, layoutSlot };
    if (pendingScrollRef.current !== undefined || !previous || layoutSlot === undefined) return;
    if (previous.position !== position || previous.layoutSlot === layoutSlot) return;
    logger.debug(`Layout before the current slide changed, scrolling by ${layoutSlot - previous.layoutSlot} slides`);
    temporarilyDisableScrollSnapping();
    rowVirtualizer.scrollElement?.scrollBy({
      top: (layoutSlot - previous.layoutSlot) * slideHeight(),
      behavior: "instant",
    });
  }, [layoutSlots]);

  // Once the window has moved, scroll to the position it moved for
  // biome-ignore lint/correctness/useExhaustiveDependencies: the window having moved is what it waits for
  useLayoutEffect(() => {
    const position = pendingScrollRef.current;
    if (position === undefined) return;
    pendingScrollRef.current = undefined;
    scrollToIndex(position, { behavior: "instant" });
    setCurrentIndex(position);
  }, [feedWindowRange.start]);

  const moveWindowTo = useCallback(
    (position: number) => {
      const { start } = feedWindow(positionsRef.current.length, position, FEED_WINDOW_SIZE);
      logger.debug(`Moving the feed's window to start at ${start}, for position ${position}`);
      if (start === feedWindowRange.start) {
        // Also calls off a move to elsewhere that hasn't been rendered yet
        pendingScrollRef.current = undefined;
        setWindowStart(start);
        scrollToIndex(position, { behavior: "instant" });
        setCurrentIndex(position);
        return;
      }
      pendingScrollRef.current = position;
      setWindowStart(start);
    },
    [feedWindowRange.start, scrollToIndex, setCurrentIndex],
  );

  /** Move to a position (not a collapsed one), moving the window if it's outside it */
  const moveToPosition = useCallback(
    (position: number, options?: ScrollToIndexOptions) => {
      const isInWindow = position >= feedWindowRange.start && position < feedWindowRange.end;
      // With the window already about to move, scrolling the one laid out now would be undone when it does
      if (!isInWindow || pendingScrollRef.current !== undefined) {
        moveWindowTo(position);
        return;
      }
      scrollToIndex(position, options);
      setCurrentIndex(position);
    },
    [feedWindowRange, moveWindowTo, scrollToIndex, setCurrentIndex],
  );

  /** Move to a position straight away, wherever it is, loaded or not */
  const goToPosition = useStableCallback((position: number) => {
    const target = resolvePosition(position);
    requestMediaItems(target - 2, target + 5);
    moveToPosition(target, { behavior: "instant" });
  });

  // The page starts scrolled to its top, which is above where the first slide goes if it's behind the status bar
  const hasSlides = total > 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only once there are slides, not whenever the layout changes
  useLayoutEffect(() => {
    if (hasSlides && statusBarRoom()) scrollToIndex((currentIndex) => currentIndex, { behavior: "instant" });
  }, [hasSlides]);

  // Move to the item the feed starts at (e.g. the scene Stash was playing from a queue), once it's loaded
  useEffect(() => {
    if (startIndex === undefined) return;
    goToPosition(startIndex);
    clearFeedStart();
  }, [startIndex, clearFeedStart]);

  // Jumps asked for from outside the scroller (the feed overview)
  const jumpRequest = feedNavigation.useJumpRequest();
  useEffect(() => {
    if (!jumpRequest) return;
    feedNavigation.clearJumpRequest();
    goToPosition(jumpRequest.position);
  }, [jumpRequest]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the feed changing length can need more of it loaded, with the slide the same
  useEffect(() => {
    logger.debug(`currentIndex changed to ${currentIndex}`);
    feedNavigation.setCurrentPosition(currentIndex);
    requestMediaItems(currentIndex - 2, currentIndex + 5);
  }, [currentIndex, total, requestMediaItems]);

  // Move the window along once scrolling has brought the current slide near its edge (only in a channel bigger
  // than the window, after scrolling a long way). The latest position, as currentIndex is throttled: after a jump
  // moves the window, currentIndex can still be the position jumped from, outside it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: looked at again as the current slide changes, though its latest position is what counts
  useEffect(() => {
    const position = currentIndexRef.current;
    if (rowVirtualizer.isScrolling || pendingScrollRef.current !== undefined) return;
    if (position < feedWindowRange.start || position >= feedWindowRange.end) return;
    if (!nearWindowEdge(feedWindowRange, total, position, FEED_WINDOW_MARGIN)) return;
    moveWindowTo(position);
  }, [currentIndex, rowVirtualizer.isScrolling, feedWindowRange, total]);

  // Shared so things outside the slides (e.g. the UI auto-hide) know which slide is current
  const currentEntry = positions[currentIndex];
  const currentMediaItemId = isLoadedItem(currentEntry) ? currentEntry.id : null;
  useEffect(() => {
    useGlobalState.getState().set("currentMediaItemId", currentMediaItemId);
  }, [currentMediaItemId]);
  useEffect(() => () => useGlobalState.getState().set("currentMediaItemId", null), []);

  // Capturing keys so we can stop them propagating to the video player, which treats arrow keys as seek commands
  useEffect(
    () =>
      onShortcut(
        "press",
        (trigger) => {
          // While a seek key's held, ↑ and ↓ are chords with it (← + ↑), changing the seek speed instead
          const action = trigger.match(["next", "previous", "first", "last"]);
          logger.debug(`VideoScroller shortcut; source=${trigger.source} action=${action}`);
          if (!action) return;
          // The feed overview's thumbnails take them while they're showing (see FeedOverview)
          if (useGlobalState.getState().thumbnailPanel?.kind === "feed") return;
          if (action === "first" || action === "last") {
            changeItemHandlerRef.current(action === "first" ? 0 : positionsRef.current.length - 1, {
              behavior: "instant",
            });
            trigger.preventDefault();
            return;
          }
          // ...and the jump, skim and speed lists take next and previous (see useShortcutSeeking)
          if (useJumpListState.getState().list) return;
          changeItemHandlerRef.current((prevIndex) => prevIndex + (action === "next" ? 1 : -1), {
            behavior: "instant",
          });
          trigger.preventDefault();
        },
        { capture: true },
      ),
    [],
  );

  useEffect(
    () =>
      onShortcut("press", (trigger) => {
        if (trigger.match(["toggle-crt"])) setTvConfig("crtEffect", (prev) => !prev);
      }),
    [setTvConfig],
  );

  // Keep the current slide on screen when the window's resized: the scroll position is in pixels, so a change in the
  // slides' height moves it by that much for every slide before the current one. @see docs/media-loading.md § "Resizing"
  // (Its own ref, not previousEstimatedSizeRef: the virtualizer can measure the new height first, during a quick drag)
  const heightScrolledForRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    heightScrolledForRef.current = slideHeight();
    const restoreScrollPosition = () => {
      const height = slideHeight();
      if (heightScrolledForRef.current === height) return;
      heightScrolledForRef.current = height;
      scrollToIndex((currentIndex) => currentIndex, { behavior: "instant" });
      // The virtualizer only hears of the new scroll position from its scroll event, after it's rendered with the new
      // sizes. Far down the feed, that offset with those sizes put its range past the current slide, remounting it.
      const scrollElement = rowVirtualizer.scrollElement;
      if (scrollElement) {
        rowVirtualizer.scrollOffset = scrollElement instanceof Window ? scrollElement.scrollY : scrollElement.scrollTop;
      }
      rowVirtualizer.measure();
    };

    window.addEventListener("resize", restoreScrollPosition);
    return () => {
      window.removeEventListener("resize", restoreScrollPosition);
    };
  }, [scrollToIndex, rowVirtualizer, slideHeight]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the page turning is what it follows
  useEffect(() => {
    // Restore scroll position after items have been resized for the page's new rotation
    scrollToIndex((currentIndex) => currentIndex, { behavior: "instant" });
  }, [viewportRotation, isViewportRotated]);

  const observerRef = useRef<IntersectionObserver | null>(null);
  const mutationObserverRef = useRef<MutationObserver | null>(null);
  const observedElementsRef = useRef<Map<Element, number>>(new Map());

  // Update the currentIndex when scrolling
  useEffect(() => {
    observerRef.current = new IntersectionObserver(
      (entries) => {
        // Read when the callback runs: a delete changes the index of the slides after it without remounting them
        const indexOf = (target: Element) => {
          const index = parseInt(target.getAttribute("data-index") ?? "", 10);
          return isNaN(index) ? undefined : index;
        };
        const mostVisible = getMostVisibleIndex(entries, indexOf, scrolledItselfAtRef.current);
        if (!mostVisible || mostVisible.index === currentIndexRef.current) return;

        // Only update if we found a valid entry with enough visibility
        if (mostVisible.visibility > 0.3) {
          setJumpedToIndex(undefined);
          setCurrentIndex(mostVisible.index);
        }
      },
      {
        threshold: [0, 0.25, 0.5, 0.75, 1],
        rootMargin: "0px",
      },
    );

    // Set up a function to refresh which elements are being observed
    const updateObservedElements = () => {
      const observer = observerRef.current;
      if (!observer) return;

      // Clear previous observations
      observedElementsRef.current.forEach((_, element) => {
        observer.unobserve(element);
      });
      observedElementsRef.current.clear();

      // Find all rendered slides and observe them
      document.querySelectorAll(".VideoScroller > [data-index]").forEach((element) => {
        const indexAttr = element.getAttribute("data-index");
        if (indexAttr !== null) {
          const index = parseInt(indexAttr, 10);
          if (!isNaN(index)) {
            observedElementsRef.current.set(element, index);
            observer.observe(element);
          }
        }
      });
    };

    // Initial setup of observed elements
    const initialUpdate = setTimeout(updateObservedElements, 100); // Short delay to ensure DOM elements are rendered

    // Set up a mutation observer to detect when the DOM changes
    mutationObserverRef.current = new MutationObserver(updateObservedElements);

    // Start observing the container for DOM changes
    const container = document.querySelector(".VideoScroller");
    if (container) {
      mutationObserverRef.current.observe(container, {
        childList: true,
        subtree: false,
        attributes: false,
      });
    }

    const observer = observerRef.current;
    return () => {
      // Or it runs after unmounting: in tests, once the page has been torn down
      clearTimeout(initialUpdate);
      if (observer) {
        observer.disconnect();
      }
      if (mutationObserverRef.current) {
        mutationObserverRef.current.disconnect();
      }
    };
  }, [setCurrentIndex]);

  // Freeze the list of items to render while changing orientation and switching virtualizers
  // to avoid unmounting and remounting all items which would loose video playback state.
  // This is a fairly ugly solution for that but it works.
  const [itemsToRenderFrozen, setItemsToRenderFrozen] = useState(false);
  const itemsToRenderFrozenRef = useRef(false);
  const previousViewportRotationRef = useRef<string | undefined>(undefined);
  const viewportKey = `${viewportRotation} ${isViewportRotated}`;
  if (previousViewportRotationRef.current !== viewportKey) {
    const previousViewportRotation = previousViewportRotationRef.current;
    previousViewportRotationRef.current = viewportKey;
    if (previousViewportRotation !== undefined) {
      setItemsToRenderFrozen(true);
      itemsToRenderFrozenRef.current = true;
      setTimeout(() => {
        setItemsToRenderFrozen(false);
        itemsToRenderFrozenRef.current = false;
      }, 100);
    }
  }
  const previousItemIndexesToRenderRef = useRef<number[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new list only when the slides in it change, not whenever the virtualizer makes one
  const itemIndexesToRender = useMemo(() => {
    logger.trace(
      `Calculating items to render. Frozen: ${itemsToRenderFrozen}, Virtual items: ${rowVirtualizer
        .getVirtualItems()
        .map((v) => v.index)
        .join(", ")}`,
    );
    if (itemsToRenderFrozenRef.current && previousItemIndexesToRenderRef.current) {
      return previousItemIndexesToRenderRef.current;
    }
    const newItemIndexesToRender = rowVirtualizer.getVirtualItems().map((v) => v.index + feedWindowRange.start);
    previousItemIndexesToRenderRef.current = newItemIndexesToRender;
    return newItemIndexesToRender;
  }, [
    rowVirtualizer
      .getVirtualItems()
      .map((v) => v.index)
      .join(","),
    feedWindowRange.start,
    itemsToRenderFrozen,
  ]);

  const changeItemHandler = useCallback(
    (newIndex: React.SetStateAction<number>, scrollOptions?: ScrollToIndexOptions) =>
      moveToPosition(resolvePosition(newIndex), scrollOptions),
    [resolvePosition, moveToPosition],
  );

  const changeItemHandlerRef = useRef(changeItemHandler);
  changeItemHandlerRef.current = changeItemHandler;

  // Each layout slot's style, kept so a memoised slide isn't re-rendered by a new but equal style when the feed changes
  const showOnscreenInfo = showDebuggingInfo.includes("onscreen-info");
  const slideStylesRef = useRef(new Map<string, React.CSSProperties>());
  const slideStyle = (layoutSlot: number, position: number) => {
    const key = showOnscreenInfo ? `${layoutSlot}:${position}:${position === currentIndex}` : `${layoutSlot}`;
    let style = slideStylesRef.current.get(key);
    if (!style) {
      style = {
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: mediaSlideHeight,
        transform: `translateY(calc(${mediaSlideHeight} * ${layoutSlot}))`,
        ...(showOnscreenInfo
          ? {
              backgroundColor: `hsl(${(position * 37) % 360}, 70%, 50%)`,
              border: `10px ${position === currentIndex ? "black" : "transparent"} dashed`,
            }
          : {}),
      };
      slideStylesRef.current.set(key, style);
    }
    return style;
  };

  /* -------------------------------- Component ------------------------------- */

  // ? Added tabIndex to container to satisfy accessible scroll region.
  return (
    <div
      className={cx("VideoScroller", { scrollSnappingEnabled: !scrollSnappingReenableTimeoutRef.current })}
      data-testid="VideoScroller--container"
      tabIndex={0}
      ref={rootElmRef}
      style={{ height: rowVirtualizer.getTotalSize() }}
    >
      {showDebuggingInfo.includes("onscreen-info") && (
        <div className="debugStats">
          {rowVirtualizer.isScrolling ? "Scrolling" : "Not Scrolling"} ({positions.filter(isLoadedItem).length} of{" "}
          {total} media loaded, window {feedWindowRange.start}–{feedWindowRange.end})
          {onlyShowMatchingOrientation && ` limiting to ${orientation} orientation`}
        </div>
      )}
      {layoutSlots.map((layoutSlot, i) => {
        // Collapsed positions have no slide
        if (layoutSlot === undefined) return null;
        const position = feedWindowRange.start + i;
        const entry = positions[position];
        const style = slideStyle(layoutSlot, position);
        if (itemIndexesToRender.includes(position)) {
          if (isLoadedItem(entry)) {
            return (
              <MediaSlide
                changeItemHandler={changeItemHandler}
                removeMediaItem={removeMediaItem}
                isCurrentVideo={position === currentIndex}
                className={cx({ "jumped-to": position === jumpedToIndex })}
                currentIndex={currentIndex}
                index={position}
                isLast={position === total - 1}
                key={hashObject([entry.id, scenePreviewOnly, markerPreviewOnly])}
                mediaItemRef={entry}
                style={style}
                currentlyScrolling={rowVirtualizer.isScrolling}
              />
            );
          }
          return (
            <FeedPlaceholder
              key={`placeholder-${position}`}
              index={position}
              style={style}
              onRetry={() => requestMediaItems(position, position)}
            />
          );
        }
        return (
          <div key={isLoadedItem(entry) ? entry.id : `dummy-${position}`} className="dummy-video-item" style={style} />
        );
      })}
    </div>
  );
});

VideoScroller.displayName = "VideoScroller";

export default VideoScroller;
