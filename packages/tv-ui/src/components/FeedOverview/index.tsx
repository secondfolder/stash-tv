import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import cx from "classnames";
import { CloseButton } from "react-bootstrap";
import { ChevronLeft, ChevronRight } from "react-bootstrap-icons";
import { useMediaItems, useCurrentFeedPosition, useFeedSourceKey, jumpToPosition, type MediaItemRef, type FeedEntry } from "../../hooks/useMediaItems";
import { isLoadedItem } from "../../helpers/feed-positions";
import { useLiveMediaItem } from "../../hooks/useLiveMediaItem";
import { useUiVisible } from "../../hooks/useUiVisible";
import { useWindowSize } from "../../hooks/useWindowSize";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import { useLatest } from "react-use";
import { onShortcut } from "../../helpers/shortcut-actions/input";
import { useMediaItemFilters } from "../../hooks/useMediaItemFilters";
import { useTvConfig } from "../../store/tvConfig";
import { useGlobalState } from "../../store/globalState";
import { clamp } from "../../helpers";
import {
  PANEL_PADDING,
  PanelLevel,
  columnsFor,
  handleLength,
  gridLayout,
  levelExtent,
  snapLevel,
  stripExtentFor,
} from "../../helpers/thumbnail-panel";
import { getChannelName } from "../channels/channel-config";
import ThumbnailPanel, { ThumbnailPanelHandle } from "../ThumbnailPanel";
import Slider from "../controls/slider";
import { mediaItemThumbnail, shownIndexOf, shownPositions } from "./feed-overview-items";
import "./FeedOverview.scss";

/** How far a press must move before it counts as a drag, and which way */
const DRAG_THRESHOLD = 5
/** How long what's shown waits for the pointer or the panel to settle before fetching it */
const FETCH_DELAY = 150
/** How long the panel takes to settle on a level when let go */
const SETTLE_DURATION = 220
/** Thumbnails are about as tall as a widescreen video */
const THUMBNAIL_ASPECT = 9 / 16
/** Room at the top of the grid for its header */
const HEADER_HEIGHT = 64
/** The thumbnail size's range, as a fraction of the screen's shorter side */
export const FEED_OVERVIEW_SIZE_RANGE = [0.14, 0.5] as const

type Drag = {
  pointerId: number;
  x: number;
  y: number;
  extent: number;
  /** "pull" resizes the panel, "jump" moves through the channel. "scroll" leaves the press to the panel's scrolling */
  mode: "undecided" | "pull" | "jump" | "scroll";
  /** Whether a vertical drag jumps (from the handle) or is left to scroll (from the edge or the panel) */
  verticalJumps: boolean;
  /** What a press that doesn't move does */
  onTap?: () => void;
}

/**
 * Where the feed is, and a way to go anywhere in it: a handle on the screen's edge (the left with the left-handed UI)
 * whose height is the current position in the channel. Dragging it up or down jumps through the channel. Pulling it,
 * or the edge, into the screen pulls out a strip of thumbnails, then a grid.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */
const FeedOverview: React.FC = () => {
  const { positions, requestMediaItems } = useMediaItems();
  const currentPosition = useCurrentFeedPosition();
  const { shown: uiShown, uiIdle } = useUiVisible();
  const { leftHandedUi, forceLandscape, feedOverviewThumbnailSize, set: setTvConfig } = useTvConfig();
  const thumbnailPanel = useGlobalState(state => state.thumbnailPanel);
  const setGlobalState = useGlobalState(state => state.set);
  const { width: viewportWidth, height: viewportHeight } = useWindowSize();
  const edge = leftHandedUi ? "left" : "right";
  const inwards = leftHandedUi ? 1 : -1; // Which way along x is into the screen

  const shown = useMemo(() => shownPositions(positions), [positions]);
  const currentShownIndex = shownIndexOf(shown, currentPosition);

  // Sizes
  const tileSize = feedOverviewThumbnailSize * Math.min(viewportWidth, viewportHeight);
  const stripExtent = stripExtentFor(tileSize);
  const fullExtent = viewportWidth;
  const level: PanelLevel = thumbnailPanel?.kind === "feed" ? thumbnailPanel.level : "closed";
  const setLevel = useCallback((newLevel: PanelLevel) => {
    setGlobalState("thumbnailPanel", newLevel === "closed" ? null : { kind: "feed", level: newLevel });
  }, [setGlobalState]);

  // How far the panel is pulled out: the level's extent, or wherever a drag has it, easing between them
  const [extent, setExtent] = useState(0);
  const extentRef = useRef(0);
  extentRef.current = extent;
  const dragRef = useRef<Drag>();
  const [dragging, setDragging] = useState(false);
  const animationRef = useRef<number>();
  const settleTo = useCallback((target: number) => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    const from = extentRef.current;
    if (from === target) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setExtent(target);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / SETTLE_DURATION);
      setExtent(from + (target - from) * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) animationRef.current = requestAnimationFrame(step);
    };
    animationRef.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => { if (animationRef.current) cancelAnimationFrame(animationRef.current) }, []);
  // Follow the level when it's set from elsewhere (closing, the shortcut, another panel opening)
  useLayoutEffect(() => {
    if (dragRef.current?.mode === "pull") return;
    settleTo(levelExtent(level, stripExtent, fullExtent));
  }, [level, stripExtent, fullExtent]);

  // Close it when the channel or its filter changes
  const { activeChannel, availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters();
  const feedSourceKey = useFeedSourceKey();
  const previousSourceKeyRef = useRef(feedSourceKey);
  useEffect(() => {
    if (previousSourceKeyRef.current === feedSourceKey) return;
    previousSourceKeyRef.current = feedSourceKey;
    if (useGlobalState.getState().thumbnailPanel?.kind === "feed") setLevel("closed");
  }, [feedSourceKey]);

  // The overview goes when the feed's emptied (e.g. while the channel changes), and its panel with it
  useEffect(() => () => {
    if (useGlobalState.getState().thumbnailPanel?.kind === "feed") useGlobalState.getState().set("thumbnailPanel", null);
  }, []);

  const open = extent > 0;
  const isFull = extent >= fullExtent - 1;
  const layout = useMemo(
    () => gridLayout(shown.length, Math.max(extent, 1), columnsFor(extent, tileSize), THUMBNAIL_ASPECT, isFull ? HEADER_HEIGHT : PANEL_PADDING),
    [shown.length, extent, tileSize, isFull]
  );

  const panelRef = useRef<ThumbnailPanelHandle>(null);
  const [visibleRange, setVisibleRange] = useState<[number, number]>();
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

  // The shown index the handle's being dragged to: the jump bubble's while closed, the panel's scroll while open
  const [jumpTarget, setJumpTarget] = useState<number>();
  const jumpTargetPosition = jumpTarget === undefined ? undefined : shown[jumpTarget];
  useEffect(() => {
    if (open || jumpTargetPosition === undefined || positions[jumpTargetPosition] !== undefined) return;
    const timeout = setTimeout(() => requestMediaItems(jumpTargetPosition, jumpTargetPosition), FETCH_DELAY);
    return () => clearTimeout(timeout);
  }, [open, jumpTargetPosition, positions, requestMediaItems]);

  // The handle's as long as the channel is short: the whole track for one item, half for two, then towards a minimum
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackHeight, setTrackHeight] = useState(0);
  useResizeObserver(() => trackRef.current, () => setTrackHeight(trackRef.current?.offsetHeight ?? 0), { deps: [shown.length > 0] });
  const handleHeight = handleLength(trackHeight, shown.length);
  const shownIndexAt = useCallback((clientY: number) => {
    const track = trackRef.current;
    if (!track || shown.length < 2) return 0;
    const fraction = (clientY - track.offsetTop - handleHeight / 2) / Math.max(1, track.offsetHeight - handleHeight);
    return Math.round(clamp(0, fraction, 1) * (shown.length - 1));
  }, [shown.length, handleHeight]);

  /**
   * `captureAtOnce`: the handle and the edge are small, so a quick drag leaves them before it's decided which way it's
   * going: they keep the pointer from the start. The panel waits, so a tap on a thumbnail is still the thumbnail's.
   */
  const startDrag = (event: React.PointerEvent<HTMLElement>, verticalJumps: boolean, captureAtOnce: boolean, onTap?: () => void) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    if (captureAtOnce) event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, extent: extentRef.current, mode: "undecided", verticalJumps, onTap };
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
    }
    if (drag.mode === "pull") {
      setExtent(clamp(0, drag.extent + (event.clientX - drag.x) * inwards, fullExtent));
    } else if (drag.mode === "jump") {
      const target = shownIndexAt(event.clientY);
      setJumpTarget(target);
      if (open) panelRef.current?.scrollToIndex(target, "auto");
    }
  };
  const endDrag = (event: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = undefined;
    setDragging(false);
    setJumpTarget(undefined);
    // The click that comes with letting go mustn't play the thumbnail it lands on
    if (drag.mode !== "undecided") lastDragEndRef.current = performance.now();
    if (drag.mode === "pull") {
      const newLevel = snapLevel(extentRef.current, stripExtent, fullExtent);
      setLevel(newLevel);
      settleTo(levelExtent(newLevel, stripExtent, fullExtent));
    } else if (drag.mode === "jump" && !cancelled && !open) {
      const target = shown[shownIndexAt(event.clientY)];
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
    setLevel("closed");
  };

  const dragHandlers = (verticalJumps: boolean, captureAtOnce: boolean, onTap?: () => void) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => startDrag(event, verticalJumps, captureAtOnce, onTap),
    onPointerMove: moveDrag,
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => endDrag(event, false),
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => endDrag(event, true),
  });

  // The keyboard (or a gamepad): the feed-overview action shows the strip, then the grid, then closes it. While it's
  // open, the next/previous actions move the selection a row, the seek actions a thumbnail, and play-pause plays it.
  // The handlers usually taking those stand aside while it's open (VideoScroller, useShortcutSeeking).
  // @see docs/thumbnail-panels.md § "Keyboard and gamepad"
  const [selected, setSelected] = useState<number>();
  useEffect(() => { if (!open) setSelected(undefined) }, [open]);
  const latest = useLatest({ level, layout, shown, selected, currentShownIndex, visibleRange, playTile });
  useEffect(() => onShortcut("press", (trigger) => {
    const { level, layout, shown, selected, currentShownIndex, visibleRange, playTile } = latest.current;
    if (trigger.match(["feed-overview"])) {
      if (!trigger.repeat) setLevel(level === "closed" ? "strip" : level === "strip" ? "grid" : "closed");
      trigger.handled();
      return;
    }
    if (level === "closed") return;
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
  const handleFraction = shown.length > 1 ? handleShownIndex / (shown.length - 1) : 0;
  const jumpTargetEntry = jumpTargetPosition === undefined ? undefined : positions[jumpTargetPosition];
  const currentInView = !visibleRange || (currentShownIndex >= visibleRange[0] && currentShownIndex <= visibleRange[1]);
  const currentAbove = visibleRange && currentShownIndex < visibleRange[0];
  const channelName = activeChannel
    ? (({ prefix, name }) => prefix + name)(getChannelName(activeChannel, availableSavedFilters, availableSavedFiltersLoading))
    : undefined;
  const sizeRange = FEED_OVERVIEW_SIZE_RANGE;

  return (
    <div
      className={cx("FeedOverview", {
        "left-handed": leftHandedUi,
        // Hidden with the UI, and while the timeline's frames are open, whose header it would cover
        "ui-hidden": (!uiShown || thumbnailPanel?.kind === "timeline") && !open && !dragging,
        "ui-idle": uiIdle,
        open,
        dragging,
        jumping: jumpTarget !== undefined,
      })}
      data-testid="FeedOverview"
    >
      {open && <div className="feed-overview-dim" style={{ opacity: Math.min(0.7, (extent / fullExtent) * 1.3) }} />}
      {!open && !forceLandscape && (
        // A pull can start anywhere along the edge, even with the UI hidden. Vertical swipes here still scroll the feed
        <div className="feed-edge" data-testid="FeedOverview--edge" {...dragHandlers(false, true)} />
      )}
      {open && (
        <ThumbnailPanel
          ref={panelRef}
          edge={edge}
          extent={extent}
          layout={layout}
          focusIndex={currentShownIndex}
          renderTile={renderTile}
          onVisibleRangeChange={(first, last) => setVisibleRange(range => range?.[0] === first && range?.[1] === last ? range : [first, last])}
          className="feed-overview-panel"
          onPinch={(factor) => setTvConfig("feedOverviewThumbnailSize", size => clamp(sizeRange[0], size * factor, sizeRange[1]))}
          header={isFull && (
            <div className="feed-overview-header">
              <div className="feed-overview-header-title">
                <span className="channel-name">{channelName}</span>
                <span className="position">{(currentShownIndex + 1).toLocaleString()} / {shown.length.toLocaleString()}</span>
                <CloseButton aria-label="Close" onClick={() => setLevel("closed")} />
              </div>
              <div className="thumbnail-size">
                <span className="size-icon small" aria-hidden />
                <Slider
                  min={sizeRange[0]}
                  max={sizeRange[1]}
                  step={0.01}
                  value={[feedOverviewThumbnailSize]}
                  onValueChange={([value]) => setTvConfig("feedOverviewThumbnailSize", value)}
                  thumbLabel="Thumbnail size"
                />
                <span className="size-icon large" aria-hidden />
              </div>
            </div>
          )}
          {...dragHandlers(false, false)}
        />
      )}
      {open && !isFull && (
        // A tab on the strip's inner edge: tapped it opens the grid, dragged it pulls the panel like the handle
        <button
          type="button"
          className="feed-overview-tab"
          aria-label="Show the grid"
          data-testid="FeedOverview--tab"
          style={{ [edge]: extent }}
          {...dragHandlers(false, true, () => setLevel("grid"))}
        >
          {edge === "right" ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
        </button>
      )}
      {open && !currentInView && (
        <button
          type="button"
          className={cx("btn btn-primary btn-sm playing-chip", currentAbove ? "above" : "below")}
          onClick={() => panelRef.current?.scrollToIndex(currentShownIndex)}
        >
          {currentAbove ? "▲" : "▼"} Playing #{(currentShownIndex + 1).toLocaleString()}
        </button>
      )}
      <div
        className="feed-track"
        ref={trackRef}
        // While the grid's open the handle runs below its header, clear of its close button
        style={open ? { [edge]: 0, ...(isFull ? { top: HEADER_HEIGHT } : {}) } : undefined}
      >
        <div
          className="feed-handle"
          role="slider"
          aria-label="Position in the channel"
          aria-valuemin={1}
          aria-valuemax={shown.length}
          aria-valuenow={handleShownIndex + 1}
          data-testid="FeedOverview--handle"
          style={{ "--handle-fraction": handleFraction, "--handle-height": `${handleHeight}px` } as React.CSSProperties}
          // A tap on the handle opens the strip
          {...dragHandlers(true, true, open ? undefined : () => setLevel("strip"))}
        >
          <span className="handle-bar">
            {!open && (edge === "right" ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />)}
          </span>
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
    if (!thumbnail?.preview || (event.pointerType === "mouse" && event.button !== 0)) return;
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
