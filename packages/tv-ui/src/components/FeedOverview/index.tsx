import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import cx from "classnames";
import { ChevronLeft, ChevronRight } from "react-bootstrap-icons";
import { useMediaItems, useCurrentFeedPosition, useFeedSourceKey, jumpToPosition, type MediaItemRef, type FeedEntry } from "../../hooks/useMediaItems";
import { isLoadedItem } from "../../helpers/feed-positions";
import { useLiveMediaItem } from "../../hooks/useLiveMediaItem";
import { useUiVisible } from "../../hooks/useUiVisible";
import { useWindowSize } from "../../hooks/useWindowSize";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import { useSafeInsets } from "../../hooks/useSafeInsets";
import { useDraftValue } from "../../hooks/useDraftValue";
import { useLatest } from "react-use";
import { onShortcut } from "../../helpers/shortcut-actions/input";
import { useMediaItemFilters } from "../../hooks/useMediaItemFilters";
import { useTvConfig } from "../../store/tvConfig";
import { useGlobalState } from "../../store/globalState";
import { clamp } from "../../helpers";
import {
  HANDLE_MIN_LENGTH,
  acrossFor,
  columnsFor,
  handleLength,
  gridLayout,
  rubberBandBetween,
  rubberBandToWhole,
  scrollOffsetFor,
  spreadAcross,
} from "../../helpers/thumbnail-panel";
import { getChannelName } from "../channels/channel-config";
import ThumbnailPanel, { ThumbnailPanelHandle, ThumbnailPanelScroll } from "../ThumbnailPanel";
import ThumbnailPanelHeader from "../ThumbnailPanelHeader";
import { mediaItemThumbnail, shownIndexOf, shownPositions } from "./feed-overview-items";
import { useActionButtonsBeside } from "./useActionButtonsBeside";
import HandleBar from "./HandleBar";
import EdgeTab from "../EdgeTab";
import "./FeedOverview.scss";

/** How far a press must move before it counts as a drag, and which way */
const DRAG_THRESHOLD = 5
/** How long what's shown waits for the pointer or the panel to settle before fetching it */
const FETCH_DELAY = 150
/** How long the panel takes to settle on a level when let go */
const SETTLE_DURATION = 220
/** How much of the way to where a pull has it the panel moves each frame, so it eases over a rubber band's give */
const PULL_FOLLOW = 0.45
/** Thumbnails are about as tall as a widescreen video */
const THUMBNAIL_ASPECT = 9 / 16
/** Room at the top of the panel for its header, until it's measured (it's taller when it wraps) */
const HEADER_HEIGHT = 64
/**
 * How wide the tab on the panel's edge is, and how long for some buttons: 44px each, and 14px either side. Its sides
 * curve out over longer than that, so its corners are gentle. The buttons share all of it, curves and all
 */
const TAB_WIDTH = 28
const TAB_BUTTON_LENGTH = 44
const TAB_CURVE_LENGTH = 22
const tabLength = (buttons: number) => buttons * TAB_BUTTON_LENGTH + 2 * 14
/** The handle takes presses this far above and below its bar */
const HANDLE_HIT_MARGIN = 8
/** The thumbnail size's range, as a fraction of the screen's shorter side */
export const FEED_OVERVIEW_SIZE_RANGE = [0.14, 0.5] as const

/** How many columns the panel shows: none (closed), a number of them, or the grid filling the screen */
type PanelColumns = number | "grid"
/** Where a pull can settle: closed, each number of columns that fits, and the grid */
type Stop = { columns: PanelColumns, extent: number }

type Drag = {
  pointerId: number;
  x: number;
  y: number;
  extent: number;
  /** "pull" resizes the panel, "jump" moves through the channel. "scroll" leaves the press to the panel's scrolling */
  mode: "undecided" | "pull" | "jump" | "scroll";
  /** Whether a vertical drag jumps (from the handle) or is left to scroll (from the edge or the panel) */
  verticalJumps: boolean;
  /** Where on the handle it was pressed, from its top: dragging the open panel's scroll thumb keeps that spot under the pointer */
  grabOffset: number;
  /** The stop a pull is nearest */
  stop?: number;
  /** Which way it was last moving (along x for a pull, y for a jump), and where it was then: a rubber band gives way
   * all the way to the stop it's heading for */
  direction: number;
  lastAt: number;
  /** What a press that doesn't move does */
  onTap?: () => void;
}

/**
 * Where the feed is, and a way to go anywhere in it: a handle on the screen's edge (the left with the left-handed UI)
 * whose height is the current position in the channel. Dragging it up or down jumps through the channel. Pulling it,
 * or the edge, into the screen pulls out a column of thumbnails, then more, then a grid.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */
const FeedOverview: React.FC = () => {
  const { positions, requestMediaItems } = useMediaItems();
  const currentPosition = useCurrentFeedPosition();
  const { shown: uiShown, uiIdle } = useUiVisible();
  const { leftHandedUi, forceLandscape, feedOverviewThumbnailSize: savedThumbnailSize, set: setTvConfig } = useTvConfig();
  // Shown as it's dragged or pinched, saved once it's still
  const [feedOverviewThumbnailSize, setThumbnailSize] = useDraftValue(savedThumbnailSize, size => setTvConfig("feedOverviewThumbnailSize", size));
  const thumbnailPanel = useGlobalState(state => state.thumbnailPanel);
  const setGlobalState = useGlobalState(state => state.set);
  const { width: viewportWidth, height: viewportHeight } = useWindowSize();
  const insets = useSafeInsets();
  const edge = leftHandedUi ? "left" : "right";
  const inwards = leftHandedUi ? 1 : -1; // Which way along x is into the screen

  const shown = useMemo(() => shownPositions(positions), [positions]);
  const currentShownIndex = shownIndexOf(shown, currentPosition);

  // Sizes. The thumbnails are the size set; pulling the panel out adds columns of them, until the grid fills the
  // screen, inside its safe area
  const tileSize = feedOverviewThumbnailSize * Math.min(viewportWidth, viewportHeight);
  const edgeInset = leftHandedUi ? insets.left : insets.right;
  const farInset = leftHandedUi ? insets.right : insets.left;
  const fullExtent = viewportWidth;
  const fullAcross = Math.max(1, fullExtent - insets.left - insets.right);
  const gridColumns = columnsFor(fullAcross, tileSize);
  const stops = useMemo(() => {
    const list: Stop[] = [{ columns: 0, extent: 0 }];
    for (let columns = 1; columns < gridColumns; columns++) {
      const extent = acrossFor(columns, tileSize) + edgeInset;
      if (extent >= fullExtent) break;
      list.push({ columns, extent });
    }
    list.push({ columns: "grid", extent: fullExtent });
    return list;
  }, [gridColumns, tileSize, edgeInset, fullExtent]);
  const stopIndexFor = (columns: PanelColumns) => {
    if (columns === 0) return 0;
    const index = stops.findIndex(stop => stop.columns === columns);
    return index === -1 ? stops.length - 1 : index;
  };

  const panelColumns: PanelColumns = thumbnailPanel?.kind === "feed" ? thumbnailPanel.columns : 0;
  const setPanelColumns = useCallback((columns: PanelColumns) => {
    setGlobalState("thumbnailPanel", columns === 0 ? null : { kind: "feed", columns });
  }, [setGlobalState]);
  const stateStop = stops[stopIndexFor(panelColumns)];

  // How far the panel is pulled out: its stop's extent, or where a pull has it, easing between them
  const [extent, setExtent] = useState(0);
  const extentRef = useRef(0);
  extentRef.current = extent;
  const dragRef = useRef<Drag>();
  const [dragging, setDragging] = useState(false);
  const animationRef = useRef<number>();
  const settleTo = useCallback((target: number) => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    animationRef.current = undefined;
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
  }, []);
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
  useEffect(() => () => { if (animationRef.current) cancelAnimationFrame(animationRef.current) }, []);
  // Follow the columns when they're set from elsewhere (closing, the shortcut, another panel opening), easing there. A
  // change of size keeps the columns, and follows it straight away, as it's dragged
  const settledColumnsRef = useRef(panelColumns);
  useLayoutEffect(() => {
    if (dragRef.current?.mode === "pull") return;
    const sameColumns = settledColumnsRef.current === panelColumns && !animationRef.current && extentRef.current > 0;
    settledColumnsRef.current = panelColumns;
    if (sameColumns) setExtent(stateStop.extent);
    else settleTo(stateStop.extent);
  }, [stateStop.extent, panelColumns]);

  // Close it when the channel or its filter changes
  const { activeChannel, availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters();
  const feedSourceKey = useFeedSourceKey();
  const previousSourceKeyRef = useRef(feedSourceKey);
  useEffect(() => {
    if (previousSourceKeyRef.current === feedSourceKey) return;
    previousSourceKeyRef.current = feedSourceKey;
    if (useGlobalState.getState().thumbnailPanel?.kind === "feed") setPanelColumns(0);
  }, [feedSourceKey]);

  // The overview goes when the feed's emptied (e.g. while the channel changes), and its panel with it
  useEffect(() => () => {
    if (useGlobalState.getState().thumbnailPanel?.kind === "feed") useGlobalState.getState().set("thumbnailPanel", null);
  }, []);

  const open = extent > 0;
  const isFull = extent >= fullExtent - 1;
  // The columns laid out: the stop a pull is nearest (one column while it's nearest closed, peeking), otherwise the
  // stop it's at or settling on. Closing keeps the columns it had while it slides away.
  const [pullStop, setPullStop] = useState<number>();
  const lastOpenStopRef = useRef<Stop>();
  const layoutStop = pullStop !== undefined
    ? (pullStop === 0 ? stops[Math.min(1, stops.length - 1)] : stops[pullStop])
    : stateStop.columns !== 0 ? stateStop : lastOpenStopRef.current ?? stops[1];
  lastOpenStopRef.current = layoutStop;
  const layoutColumns = layoutStop.columns === "grid" ? gridColumns : Math.max(1, layoutStop.columns);
  const layoutAcross = layoutStop.columns === "grid" ? fullAcross : acrossFor(layoutColumns, tileSize);
  // Spread across the panel as it is: while it's pulled about, or settling, the columns stay the same size, centred
  // and evenly spaced
  const panelAcross = Math.max(0, extent - edgeInset - (isFull ? farInset : 0));
  const [headerHeight, setHeaderHeight] = useState(HEADER_HEIGHT);
  const layout = useMemo(
    () => spreadAcross(gridLayout(shown.length, layoutAcross, layoutColumns, THUMBNAIL_ASPECT, headerHeight), panelAcross),
    [shown.length, layoutAcross, layoutColumns, panelAcross, headerHeight]
  );

  const panelRef = useRef<ThumbnailPanelHandle>(null);
  const [visibleRange, setVisibleRange] = useState<[number, number]>();
  const [panelScroll, setPanelScroll] = useState<ThumbnailPanelScroll>();
  useEffect(() => { if (!open) setPanelScroll(undefined) }, [open]);
  // Fetch the thumbnails in view once the panel's settled, rather than every page flung past
  useEffect(() => {
    if (!visibleRange || !open) return;
    const [first, last] = visibleRange;
    const from = shown[first];
    const to = shown[last];
    if (from === undefined || to === undefined) return;
    const timeout = setTimeout(() => requestMediaItems(from, to), FETCH_DELAY);
    return () => clearTimeout(timeout);
  }, [visibleRange, open, shown, requestMediaItems]);

  // Where the handle's being dragged to while the panel's closed: the shown index it'll jump to, and where it's shown,
  // held to that index by a rubber band
  const [jump, setJump] = useState<{ target: number, shownAt: number }>();
  const [handleHovered, setHandleHovered] = useState(false);
  const jumpTarget = jump?.target;
  const jumpTargetPosition = jumpTarget === undefined ? undefined : shown[jumpTarget];
  useEffect(() => {
    if (open || jumpTargetPosition === undefined || positions[jumpTargetPosition] !== undefined) return;
    const timeout = setTimeout(() => requestMediaItems(jumpTargetPosition, jumpTargetPosition), FETCH_DELAY);
    return () => clearTimeout(timeout);
  }, [open, jumpTargetPosition, positions, requestMediaItems]);

  // The handle. Closed it's as long as the channel is short: the whole track for one item, half for two, then towards
  // a minimum. Open it's the panel's scroll thumb, as long as the part of the panel in view, and gone if it all fits.
  const trackRef = useRef<HTMLDivElement>(null);
  const [track, setTrack] = useState({ top: 0, height: 0 });
  useResizeObserver(
    () => trackRef.current,
    () => setTrack({ top: trackRef.current?.offsetTop ?? 0, height: trackRef.current?.offsetHeight ?? 0 }),
    { deps: [shown.length > 0, isFull] },
  );
  const scrollable = !!panelScroll && panelScroll.content > panelScroll.viewport + 1;
  const handleHeight = open
    ? (scrollable ? clamp(Math.min(HANDLE_MIN_LENGTH, track.height), track.height * panelScroll.viewport / panelScroll.content, track.height) : 0)
    : handleLength(track.height, shown.length);
  const handleFraction = open
    ? (scrollable ? panelScroll.scroll / (panelScroll.content - panelScroll.viewport) : 0)
    : shown.length > 1 ? (jump?.shownAt ?? currentShownIndex) / (shown.length - 1) : 0;
  const handleTop = clamp(0, handleFraction, 1) * Math.max(0, track.height - handleHeight);
  /** How far through the track `clientY` is, for the handle's middle (or the spot it was grabbed) to be there */
  const trackFractionAt = (clientY: number, grabOffset = handleHeight / 2) =>
    clamp(0, (clientY - track.top - grabOffset) / Math.max(1, track.height - handleHeight), 1);

  // Where the handle's level with the current slide's action buttons, its hit area stops short of them, so they
  // can still be pressed all the way to their edge. What it shows isn't cut off: the tab slid out on hover goes over them
  const buttonsBeside = useActionButtonsBeside(edge, !open && uiShown && !dragging, [currentPosition, leftHandedUi]);
  const handleClipPath = (() => {
    if (!buttonsBeside || open || dragging) return undefined;
    const hitTop = track.top + handleTop - HANDLE_HIT_MARGIN;
    const hitHeight = handleHeight + 2 * HANDLE_HIT_MARGIN;
    const top = clamp(0, buttonsBeside.top - hitTop, hitHeight);
    const bottom = clamp(0, buttonsBeside.bottom - hitTop, hitHeight);
    // From the track's edge (which is inside the safe area) to the buttons
    const reach = Math.max(0, buttonsBeside.reach - edgeInset);
    if (bottom <= top) return undefined;
    return edge === "right"
      ? `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 ${bottom}px, calc(100% - ${reach}px) ${bottom}px, calc(100% - ${reach}px) ${top}px, 0 ${top}px)`
      : `polygon(0 0, 100% 0, 100% ${top}px, ${reach}px ${top}px, ${reach}px ${bottom}px, 100% ${bottom}px, 100% 100%, 0 100%)`;
  })();

  /**
   * `captureAtOnce`: the handle and the edge are small, so a quick drag leaves them before it's decided which way it's
   * going: they keep the pointer from the start. The panel waits, so a tap on a thumbnail is still the thumbnail's.
   */
  const startDrag = (event: React.PointerEvent<HTMLElement>, verticalJumps: boolean, captureAtOnce: boolean, onTap?: () => void) => {
    if (event.pointerType !== "touch" && event.button !== 0) return;
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    animationRef.current = undefined;
    if (captureAtOnce) event.currentTarget.setPointerCapture(event.pointerId);
    const grabOffset = clamp(0, event.clientY - (track.top + handleTop), handleHeight);
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, extent: extentRef.current, mode: "undecided", verticalJumps, grabOffset, onTap, direction: 0, lastAt: 0 };
  };
  const moveDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.mode === "undecided") {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.mode = Math.abs(dx) > Math.abs(dy) ? "pull" : drag.verticalJumps ? "jump" : "scroll";
      if (drag.mode === "scroll") return;
      // Keep the pointer once it's ours, so a pull or jump carries on wherever it goes
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
      drag.lastAt = drag.mode === "pull" ? drag.x * inwards : drag.y;
    }
    // Which way it's heading, ignoring a pixel's wobble
    const at = drag.mode === "pull" ? event.clientX * inwards : event.clientY;
    if (Math.abs(at - drag.lastAt) >= 1) {
      drag.direction = Math.sign(at - drag.lastAt);
      drag.lastAt = at;
    }
    if (drag.mode === "pull") {
      // Held to the nearest stop by a rubber band, until it's nearer the next
      const pulled = clamp(0, drag.extent + (event.clientX - drag.x) * inwards, fullExtent);
      const { index, shown: shownAt } = rubberBandBetween(stops.map(stop => stop.extent), pulled, drag.direction);
      drag.stop = index;
      setPullStop(index);
      followTo(shownAt);
    } else if (drag.mode === "jump" && open) {
      panelRef.current?.scrollToFraction(trackFractionAt(event.clientY, drag.grabOffset));
    } else if (drag.mode === "jump") {
      // Held to the nearest item by a rubber band, so it moves as it's dragged rather than sitting still, then jumping
      const along = trackFractionAt(event.clientY) * Math.max(0, shown.length - 1);
      setJump({ target: Math.round(along), shownAt: rubberBandToWhole(along, drag.direction) });
    }
  };
  const endDrag = (event: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = undefined;
    setDragging(false);
    setJump(undefined);
    setPullStop(undefined);
    // The click that comes with letting go mustn't play the thumbnail it lands on
    if (drag.mode !== "undecided") lastDragEndRef.current = performance.now();
    if (drag.mode === "pull") {
      const stop = stops[cancelled || drag.stop === undefined ? stopIndexFor(panelColumns) : drag.stop];
      setPanelColumns(stop.columns);
      settleTo(stop.extent);
    } else if (drag.mode === "jump" && !cancelled && !open) {
      const target = shown[Math.round(trackFractionAt(event.clientY) * Math.max(0, shown.length - 1))];
      if (target !== undefined) jumpToPosition(target);
    } else if (drag.mode === "undecided" && !cancelled) {
      drag.onTap?.();
    }
  };
  const lastDragEndRef = useRef(0);
  const playTile = (shownIndex: number) => {
    if (performance.now() - lastDragEndRef.current < 100) return;
    const position = shown[shownIndex];
    if (position === undefined) return;
    jumpToPosition(position);
    setPanelColumns(0);
  };

  const dragHandlers = (verticalJumps: boolean, captureAtOnce: boolean, onTap?: () => void) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => startDrag(event, verticalJumps, captureAtOnce, onTap),
    onPointerMove: moveDrag,
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => endDrag(event, false),
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => endDrag(event, true),
  });

  // The keyboard (or a gamepad): the feed-overview action shows a column, then the grid, then closes it. While it's
  // open, the next/previous actions move the selection a row, the seek actions a thumbnail, and play-pause plays it.
  // The handlers usually taking those stand aside while it's open (VideoScroller, useShortcutSeeking).
  // @see docs/thumbnail-panels.md § "Keyboard and gamepad"
  const [selected, setSelected] = useState<number>();
  useEffect(() => { if (!open) setSelected(undefined) }, [open]);
  const latest = useLatest({ panelColumns, layout, shown, selected, currentShownIndex, visibleRange, playTile });
  useEffect(() => onShortcut("press", (trigger) => {
    const { panelColumns, layout, shown, selected, currentShownIndex, visibleRange, playTile } = latest.current;
    if (trigger.match(["feed-overview"])) {
      if (!trigger.repeat) setPanelColumns(panelColumns === 0 ? 1 : panelColumns === "grid" ? 0 : "grid");
      trigger.handled();
      return;
    }
    if (panelColumns === 0) return;
    const action = trigger.match(["next", "previous", "seek-backwards", "seek-forwards", "play-pause"]);
    if (!action) return;
    trigger.handled();
    const from = selected ?? currentShownIndex;
    if (action === "play-pause") {
      lastDragEndRef.current = 0;
      playTile(from);
      return;
    }
    const step = { "next": layout.columns, "previous": -layout.columns, "seek-forwards": 1, "seek-backwards": -1 }[action];
    const to = clamp(0, from + step, shown.length - 1);
    setSelected(to);
    if (!visibleRange || to < visibleRange[0] || to > visibleRange[1]) panelRef.current?.scrollToIndex(to);
  }, { capture: true }), []);

  const renderTile = useCallback((shownIndex: number, style: React.CSSProperties) => {
    const position = shown[shownIndex];
    return (
      <FeedOverviewTile
        key={position}
        shownIndex={shownIndex}
        entry={positions[position]}
        current={position === currentPosition}
        selected={shownIndex === selected}
        style={style}
        onPlay={playTile}
      />
    );
  }, [shown, positions, currentPosition, selected]);

  if (shown.length === 0) return null;

  const middleIndex = visibleRange ? Math.round((visibleRange[0] + visibleRange[1]) / 2) : currentShownIndex;
  const handleShownIndex = jumpTarget ?? (open ? middleIndex : currentShownIndex);
  const jumpTargetEntry = jumpTargetPosition === undefined ? undefined : positions[jumpTargetPosition];
  const currentInView = !visibleRange || (currentShownIndex >= visibleRange[0] && currentShownIndex <= visibleRange[1]);
  // Where what's playing is on the scroll bar: where the thumb would be with it in the middle of the panel. Worked out
  // while it's in view too, so the marker can fade out where it was
  const playingMarkerTop = open && scrollable
    ? (scrollOffsetFor(layout, currentShownIndex, panelScroll.viewport / 2, panelScroll.viewport) / (panelScroll.content - panelScroll.viewport))
      * (track.height - handleHeight) + handleHeight / 2
    : undefined;
  const channelName = activeChannel
    ? (({ prefix, name }) => prefix + name)(getChannelName(activeChannel, availableSavedFilters, availableSavedFiltersLoading))
    : undefined;
  const sizeRange = FEED_OVERVIEW_SIZE_RANGE;
  // Pointing into the screen, and back out to the edge the panel comes from
  const chevronIn = edge === "right" ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />;
  const chevronOut = edge === "right" ? <ChevronRight aria-hidden /> : <ChevronLeft aria-hidden />;

  return (
    <div
      className={cx("FeedOverview", {
        "left-handed": leftHandedUi,
        // Hidden with the UI, and while the timeline's frames are open, whose header it would cover
        "ui-hidden": (!uiShown || thumbnailPanel?.kind === "timeline") && !open && !dragging,
        "ui-idle": uiIdle,
        open,
        full: isFull,
        dragging,
        jumping: jumpTarget !== undefined,
      })}
      data-testid="FeedOverview"
    >
      {open && (
        // As the settings' (SideDrawer): darkening as the first column comes out, and closing the panel when tapped
        <div
          className="feed-overview-backdrop"
          data-testid="FeedOverview--backdrop"
          style={{ opacity: 0.2 * Math.min(1, extent / (stops[1]?.extent || fullExtent)) }}
          onClick={() => setPanelColumns(0)}
        />
      )}
      {!open && !forceLandscape && (
        // A pull can start anywhere along the edge, even with the UI hidden. Vertical swipes here still scroll the feed
        <div className="feed-edge" data-testid="FeedOverview--edge" {...dragHandlers(false, true)} />
      )}
      {(open || dragging) && (
        // Kept while it's dragged, even right back into the edge: gone, it would never hear the pointer let go
        <ThumbnailPanel
          ref={panelRef}
          edge={edge}
          extent={extent}
          layout={layout}
          focusIndex={currentShownIndex}
          renderTile={renderTile}
          onVisibleRangeChange={(first, last) => setVisibleRange(range => range?.[0] === first && range?.[1] === last ? range : [first, last])}
          onScrollChange={(scroll) => setPanelScroll(previous => previous?.scroll === scroll.scroll && previous.viewport === scroll.viewport && previous.content === scroll.content ? previous : scroll)}
          className={cx("feed-overview-panel", { full: isFull })}
          onPinch={(factor) => setThumbnailSize(size => clamp(sizeRange[0], size * factor, sizeRange[1]))}
          header={
            <ThumbnailPanelHeader
              title={channelName}
              info={`${(currentShownIndex + 1).toLocaleString()} / ${shown.length.toLocaleString()}`}
              size={feedOverviewThumbnailSize}
              sizeRange={sizeRange}
              onSizeChange={setThumbnailSize}
              sizeLabel="Thumbnail size"
              onHeightChange={setHeaderHeight}
            />
          }
          {...dragHandlers(false, false)}
        />
      )}
      {open && (
        // A tab on the panel's inner edge: tapped, its halves open the panel right out to the grid or close it, and
        // dragged, either pulls the panel like the handle (a column at a time). With the grid filling the screen it's
        // inside the panel, against the screen's other edge, with only the half closing it
        <EdgeTab
          className={cx("feed-overview-tab", { inside: isFull })}
          data-testid="FeedOverview--tab"
          // The shape of the handle's swell, out of the panel's edge, or inside the grid, the screen's other edge
          edge={isFull ? (edge === "right" ? "left" : "right") : edge}
          length={tabLength(isFull ? 1 : 2)}
          baseWidth={0}
          swellWidth={TAB_WIDTH}
          swellLength={tabLength(isFull ? 1 : 2)}
          curveLength={TAB_CURVE_LENGTH}
          // Its buttons share all of it, curved ends included, so a button's hover fills its half of the shape
          contentLength={tabLength(isFull ? 1 : 2)}
          outlined
          style={{ [edge]: isFull ? extent - farInset - TAB_WIDTH : extent, "--tab-curve": `${TAB_CURVE_LENGTH}px` } as React.CSSProperties}
        >
          {!isFull && (
            <button
              type="button"
              className="tab-expand"
              aria-label="Show the grid"
              data-testid="FeedOverview--expand"
              {...dragHandlers(false, true, () => setPanelColumns("grid"))}
            >
              {chevronIn}
            </button>
          )}
          <button
            type="button"
            className="tab-collapse"
            aria-label="Close"
            data-testid="FeedOverview--collapse"
            {...dragHandlers(false, true, () => setPanelColumns(0))}
          >
            {chevronOut}
          </button>
        </EdgeTab>
      )}
      <div
        className="feed-track"
        ref={trackRef}
        // While the panel's open the handle's its scroll thumb, below its header
        style={open ? { top: `calc(var(--safe-inset-top) + ${headerHeight}px)` } : undefined}
      >
        {playingMarkerTop !== undefined && (
          // What's playing, fading in when it's scrolled out of view: tapped, it scrolls back to it
          <button
            type="button"
            className={cx("playing-marker", { shown: !currentInView })}
            aria-hidden={currentInView}
            tabIndex={currentInView ? -1 : undefined}
            aria-label={`Playing #${(currentShownIndex + 1).toLocaleString()}: scroll to it`}
            title="Scroll to what's playing"
            data-testid="FeedOverview--playing-marker"
            style={{ top: playingMarkerTop }}
            onClick={() => panelRef.current?.scrollToIndex(currentShownIndex)}
          >
            {/* A pin on its side: a round head with a play icon, tapering to a point on the scroll bar */}
            <svg className="playing-marker-pin" viewBox="0 0 36 24" aria-hidden>
              <path transform="rotate(-90 12 12)" d="M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24C24 5.4 18.6 0 12 0z" />
              <path className="play" d="M9.5 7.5v9l7.5-4.5z" />
            </svg>
          </button>
        )}
        <div
          className={cx("feed-handle", { "not-scrollable": open && !scrollable })}
          role="slider"
          aria-label="Position in the channel"
          aria-valuemin={1}
          aria-valuemax={shown.length}
          aria-valuenow={handleShownIndex + 1}
          data-testid="FeedOverview--handle"
          style={{
            top: handleTop - HANDLE_HIT_MARGIN,
            height: handleHeight + 2 * HANDLE_HIT_MARGIN,
            "--handle-height": `${handleHeight}px`,
          } as React.CSSProperties}
          // A tap on the handle opens a column
          {...dragHandlers(true, true, open ? undefined : () => setPanelColumns(1))}
        >
          {/* What takes presses: notched where it's beside the action buttons. The handle's own pointer events come
          from it, leaving what it shows (the tab slid out on hover) free to go over the buttons, unclipped */}
          <span
            className="handle-hit"
            style={{ clipPath: handleClipPath }}
            // A mouse or a pen (whose hover, unlike a finger's, comes before it presses)
            onPointerEnter={(event) => { if (event.pointerType !== "touch") setHandleHovered(true) }}
            onPointerLeave={() => setHandleHovered(false)}
          />
          {open
            ? <span className="handle-bar" />
            // With a mouse, hovering swells out the middle of the handle, revealing a chevron pointing in
            : <HandleBar height={handleHeight} edge={edge} swollen={handleHovered && !dragging} />}
          {jumpTarget !== undefined && !open && (
            <div className="jump-bubble" data-testid="FeedOverview--jump-bubble">
              {isLoadedItem(jumpTargetEntry)
                ? <LoadedThumbnail mediaItemRef={jumpTargetEntry} />
                : <div className="thumbnail loading" />}
              <div className="jump-bubble-text">
                {isLoadedItem(jumpTargetEntry) && <LoadedTitle mediaItemRef={jumpTargetEntry} />}
                <span className="position">{(jumpTarget + 1).toLocaleString()} of {shown.length.toLocaleString()}</span>
                {!isLoadedItem(jumpTargetEntry) && <span className="loading-text">Loading…</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

const FeedOverviewTile: React.FC<{
  shownIndex: number;
  entry: FeedEntry | undefined;
  current: boolean;
  /** Picked with the keyboard or a gamepad */
  selected: boolean;
  style: React.CSSProperties;
  onPlay: (shownIndex: number) => void;
}> = React.memo(({ shownIndex, entry, current, selected, style, onPlay }) => {
  const className = cx("feed-overview-tile", { current, selected, loading: !isLoadedItem(entry) });
  const common = {
    "data-tile-index": shownIndex,
    "data-testid": "FeedOverview--tile",
    style,
  };
  if (!isLoadedItem(entry)) return <div className={className} {...common} />;
  return <LoadedTile mediaItemRef={entry} className={className} onClick={() => onPlay(shownIndex)} {...common} />;
});
FeedOverviewTile.displayName = "FeedOverviewTile";

/** How long a thumbnail's held before its preview plays */
const PREVIEW_HOLD = 400
/** How far a press can move and still be a hold rather than a scroll */
const PREVIEW_HOLD_SLOP = 8

const LoadedTile: React.FC<{ mediaItemRef: MediaItemRef; className: string; onClick: () => void; style: React.CSSProperties }> = ({ mediaItemRef, className, onClick, style, ...props }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  const thumbnail = mediaItem && mediaItemThumbnail(mediaItem);

  // Holding a thumbnail plays its preview clip in place, until it's let go. The click that comes with letting go
  // doesn't count as a tap.
  const [previewing, setPreviewing] = useState(false);
  const holdRef = useRef<{ timeout: ReturnType<typeof setTimeout>, x: number, y: number }>();
  const heldRef = useRef(false);
  const endHold = () => {
    if (holdRef.current) clearTimeout(holdRef.current.timeout);
    holdRef.current = undefined;
    setPreviewing(false);
  };
  useEffect(() => () => { if (holdRef.current) clearTimeout(holdRef.current.timeout) }, []);
  const onPointerDown = (event: React.PointerEvent) => {
    if (!thumbnail?.preview || (event.pointerType !== "touch" && event.button !== 0)) return;
    heldRef.current = false;
    const timeout = setTimeout(() => {
      heldRef.current = true;
      setPreviewing(true);
    }, PREVIEW_HOLD);
    holdRef.current = { timeout, x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const hold = holdRef.current;
    if (hold && !heldRef.current && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > PREVIEW_HOLD_SLOP) endHold();
  };

  return (
    <button
      type="button"
      className={cx(className, { previewing })}
      title={thumbnail?.title}
      aria-label={thumbnail?.title}
      onClick={() => {
        if (heldRef.current) {
          heldRef.current = false;
          return;
        }
        onClick();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endHold}
      onPointerCancel={() => { heldRef.current = false; endHold() }}
      onPointerLeave={() => { if (!heldRef.current) endHold() }}
      // A long press would otherwise open the browser's menu for the image
      onContextMenu={(event) => event.preventDefault()}
      style={{ ...style, ...(thumbnail?.image ? { backgroundImage: `url("${thumbnail.image}")` } : {}) }}
      {...props}
    >
      {previewing && thumbnail?.preview && (
        <video className="tile-preview" src={thumbnail.preview} autoPlay muted loop playsInline data-testid="FeedOverview--preview" />
      )}
      <span className="tile-title" aria-hidden>{thumbnail?.title}</span>
    </button>
  );
};

const LoadedThumbnail: React.FC<{ mediaItemRef: MediaItemRef }> = ({ mediaItemRef }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  const image = mediaItem ? mediaItemThumbnail(mediaItem).image : undefined;
  return <div className={cx("thumbnail", { loading: !image })} style={image ? { backgroundImage: `url("${image}")` } : undefined} />;
};

const LoadedTitle: React.FC<{ mediaItemRef: MediaItemRef }> = ({ mediaItemRef }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  return mediaItem ? <span className="title">{mediaItemThumbnail(mediaItem).title}</span> : null;
};

export default FeedOverview;
