import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cx from "classnames";
import { PlayFill } from "react-bootstrap-icons";
import { useCurrentFeedPosition, useFeedSourceKey, jumpToPosition } from "../feed-store";
import { useMediaItems } from "../useMediaItems";
import type { MediaItemRef } from "../../../shared/helpers/mediaItem";
import { type FeedEntry, isLoadedItem } from "../feed-positions";
import { useLiveMediaItem } from "../../../shared/hooks/useLiveMediaItem";
import { useUiVisible } from "../../../shared/hooks/useUiVisible";
import { useWindowSize } from "../../../shared/hooks/useWindowSize";
import { useResizeObserver } from "../../../shared/hooks/useResizeObserver";
import { useSafeInsets } from "../../../shared/hooks/useSafeInsets";
import { useDraftValue } from "../../../shared/hooks/useDraftValue";
import { usePanelDrag } from "../../../shared/hooks/usePanelDrag";
import { usePanelPull } from "../../../shared/hooks/usePanelPull";
import { useLatest } from "react-use";
import { onShortcut } from "../../input/shortcut-actions/input";
import { useTvConfig } from "../../../config/tvConfig";
import { useGlobalState } from "../../../base/globalState";
import { clamp } from "../../../shared/helpers";
import {
  HANDLE_MIN_LENGTH,
  type PanelLines,
  type PanelStop,
  acrossFor,
  columnsFor,
  handleLength,
  gridLayout,
  rubberBandToWhole,
  scrollOffsetFor,
  spreadAcross,
} from "../../../shared/helpers/thumbnail-panel";
import TitlePicker from "../../../shared/components/TitlePicker";
import ThumbnailPanel, {
  type ThumbnailPanelHandle,
  type ThumbnailPanelScroll,
} from "../../../shared/components/ThumbnailPanel";
import ThumbnailPanelHeader from "../../../shared/components/ThumbnailPanelHeader";
import { mediaItemThumbnail, shownIndexOf, shownPositions } from "./feed-overview-items";
import { useActionButtonsBeside } from "./useActionButtonsBeside";
import { useOverviewDemo } from "./useOverviewDemo";
import HandleBar from "./HandleBar";
import Pin from "../../../shared/components/Pin";
import { useShallow } from "zustand/react/shallow";
import "./FeedOverview.scss";

/** How long what's shown waits for the pointer or the panel to settle before fetching it */
const FETCH_DELAY = 150;
/** Thumbnails are about as tall as a widescreen video */
const THUMBNAIL_ASPECT = 9 / 16;
/** Room at the top of the panel for its header, until it's measured (it's taller when it wraps) */
const HEADER_HEIGHT = 64;
/** The handle takes presses this far above and below its bar */
const HANDLE_HIT_MARGIN = 8;
/**
 * The thumbnails' width's range, in px: the same on every device, as what matters is being able to make them out
 * (sized by the screen, a phone's were half a desktop's)
 */
export const FEED_OVERVIEW_THUMBNAIL_WIDTH_RANGE = [100, 360] as const;

/**
 * Set while a channel chosen from the panel's header is shown: the panel stays open through the change (as the feed
 * empties, unmounting the overview, and fills again with the new channel's), rather than closing as for any other
 */
let keepingOpenThroughChannelChange = false;

type FeedOverviewProps = {
  /** The channels to choose from in its header, as they're listed */
  channels: { id: string; name: string }[];
  /** The one the feed shows, which may be previewed while it's edited */
  shownChannelId: string | null | undefined;
  onChooseChannel: (channelId: string) => void;
};

/**
 * Where the feed is, and a way to go anywhere in it: a handle on the screen's edge (the left with the left-handed UI)
 * whose height is the current position in the channel. Dragging it up or down jumps through the channel. Pulling it,
 * or the edge, into the screen pulls out a column of thumbnails, then more, then a grid.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */
const FeedOverview: React.FC<FeedOverviewProps> = ({ channels, shownChannelId, onChooseChannel }) => {
  const { positions, requestMediaItems } = useMediaItems();
  const currentPosition = useCurrentFeedPosition();
  const { shown: uiShown, uiIdle } = useUiVisible();
  const {
    leftHandedUi,
    viewportRotation,
    feedOverviewThumbnailWidth: savedThumbnailWidth,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      leftHandedUi: state.leftHandedUi,
      viewportRotation: state.viewportRotation,
      feedOverviewThumbnailWidth: state.feedOverviewThumbnailWidth,
      set: state.set,
    })),
  );
  // Shown as it's dragged or pinched, saved once it's still. Kept within its range: one saved before the range last
  // changed may be outside it
  const sizeRange = FEED_OVERVIEW_THUMBNAIL_WIDTH_RANGE;
  const [tileSize, setThumbnailWidth] = useDraftValue(clamp(sizeRange[0], savedThumbnailWidth, sizeRange[1]), (width) =>
    setTvConfig("feedOverviewThumbnailWidth", width),
  );
  const thumbnailPanel = useGlobalState((state) => state.thumbnailPanel);
  const setGlobalState = useGlobalState((state) => state.set);
  const { width: viewportWidth } = useWindowSize();
  const insets = useSafeInsets();
  const edge = leftHandedUi ? "left" : "right";
  const inwards = leftHandedUi ? 1 : -1; // Which way along x is into the screen

  const shown = useMemo(() => shownPositions(positions), [positions]);
  const currentShownIndex = shownIndexOf(shown, currentPosition);

  // Sizes. The thumbnails are the width set; pulling the panel out adds columns of them, until the grid fills the
  // screen, inside its safe area
  const edgeInset = leftHandedUi ? insets.left : insets.right;
  const farInset = leftHandedUi ? insets.right : insets.left;
  const fullExtent = viewportWidth;
  const fullAcross = Math.max(1, fullExtent - insets.left - insets.right);
  const gridColumns = columnsFor(fullAcross, tileSize);
  const stops = useMemo(() => {
    const list: PanelStop[] = [{ lines: 0, extent: 0 }];
    for (let columns = 1; columns < gridColumns; columns++) {
      const extent = acrossFor(columns, tileSize) + edgeInset;
      if (extent >= fullExtent) break;
      list.push({ lines: columns, extent });
    }
    list.push({ lines: "grid", extent: fullExtent });
    return list;
  }, [gridColumns, tileSize, edgeInset, fullExtent]);

  const panelColumns: PanelLines = thumbnailPanel?.kind === "feed" ? thumbnailPanel.columns : 0;
  const setPanelColumns = useCallback(
    (columns: PanelLines) => {
      setGlobalState("thumbnailPanel", columns === 0 ? null : { kind: "feed", columns });
    },
    [setGlobalState],
  );

  // How far the panel is pulled out: its columns' extent, or where a pull has it, easing between them
  const panelPull = usePanelPull(stops, panelColumns);
  const { extent, layoutStop, closing, fadingOut } = panelPull;
  const {
    dragHandlers,
    dragging: draggedByPointer,
    justDragged,
  } = usePanelDrag({
    panel: panelPull,
    axis: "x",
    // Pulled from where it shows: the safe area's edge while it's closed (or not yet past it), as the panel's extent
    // includes the safe area beside it, and the handle's at its edge. From 0, a pull had to go the safe area's width
    // further to bring out a column.
    extentAfter: (from, moved) => clamp(0, Math.max(from, edgeInset) + moved * inwards, fullExtent),
    onLetGo: setPanelColumns,
  });

  // Close it when the channel or its filter changes, unless the channel was chosen from its header
  const feedSourceKey = useFeedSourceKey();
  const previousSourceKeyRef = useRef(feedSourceKey);
  useEffect(() => {
    if (previousSourceKeyRef.current === feedSourceKey) return;
    previousSourceKeyRef.current = feedSourceKey;
    if (keepingOpenThroughChannelChange) {
      keepingOpenThroughChannelChange = false;
      return;
    }
    if (useGlobalState.getState().thumbnailPanel?.kind === "feed") setPanelColumns(0);
  }, [feedSourceKey, setPanelColumns]);
  const chooseChannel = (channelId: string) => {
    if (channelId === shownChannelId) return;
    keepingOpenThroughChannelChange = true;
    onChooseChannel(channelId);
  };

  // The overview goes when the feed's emptied (e.g. while the channel changes), and its panel with it, unless the
  // channel was chosen from its header: then it's back, open as it was, once the new channel's feed is
  useEffect(() => {
    keepingOpenThroughChannelChange = false;
    return () => {
      if (keepingOpenThroughChannelChange) return;
      if (useGlobalState.getState().thumbnailPanel?.kind === "feed")
        useGlobalState.getState().set("thumbnailPanel", null);
    };
  }, []);

  const open = extent > 0;
  const isFull = extent >= fullExtent - 1;
  // The columns laid out: the stop a pull is nearest, or the one it's at or settling on (see usePanelPull)
  const layoutColumns = layoutStop.lines === "grid" ? gridColumns : Math.max(1, layoutStop.lines);
  const layoutAcross = layoutStop.lines === "grid" ? fullAcross : acrossFor(layoutColumns, tileSize);
  // Across the panel as it is: while it's pulled about, or settling, the columns stay the same size, spread evenly
  // across a wider panel, or squeezed narrower by a narrower one, each thumbnail cropped either side (`cover`)
  const panelAcross = Math.max(0, extent - edgeInset - (isFull ? farInset : 0));
  const [headerHeight, setHeaderHeight] = useState(HEADER_HEIGHT);
  const layout = useMemo(
    () =>
      spreadAcross(gridLayout(shown.length, layoutAcross, layoutColumns, THUMBNAIL_ASPECT, headerHeight), panelAcross),
    [shown.length, layoutAcross, layoutColumns, panelAcross, headerHeight],
  );

  const panelRef = useRef<ThumbnailPanelHandle>(null);
  const [visibleRange, setVisibleRange] = useState<[number, number]>();
  const [panelScroll, setPanelScroll] = useState<ThumbnailPanelScroll>();
  useEffect(() => {
    if (!open) setPanelScroll(undefined);
  }, [open]);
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
  const [jump, setJump] = useState<{ target: number; shownAt: number }>();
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
    ? scrollable
      ? clamp(
          Math.min(HANDLE_MIN_LENGTH, track.height),
          (track.height * panelScroll.viewport) / panelScroll.content,
          track.height,
        )
      : 0
    : handleLength(track.height, shown.length);
  const handleFraction = open
    ? scrollable
      ? panelScroll.scroll / (panelScroll.content - panelScroll.viewport)
      : 0
    : shown.length > 1
      ? (jump?.shownAt ?? currentShownIndex) / (shown.length - 1)
      : 0;
  const handleTop = clamp(0, handleFraction, 1) * Math.max(0, track.height - handleHeight);
  const pulledByDemo = useOverviewDemo(
    { available: shown.length > 0 },
    {
      handle: {
        x: leftHandedUi ? edgeInset + 6 : viewportWidth - edgeInset - 6,
        y: track.top + handleTop + handleHeight / 2,
      },
      firstColumn: { distance: stops[1].extent - edgeInset, inwards },
      startPull: panelPull.startPull,
      pull: (distance) => panelPull.pull(clamp(0, edgeInset + distance, fullExtent)),
      endPull: (cancelled) => setPanelColumns(panelPull.endPull(cancelled).lines),
    },
  );
  const dragging = draggedByPointer || pulledByDemo;
  /** How far through the track `clientY` is, for the handle's middle (or the spot it was grabbed) to be there */
  const trackFractionAt = (clientY: number, grabOffset = handleHeight / 2) =>
    clamp(0, (clientY - track.top - grabOffset) / Math.max(1, track.height - handleHeight), 1);

  // Where the handle's level with the current slide's action buttons, its hit area stops short of them, so they
  // can still be pressed all the way to their edge. What it shows isn't cut off: the tab slid out on hover goes over them
  // Jumped to, a slide isn't there to measure until its item's loaded, which currentMediaItemId changes with
  const currentMediaItemId = useGlobalState((state) => state.currentMediaItemId);
  const buttonsBeside = useActionButtonsBeside(edge, !open && uiShown && !dragging, [
    currentPosition,
    currentMediaItemId,
    leftHandedUi,
  ]);
  const handleClipPath = (() => {
    if (!buttonsBeside || open || dragging) return undefined;
    const hitTop = track.top + handleTop - HANDLE_HIT_MARGIN;
    const hitHeight = handleHeight + 2 * HANDLE_HIT_MARGIN;
    const top = clamp(0, buttonsBeside.top - hitTop, hitHeight);
    const bottom = clamp(0, buttonsBeside.bottom - hitTop, hitHeight);
    // From the screen's edge, where the hit area reaches out to over the safe area, to the buttons
    const { reach } = buttonsBeside;
    if (bottom <= top) return undefined;
    return edge === "right"
      ? `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 ${bottom}px, calc(100% - ${reach}px) ${bottom}px, calc(100% - ${reach}px) ${top}px, 0 ${top}px)`
      : `polygon(0 0, 100% 0, 100% ${top}px, ${reach}px ${top}px, ${reach}px ${bottom}px, 100% ${bottom}px, 100% 100%, 0 100%)`;
  })();

  // Dragging the handle up or down jumps through the channel, or scrolls the open panel, as its scroll thumb
  const jumpDragRef = useRef<{
    /** Where on the handle it was pressed, from its top: scrolling the panel keeps that spot under the pointer */
    grabOffset: number;
    /** Which way it was last moving, and where it was then: a rubber band gives way all the way to the item it's
     * heading for */
    direction: number;
    lastAt: number;
  }>({ grabOffset: 0, direction: 0, lastAt: 0 });
  /** How far through the items shown `clientY` is, from the first at 0 */
  const itemsAlongAt = (clientY: number) => trackFractionAt(clientY) * Math.max(0, shown.length - 1);
  const jumpDrag = {
    onPress(event: React.PointerEvent) {
      const grabOffset = clamp(0, event.clientY - (track.top + handleTop), handleHeight);
      jumpDragRef.current = { grabOffset, direction: 0, lastAt: event.clientY };
    },
    onMove({ clientY }: React.PointerEvent) {
      const drag = jumpDragRef.current;
      if (open) {
        panelRef.current?.scrollToFraction(trackFractionAt(clientY, drag.grabOffset));
        return;
      }
      // Which way it's heading, ignoring a pixel's wobble
      if (Math.abs(clientY - drag.lastAt) >= 1) {
        drag.direction = Math.sign(clientY - drag.lastAt);
        drag.lastAt = clientY;
      }
      // Held to the nearest item by a rubber band, so it moves as it's dragged rather than sitting still, then jumping
      const along = itemsAlongAt(clientY);
      setJump({ target: Math.round(along), shownAt: rubberBandToWhole(along, drag.direction) });
    },
    onEnd({ clientY }: React.PointerEvent, cancelled: boolean) {
      setJump(undefined);
      if (cancelled || open) return;
      const target = shown[Math.round(itemsAlongAt(clientY))];
      if (target !== undefined) jumpToPosition(target);
    },
  };

  const playTile = useCallback(
    (shownIndex: number) => {
      const position = shown[shownIndex];
      if (position === undefined) return;
      jumpToPosition(position);
      setPanelColumns(0);
    },
    [shown, setPanelColumns],
  );

  // The keyboard (or a gamepad): the feed-overview action shows a column, then the grid, then closes it. While it's
  // open, the next/previous actions move the selection a row, the seek actions a thumbnail, first/last to
  // either end, and play-pause plays it.
  // The handlers usually taking those stand aside while it's open (VideoScroller, useShortcutSeeking).
  // @see docs/thumbnail-panels.md § "Keyboard and gamepad"
  const [selected, setSelected] = useState<number>();
  useEffect(() => {
    if (!open) setSelected(undefined);
  }, [open]);
  const latest = useLatest({ panelColumns, layout, shown, selected, currentShownIndex, visibleRange, playTile });
  useEffect(
    () =>
      onShortcut(
        "press",
        (trigger) => {
          const { panelColumns, layout, shown, selected, currentShownIndex, visibleRange, playTile } = latest.current;
          if (trigger.match(["feed-overview"])) {
            if (!trigger.repeat) setPanelColumns(panelColumns === 0 ? 1 : panelColumns === "grid" ? 0 : "grid");
            trigger.handled();
            return;
          }
          if (panelColumns === 0) return;
          const action = trigger.match([
            "next",
            "previous",
            "first",
            "last",
            "seek-backwards",
            "seek-forwards",
            "play-pause",
          ]);
          if (!action) return;
          trigger.handled();
          const from = selected ?? currentShownIndex;
          if (action === "play-pause") {
            playTile(from);
            return;
          }
          const target = {
            next: from + layout.perLine,
            previous: from - layout.perLine,
            "seek-forwards": from + 1,
            "seek-backwards": from - 1,
            first: 0,
            last: shown.length - 1,
          }[action];
          const to = clamp(0, target, shown.length - 1);
          setSelected(to);
          if (!visibleRange || to < visibleRange[0] || to > visibleRange[1]) panelRef.current?.scrollToIndex(to);
        },
        { capture: true },
      ),
    [setPanelColumns],
  );

  const renderTile = useCallback(
    (shownIndex: number, style: React.CSSProperties) => {
      const position = shown[shownIndex];
      return (
        <FeedOverviewTile
          key={position}
          shownIndex={shownIndex}
          entry={positions[position]}
          current={position === currentPosition}
          selected={shownIndex === selected}
          style={style}
          onPlay={(index) => {
            // The click that comes with letting go of a drag mustn't play the thumbnail it lands on
            if (!justDragged()) playTile(index);
          }}
        />
      );
    },
    [shown, positions, currentPosition, selected, playTile, justDragged],
  );

  if (shown.length === 0) return null;

  const middleIndex = visibleRange ? Math.round((visibleRange[0] + visibleRange[1]) / 2) : currentShownIndex;
  const handleShownIndex = jumpTarget ?? (open ? middleIndex : currentShownIndex);
  const jumpTargetEntry = jumpTargetPosition === undefined ? undefined : positions[jumpTargetPosition];
  const currentInView = !visibleRange || (currentShownIndex >= visibleRange[0] && currentShownIndex <= visibleRange[1]);
  // Where what's playing is on the scroll bar: where the thumb would be with it in the middle of the panel. Worked out
  // while it's in view too, so its pin can fade out where it was
  const playingPinTop =
    open && scrollable
      ? (scrollOffsetFor(layout, currentShownIndex, panelScroll.viewport / 2, panelScroll.viewport) /
          (panelScroll.content - panelScroll.viewport)) *
          (track.height - handleHeight) +
        handleHeight / 2
      : undefined;
  const channelName = channels.find((channel) => channel.id === shownChannelId)?.name;

  return (
    <div
      className={cx("FeedOverview", {
        "left-handed": leftHandedUi,
        // Hidden with the UI (but not while the timeline's frames are open: it can still be pulled out over them)
        "ui-hidden": !uiShown && !open && !dragging,
        "ui-idle": uiIdle,
        open,
        full: isFull,
        dragging,
        jumping: jumpTarget !== undefined,
      })}
      data-testid="FeedOverview"
      // Set as it's let go of, not as it's pulled about
      data-columns={panelColumns}
    >
      {!open && !viewportRotation && (
        // A pull can start anywhere along the edge, even with the UI hidden. Vertical swipes here still scroll the feed
        <div className="feed-edge" data-testid="FeedOverview--edge" {...dragHandlers({ captureAtOnce: true })} />
      )}
      {(open || dragging || fadingOut) && (
        // Kept while it's dragged, even right back into the edge: gone, it would never hear the pointer let go
        <ThumbnailPanel
          ref={panelRef}
          edge={edge}
          extent={extent}
          layout={layout}
          focusIndex={currentShownIndex}
          renderTile={renderTile}
          onVisibleRangeChange={(first, last) =>
            setVisibleRange((range) => (range?.[0] === first && range?.[1] === last ? range : [first, last]))
          }
          onScrollChange={(scroll) =>
            setPanelScroll((previous) =>
              previous?.scroll === scroll.scroll &&
              previous.viewport === scroll.viewport &&
              previous.content === scroll.content
                ? previous
                : scroll,
            )
          }
          className={cx("feed-overview-panel", { full: isFull })}
          onPinch={(factor) => setThumbnailWidth((width) => clamp(sizeRange[0], width * factor, sizeRange[1]))}
          header={
            <ThumbnailPanelHeader
              // With more than one channel, its name is a menu of them, as the settings' section is: choosing one shows
              // it (closing the panel, as the feed starts again)
              title={
                channels.length > 1 ? (
                  <span className="channel-picker-wrap" onPointerDown={(event) => event.stopPropagation()}>
                    <TitlePicker
                      className="channel-picker"
                      items={channels.map((channel) => ({ id: channel.id, title: channel.name }))}
                      activeId={shownChannelId ?? undefined}
                      onSelect={chooseChannel}
                      title={channelName}
                      toggleLabel="Choose a channel"
                      listLabel="Channels"
                      collapseKey={open}
                    />
                  </span>
                ) : (
                  channelName
                )
              }
              info={`${(currentShownIndex + 1).toLocaleString()} / ${shown.length.toLocaleString()}`}
              size={tileSize}
              sizeRange={sizeRange}
              sizeStep={1}
              onSizeChange={setThumbnailWidth}
              sizeLabel="Thumbnail size"
              onHeightChange={setHeaderHeight}
            />
          }
          // As the settings' (SideDrawer): darkening as the first column comes out, and closing the panel when tapped
          backdrop={
            open
              ? {
                  opacity: 0.2 * Math.min(1, extent / (stops[1]?.extent || fullExtent)),
                  onClick: () => setPanelColumns(0),
                  "data-testid": "FeedOverview--backdrop",
                }
              : undefined
          }
          // Tapped, its halves open the panel right out to the grid or close it, and dragged, either pulls the panel
          // like the handle (a column at a time)
          tab={{
            inside: isFull,
            farInset,
            // Closed under it while it's dragged, it's against the screen's edge, unless there's a safe area there
            atScreenEdge: edgeInset === 0,
            className: "feed-overview-tab",
            "data-testid": "FeedOverview--tab",
            expand: {
              "data-testid": "FeedOverview--expand",
              ...dragHandlers({ captureAtOnce: true, onTap: () => setPanelColumns("grid") }),
            },
            collapse: {
              "data-testid": "FeedOverview--collapse",
              ...dragHandlers({ captureAtOnce: true, onTap: () => setPanelColumns(0) }),
            },
            grip: { "data-testid": "FeedOverview--grip", ...dragHandlers({ captureAtOnce: true }) },
          }}
          closing={closing}
          tabFadingOut={fadingOut}
          {...dragHandlers()}
        />
      )}
      <div
        className="feed-track"
        ref={trackRef}
        // While the panel's open the handle's its scroll thumb, below its header
        style={open ? { top: `calc(var(--safe-inset-top) + ${headerHeight}px)` } : undefined}
      >
        {playingPinTop !== undefined && (
          // What's playing, fading in when it's scrolled out of view: tapped, it scrolls back to it
          <Pin
            pointing={edge}
            className="playing-pin"
            shown={!currentInView}
            aria-label={`Playing #${(currentShownIndex + 1).toLocaleString()}: scroll to it`}
            title="Scroll to what's playing"
            data-testid="FeedOverview--playing-pin"
            style={{ top: playingPinTop }}
            onClick={() => panelRef.current?.scrollToIndex(currentShownIndex)}
          >
            <PlayFill />
          </Pin>
        )}
        <div
          className={cx("feed-handle", { "not-scrollable": open && !scrollable })}
          role="slider"
          aria-label="Position in the channel"
          aria-valuemin={1}
          aria-valuemax={shown.length}
          aria-valuenow={handleShownIndex + 1}
          data-testid="FeedOverview--handle"
          style={
            {
              top: handleTop - HANDLE_HIT_MARGIN,
              height: handleHeight + 2 * HANDLE_HIT_MARGIN,
              "--handle-height": `${handleHeight}px`,
            } as React.CSSProperties
          }
          // A tap on the handle opens a column
          {...dragHandlers({
            captureAtOnce: true,
            across: jumpDrag,
            onTap: open ? undefined : () => setPanelColumns(1),
          })}
        >
          {/* What takes presses: notched where it's beside the action buttons. The handle's own pointer events come
          from it, leaving what it shows (the tab slid out on hover) free to go over the buttons, unclipped */}
          <span
            className="handle-hit"
            style={{ clipPath: handleClipPath }}
            // A mouse or a pen (whose hover, unlike a finger's, comes before it presses)
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") setHandleHovered(true);
            }}
            onPointerLeave={() => setHandleHovered(false)}
          />
          {open ? (
            <span className="handle-bar" />
          ) : (
            // With a mouse, hovering swells out the middle of the handle, revealing a chevron pointing in
            <HandleBar height={handleHeight} edge={edge} swollen={handleHovered && !dragging} />
          )}
          {jumpTarget !== undefined && !open && (
            <div className="jump-bubble" data-testid="FeedOverview--jump-bubble">
              {isLoadedItem(jumpTargetEntry) ? (
                <LoadedThumbnail mediaItemRef={jumpTargetEntry} />
              ) : (
                <div className="thumbnail loading" />
              )}
              <div className="jump-bubble-text">
                {isLoadedItem(jumpTargetEntry) && <LoadedTitle mediaItemRef={jumpTargetEntry} />}
                <span className="position">
                  {(jumpTarget + 1).toLocaleString()} of {shown.length.toLocaleString()}
                </span>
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
const PREVIEW_HOLD = 400;
/** How far a press can move and still be a hold rather than a scroll */
const PREVIEW_HOLD_SLOP = 8;

const LoadedTile: React.FC<{
  mediaItemRef: MediaItemRef;
  className: string;
  onClick: () => void;
  style: React.CSSProperties;
}> = ({ mediaItemRef, className, onClick, style, ...props }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  const thumbnail = mediaItem && mediaItemThumbnail(mediaItem);

  // Holding a thumbnail plays its preview clip in place, until it's let go. The click that comes with letting go
  // doesn't count as a tap.
  const [previewing, setPreviewing] = useState(false);
  const holdRef = useRef<{ timeout: ReturnType<typeof setTimeout>; x: number; y: number }>();
  const heldRef = useRef(false);
  const endHold = () => {
    if (holdRef.current) clearTimeout(holdRef.current.timeout);
    holdRef.current = undefined;
    setPreviewing(false);
  };
  useEffect(
    () => () => {
      if (holdRef.current) clearTimeout(holdRef.current.timeout);
    },
    [],
  );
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
    if (hold && !heldRef.current && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > PREVIEW_HOLD_SLOP)
      endHold();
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
      onPointerCancel={() => {
        heldRef.current = false;
        endHold();
      }}
      onPointerLeave={() => {
        if (!heldRef.current) endHold();
      }}
      // A long press would otherwise open the browser's menu for the image
      onContextMenu={(event) => event.preventDefault()}
      style={{ ...style, ...(thumbnail?.image ? { backgroundImage: `url("${thumbnail.image}")` } : {}) }}
      {...props}
    >
      {previewing && thumbnail?.preview && (
        <video
          className="tile-preview"
          src={thumbnail.preview}
          autoPlay
          muted
          loop
          playsInline
          data-testid="FeedOverview--preview"
        />
      )}
      <span className="tile-title" aria-hidden>
        {thumbnail?.title}
      </span>
    </button>
  );
};

const LoadedThumbnail: React.FC<{ mediaItemRef: MediaItemRef }> = ({ mediaItemRef }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  const image = mediaItem ? mediaItemThumbnail(mediaItem).image : undefined;
  return (
    <div
      className={cx("thumbnail", { loading: !image })}
      style={image ? { backgroundImage: `url("${image}")` } : undefined}
    />
  );
};

const LoadedTitle: React.FC<{ mediaItemRef: MediaItemRef }> = ({ mediaItemRef }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  return mediaItem ? <span className="title">{mediaItemThumbnail(mediaItem).title}</span> : null;
};

export default FeedOverview;
