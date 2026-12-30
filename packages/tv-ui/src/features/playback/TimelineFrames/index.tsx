import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import cx from "classnames";
import { useLatest } from "react-use";
import type { VideoJsPlayer } from "video.js";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../../../config/tvConfig";
import { useGlobalState } from "../../../base/globalState";
import { useMediaItemState } from "../../../shared/state/mediaItemState";
import { useResizeObserver } from "../../../shared/hooks/useResizeObserver";
import { useSafeInsets } from "../../../shared/hooks/useSafeInsets";
import { useDraftValue } from "../../../shared/hooks/useDraftValue";
import { usePanelDrag } from "../../../shared/hooks/usePanelDrag";
import { usePanelPull } from "../../../shared/hooks/usePanelPull";
import { clamp } from "../../../shared/helpers";
import {
  type PanelLines,
  type PanelStop,
  columnsFor,
  rowsAcross,
  rowsLayout,
  spreadAcross,
  centredAlong,
} from "../../../shared/helpers/thumbnail-panel";
import { HoveredFramePin, ReturnPin } from "./pins";
import ThumbnailPanel, { type ThumbnailPanelHandle } from "../../../shared/components/ThumbnailPanel";
import ThumbnailPanelHeader, { ThumbnailPanelHeaderSlider } from "../../../shared/components/ThumbnailPanelHeader";
import { INSIDE_TAB_LENGTH, TAB_WIDTH } from "../../../shared/components/ThumbnailPanelTab";
import { useFeedback } from "../../../shared/components/FeedbackOverlay";
import { useTimelineDemo } from "./useTimelineDemo";
import { type TimelineFrame, useTimelineFrames } from "./useTimelineFrames";
import { usePullFromProgressBar } from "./usePullFromProgressBar";
import "./TimelineFrames.scss";

/** Room at the top of the panel for its header, until it's measured (it's taller when it wraps) */
const HEADER_HEIGHT = 64;
/** Room at the bottom of the panel, between the frames and the progress bar, for its scroll bar */
const SCROLL_BAR_ROOM = 20;
/**
 * The frames' width's range, in px: the same on every device, as what matters is being able to make them out (sized by
 * the screen, a phone's were half a desktop's)
 */
export const TIMELINE_FRAME_WIDTH_RANGE = [100, 160] as const;
function formatTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

/** How far `element`'s top left is from `ancestor`'s, by layout (which forced landscape's rotation doesn't change) */
function offsetWithin(element: HTMLElement, ancestor: HTMLElement) {
  let top = 0;
  let left = 0;
  let current: HTMLElement | null = element;
  while (current && current !== ancestor) {
    top += current.offsetTop;
    left += current.offsetLeft;
    const parent: Element | null = current.offsetParent;
    current = parent instanceof HTMLElement && ancestor.contains(parent) ? parent : null;
  }
  return { top, left };
}

/** Where the progress bar's line is in the slide, by layout */
function progressBarWithin(progressControl: HTMLElement, slide: HTMLElement) {
  const holder = progressControl.querySelector<HTMLElement>(".vjs-progress-holder") ?? progressControl;
  const { top, left } = offsetWithin(holder, slide);
  // MediaSlide moves it down with `translate`, which layout doesn't count
  const [, down = "0"] = getComputedStyle(progressControl).translate?.split(" ") ?? [];
  return { left, top: top + (parseFloat(down) || 0), width: holder.offsetWidth };
}

export type TimelineFramesProps = {
  player: VideoJsPlayer | null;
  /** The slide the panel's shown in, over its other controls, above the video's control bar */
  slideElement: HTMLElement | null;
  scene: GQL.SceneDataFragment;
  isCurrentVideo: boolean;
  /** For a marker's clip: where it starts and ends in the scene. Frames outside it aren't shown */
  clip?: { start: number; end: number };
  /** The part of the video the slide plays (a fixed or random play length), in the player's time. Frames outside it are dimmed */
  playedRange?: { start: number; end?: number };
  /** Called as the panel opens and closes */
  onOpenChange?: (open: boolean) => void;
  /** Called when the video's moved by picking a frame, or going back to where it was */
  onPick?: () => void;
};

/**
 * Frames from the current video, pulled up out of the progress bar while scrubbing: a strip of frames around the
 * scrub, then a grid of the whole video. Moving the video while it's open pins where it was on the progress bar, to go
 * back to.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
const TimelineFrames: React.FC<TimelineFramesProps> = ({
  player,
  slideElement,
  scene,
  isCurrentVideo,
  clip,
  playedRange,
  onOpenChange,
  onPick,
}) => {
  const setTvConfig = useTvConfig((state) => state.set);
  const savedFrameWidth = useTvConfig((state) => state.timelineFrameWidth);
  // Shown as it's dragged or pinched, saved once it's still. Kept within its range: one saved before the range last
  // changed may be outside it
  const [frameWidth, setFrameWidth] = useDraftValue(
    clamp(TIMELINE_FRAME_WIDTH_RANGE[0], savedFrameWidth, TIMELINE_FRAME_WIDTH_RANGE[1]),
    (width) => setTvConfig("timelineFrameWidth", width),
  );
  const setGlobalState = useGlobalState((state) => state.set);

  const { frames, frameAt, sprite, frameStep, frameStepChoices, setFrameStep } = useTimelineFrames({
    scene,
    isCurrentVideo,
    clip,
  });

  // Sizes, by layout (which forced landscape's rotation doesn't change): the panel sits on the control bar's top
  const controlBar = player?.getChild("ControlBar")?.el() as HTMLElement | undefined;
  const progressControl = player?.getChild("ControlBar")?.getChild("ProgressControl")?.el() as HTMLElement | undefined;
  const playerElement = player && !player.isDisposed() ? (player.el() as HTMLElement) : undefined;
  const [playerSize, setPlayerSize] = useState({
    width: 0,
    controlBarTop: 0,
    slideHeight: 0,
    playerTop: 0,
    playerHeight: 0,
    progressBar: { left: 0, top: 0, width: 0 },
  });
  // Whenever any of them changes size, as the player isn't laid out yet when it's first given
  useResizeObserver(
    () => [slideElement, playerElement, controlBar, progressControl],
    () => {
      if (!slideElement || !playerElement || !controlBar || !progressControl) return;
      setPlayerSize({
        width: slideElement.offsetWidth,
        controlBarTop: offsetWithin(controlBar, slideElement).top,
        slideHeight: slideElement.offsetHeight,
        playerTop: offsetWithin(playerElement, slideElement).top,
        playerHeight: playerElement.offsetHeight,
        progressBar: progressBarWithin(progressControl, slideElement),
      });
    },
    { deps: [slideElement, playerElement, controlBar, progressControl] },
  );
  // Inside the safe area
  const insets = useSafeInsets();
  const aspect = frames[0] ? frames[0].height / frames[0].width : 9 / 16;
  const tileHeight = frameWidth * aspect;
  const [headerHeight, setHeaderHeight] = useState(HEADER_HEIGHT);
  // Rows of frames scrolling sideways, between the header and the scroll bar: one (a strip), then more, each the size
  // set, resting on the control bar, as many as fit above it. Then the grid, filling all of the slide's height, over
  // the control bar (with the video covered, there's nothing to scrub to), as many as fit there, its scroll bar clear
  // of the bottom's safe area
  const rowsExtent = useCallback(
    (rows: number) => rowsAcross(rows, tileHeight, headerHeight, SCROLL_BAR_ROOM),
    [tileHeight, headerHeight],
  );
  const aboveControlBar = playerSize.controlBarTop - insets.top;
  const belowControlBar = playerSize.slideHeight - playerSize.controlBarTop;
  const fullExtent = Math.max(rowsExtent(1), aboveControlBar + belowControlBar);
  const gridCrossEnd = SCROLL_BAR_ROOM + insets.bottom;
  const gridRows = columnsFor(fullExtent - headerHeight - gridCrossEnd, tileHeight);
  // Where it can settle: closed, each number of rows that fits above the control bar with its tab clear of the top's
  // safe area (and that there are frames for: always one), and the grid
  const stops = useMemo(() => {
    const list: PanelStop[] = [{ lines: 0, extent: 0 }];
    for (let rows = 1; rows < gridRows && rows <= Math.max(1, frames.length); rows++) {
      const extent = rowsExtent(rows);
      if (extent + TAB_WIDTH > aboveControlBar) break;
      list.push({ lines: rows, extent });
    }
    list.push({ lines: "grid", extent: fullExtent });
    return list;
  }, [rowsExtent, gridRows, fullExtent, aboveControlBar, frames.length]);

  // How many rows it shows. It's open (in global state) from when it's first pulled up, so the feed overview hides
  const [panelRows, setPanelRowsState] = useState<PanelLines>(0);
  const setPanelRows = useCallback(
    (rows: PanelLines) => {
      setPanelRowsState(rows);
      if (rows !== 0) setGlobalState("thumbnailPanel", { kind: "timeline" });
      else if (useGlobalState.getState().thumbnailPanel?.kind === "timeline") setGlobalState("thumbnailPanel", null);
    },
    [setGlobalState],
  );
  const panelPull = usePanelPull(stops, panelRows);
  const { extent, extentRef, layoutStop, pulling, closing, fadingOut, startPull, pull, endPull, closeAtOnce } =
    panelPull;
  const open = extent > 0;
  // The panel rests on the control bar, until it's past its last level of rows (the most that fit above the bar): then
  // its bottom moves down with it, reaching the slide's bottom as it reaches the grid, its top rising all the while
  const lastRowsExtent = stops.length > 2 ? stops[stops.length - 2].extent : 0;
  const panelBottomFor = (panelExtent: number) =>
    belowControlBar * (1 - clamp(0, (panelExtent - lastRowsExtent) / Math.max(1, fullExtent - lastRowsExtent), 1));
  const panelBottom = panelBottomFor(extent);
  /** Where the panel's top is in the slide with it `panelExtent` tall */
  const panelTopFor = (panelExtent: number) => playerSize.slideHeight - panelBottomFor(panelExtent) - panelExtent;
  /**
   * How tall the panel is with its top at `top` in the slide: a pull follows the pointer with the panel's top, so
   * pulling it to the top of the screen reaches the grid, its bottom moving down as it goes
   */
  const extentForPanelTop = (top: number) => {
    const restingTop = playerSize.controlBarTop - lastRowsExtent;
    if (top >= restingTop) return clamp(0, playerSize.controlBarTop - top, lastRowsExtent);
    const towardsGrid = clamp(0, (restingTop - top) / Math.max(1, restingTop - insets.top), 1);
    return lastRowsExtent + towardsGrid * (fullExtent - lastRowsExtent);
  };
  // Full (its tab inside it, hanging from its top) once its tab would cross into the top's safe area, on its way to the
  // grid, or at it
  const isFull = open && panelTopFor(extent) - TAB_WIDTH < insets.top;
  const latestOnOpenChange = useLatest(onOpenChange);

  useEffect(() => {
    latestOnOpenChange.current?.(open);
  }, [open]);
  // The progress bar's own preview thumbnail would show over the frames
  useEffect(() => {
    if (!player || player.isDisposed()) return;
    player.toggleClass("timeline-frames-open", open);
  }, [player, open]);

  // Whether the video was playing before the panel was opened (it's paused while it's open), to play on once it's closed
  const wasPlayingRef = useRef(false);
  // Where the video was before it was first moved with the panel open, pinned on the progress bar to go back to
  const [pinnedTime, setPinnedTime] = useState<number>();
  const pinTime = (time: number) => setPinnedTime((pinned) => pinned ?? time);
  useEffect(() => {
    if (!open) setPinnedTime(undefined);
  }, [open]);
  // The time being scrubbed to, or the video's while the panel's open
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!player || !open) return;
    const update = () => setTime(player.currentTime());
    update();
    player.on(["timeupdate", "seeking"], update);
    return () => {
      if (!player.isDisposed()) player.off(["timeupdate", "seeking"], update);
    };
  }, [player, open]);

  const close = useCallback(
    (playOn: boolean) => {
      const wasPlaying = wasPlayingRef.current;
      wasPlayingRef.current = false;
      setPinnedTime(undefined);
      setPanelRows(0);
      if (playOn && wasPlaying && player && !player.isDisposed()) void player.play();
    },
    [player, setPanelRows],
  );

  // The strip slides under a scrub, but stays still when one of its frames is picked, rather than moving it out from
  // under the pointer
  const [followScrub, setFollowScrub] = useState(true);
  const panelRef = useRef<ThumbnailPanelHandle>(null);
  const moveTo = (newTime: number) => {
    if (!player || player.isDisposed()) return;
    setFollowScrub(false);
    player.currentTime(newTime);
    setTime(newTime);
    onPick?.();
  };

  const pick = (frame: TimelineFrame) => {
    if (!player || player.isDisposed()) return;
    pinTime(player.currentTime());
    moveTo(frame.time);
    // The grid covers the video and the progress bar, so it makes way for them: down to a strip, or closed where there's
    // no room for one
    if (panelRows !== "grid") return;
    const strip = stops[1];
    if (strip && strip.lines !== "grid") setPanelRows(strip.lines);
    else close(true);
  };

  const goBack = () => {
    if (pinnedTime === undefined) return;
    moveTo(pinnedTime);
    setPinnedTime(undefined);
    panelRef.current?.scrollToIndex(frameAt(pinnedTime));
  };

  // Opened by the `timeline-frames` button: a strip, as dragging up from the progress bar gives, with the video paused
  // until it's closed
  const setFeedback = useFeedback((state) => state.setFeedback);
  const show = () => {
    if (!player || player.isDisposed() || extentRef.current > 0) return;
    if (!frames.length) {
      setFeedback("No frames for this video");
      return;
    }
    wasPlayingRef.current = !player.paused();
    player.pause();
    setPanelRows(stops[1]?.lines ?? "grid");
  };
  const latestShowClose = useLatest({ show, close });
  const setMediaItemState = useMediaItemState((state) => state.set);
  useEffect(() => {
    setMediaItemState("timelineFrames", {
      open,
      show: () => latestShowClose.current.show(),
      close: () => latestShowClose.current.close(true),
    });
  }, [open, setMediaItemState]);
  useEffect(() => () => setMediaItemState("timelineFrames", null), [setMediaItemState]);

  // Closes without playing on when the slide stops being current, or the feed overview opens
  const feedOverviewOpen = useGlobalState((state) => state.thumbnailPanel?.kind === "feed");
  const closesPanel = !isCurrentVideo || feedOverviewOpen;
  useEffect(() => {
    if (closesPanel && extentRef.current > 0) latestShowClose.current.close(false);
  }, [closesPanel, extentRef]);

  /** Starts pulling the panel up out of the progress bar */
  const startPullFromBar = () => {
    startPull();
    setGlobalState("thumbnailPanel", { kind: "timeline" });
  };
  /** ...until its top's `height` above the bar */
  const pullFromBar = (height: number) => pull(extentForPanelTop(playerSize.controlBarTop - height));
  /** The panel's let go at the level with `rows` */
  const letGoAt = (rows: PanelLines) => {
    // Let go closed, it plays on, as closing it does
    if (rows === 0) close(true);
    else setPanelRows(rows);
  };
  const endPullFromBar = () => letGoAt(endPull().lines);
  usePullFromProgressBar(
    { player, isCurrentVideo },
    {
      canPull: frames.length > 0,
      isOpen: () => extentRef.current > 0,
      onPress(time) {
        if (extentRef.current > 0) pinTime(time);
        else wasPlayingRef.current = !player?.paused();
        setFollowScrub(true);
      },
      onPullStart: startPullFromBar,
      onPull: pullFromBar,
      onPullEnd: endPullFromBar,
    },
  );

  useTimelineDemo(
    { player, isCurrentVideo },
    {
      frames,
      stripHeight: stops[1]?.extent ?? 0,
      isOpen: () => extentRef.current > 0,
      followScrub: () => setFollowScrub(true),
      setPlaysOn: (playsOn) => {
        wasPlayingRef.current = playsOn;
      },
      startPull: startPullFromBar,
      pull: pullFromBar,
      endPull: endPullFromBar,
      pick,
      show,
      close,
      closeAtOnce,
    },
  );

  // Pulling it up or down from the panel itself (which scrolls sideways), its header or its tab
  const { dragHandlers, dragging, justDragged } = usePanelDrag({
    panel: panelPull,
    axis: "y",
    extentAfter: (from, moved) => extentForPanelTop(panelTopFor(from) + moved),
    onLetGo: letGoAt,
    stopPropagation: true,
  });

  const focusIndex = frameAt(time);
  // Full, the tab's inside the panel, hanging from its top: in the middle of the header's line if there's room there,
  // otherwise above it
  const [tabInHeader, setTabInHeader] = useState(false);
  const tabRoom = isFull && !tabInHeader ? TAB_WIDTH : 0;
  // The rows laid out: those of the level a pull is nearest, or the one it's at or settling on, the size set (the
  // grid's stretched to fill it), across the panel as it is: while it's pulled about they stay the same size, spread
  // evenly across a taller panel, or squeezed shorter by a shorter one, each frame cropped top and bottom. Too few to scroll, they're centred along it
  // (inside the safe area, as the panel's scroll is)
  const layoutRows = layoutStop.lines === "grid" ? gridRows : Math.max(1, layoutStop.lines);
  const layoutExtent = layoutStop.lines === "grid" ? fullExtent : rowsExtent(layoutRows);
  const layout = useMemo(() => {
    const rows = rowsLayout(
      frames.length,
      layoutExtent,
      layoutRows,
      aspect,
      headerHeight,
      layoutStop.lines === "grid" ? gridCrossEnd : SCROLL_BAR_ROOM,
    );
    const spread = spreadAcross(
      tabRoom ? { ...rows, crossStart: rows.crossStart + tabRoom, across: rows.across + tabRoom } : rows,
      extent,
    );
    return centredAlong(spread, playerSize.width - insets.left - insets.right);
  }, [
    frames.length,
    layoutExtent,
    layoutRows,
    aspect,
    headerHeight,
    layoutStop.lines,
    gridCrossEnd,
    tabRoom,
    extent,
    playerSize.width,
    insets.left,
    insets.right,
  ]);

  /** The scene's markers in a frame (from its start up to its end), by name: a marker's title, or its tag's */
  const markersIn = (frame: TimelineFrame) =>
    scene.scene_markers
      .filter((marker) => marker.seconds >= frame.start && marker.seconds < frame.end)
      .map((marker) => marker.title || marker.primary_tag.name);
  const outsidePlayed = (frame: TimelineFrame) =>
    !!playedRange &&
    (frame.time + (frame.end - frame.start) <= playedRange.start ||
      (playedRange.end !== undefined && frame.time > playedRange.end));

  const renderTile = (index: number, style: React.CSSProperties) => {
    const frame = frames[index];
    if (!frame) return null;
    // Covering the tile, centred: squeezed (the panel shorter than its rows), it's cropped top and bottom
    const [width, height] = [Number(style.width), Number(style.height)];
    const scale = Math.max(width / frame.width, height / frame.height);
    const markers = markersIn(frame);
    const dimmed = outsidePlayed(frame);
    const label = formatTime(frame.time);
    return (
      <button
        key={index}
        type="button"
        className={cx("timeline-frame", { current: index === focusIndex, dimmed })}
        data-tile-index={index}
        data-testid="TimelineFrames--frame"
        aria-label={[label, ...markers].join(", ")}
        disabled={dimmed}
        onClick={() => {
          // The click that comes with letting go of a drag mustn't pick the frame it lands on
          if (!justDragged()) pick(frame);
        }}
        style={{
          ...style,
          backgroundImage: `url("${frame.image}")`,
          backgroundSize: `${sprite.width * scale}px ${sprite.height * scale}px`,
          backgroundPosition: `${-frame.x * scale + (width - frame.width * scale) / 2}px ${-frame.y * scale + (height - frame.height * scale) / 2}px`,
        }}
      >
        {/* Its markers, always shown, at its top */}
        {markers.length > 0 && (
          <span className="frame-markers" aria-hidden>
            {markers.map((name, markerIndex) => (
              <span className="frame-marker" key={markerIndex}>
                {name}
              </span>
            ))}
          </span>
        )}
        <span className="frame-time" aria-hidden>
          {label}
        </span>
      </button>
    );
  };

  const duration = player && !player.isDisposed() ? player.duration() : 0;
  // The frame a mouse or a pen's over, pinned on the progress bar, and the last there was, for its pin to fade out where
  // it was
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  useEffect(() => {
    if (!open) setHoveredIndex(null);
  }, [open]);
  const hoveredFrame = hoveredIndex === null ? undefined : frames[hoveredIndex];
  const lastHoveredTimeRef = useRef(0);
  if (hoveredFrame) lastHoveredTimeRef.current = hoveredFrame.time;
  // Pins only while the progress bar's in view, not covered by the panel on its way to the grid
  const pinsShown = panelRows !== 0 && !closing && extent <= lastRowsExtent + 1;
  const alongBar = (at: number) => `${clamp(0, at / duration, 1) * 100}%`;
  return (
    <>
      {/* Over the panel, which comes down to the control bar. So in the slide, not the player: the player's in a stacking
        context of its own, under the panel */}
      {open &&
        slideElement &&
        duration > 0 &&
        createPortal(
          <div
            className="timeline-frames-pins"
            style={playerSize.progressBar}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            {pinnedTime !== undefined && (
              <ReturnPin
                shown={pinsShown}
                onClick={goBack}
                title="Go back to where the video was"
                aria-label={`Go back to ${formatTime(pinnedTime)}, where the video was`}
                style={{ left: alongBar(pinnedTime) }}
                data-testid="TimelineFrames--return-pin"
              />
            )}
            <HoveredFramePin
              shown={pinsShown && !!hoveredFrame}
              style={{ left: alongBar(lastHoveredTimeRef.current) }}
              data-testid="TimelineFrames--hovered-frame-pin"
            />
          </div>,
          slideElement,
        )}
      {/* The panel's background carries on under the control bar to the slide's bottom, so the bar's on the panel, not
        the video. In the player, between the video and its controls: the player's in a stacking context of its own (the
        CRT effect's), so nothing outside it can be under its controls and over its video. It slides down out of the
        panel as it comes out, and back up as soon as it's closing (always there, so it can slide). Its presses are its own, as the
        panel's are */}
      {playerElement &&
        createPortal(
          <div
            className={cx("timeline-frames-under", { shown: extent > 0 && (pulling || panelRows !== 0) })}
            style={{
              top: playerSize.controlBarTop - playerSize.playerTop,
              bottom: playerSize.playerTop + playerSize.playerHeight - playerSize.slideHeight,
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            data-testid="TimelineFrames--under"
          />,
          playerElement,
        )}
      {(open || dragging || pulling || fadingOut) &&
        slideElement &&
        createPortal(
          <ThumbnailPanel
            ref={panelRef}
            edge="bottom"
            extent={extent}
            layout={layout}
            focusIndex={focusIndex}
            followFocus={followScrub}
            onTileHover={setHoveredIndex}
            renderTile={renderTile}
            className="timeline-frames-panel"
            onPinch={(factor) =>
              setFrameWidth((width) =>
                clamp(TIMELINE_FRAME_WIDTH_RANGE[0], width * factor, TIMELINE_FRAME_WIDTH_RANGE[1]),
              )
            }
            // Over the slide above the video's control bar, so the progress bar stays in view below it, until it's pulled
            // past its rows towards the grid, which covers the bar too
            frameClassName="timeline-frames-frame"
            frameStyle={{ bottom: panelBottom }}
            header={
              // Taking the pointer at once, as the tab does: a quick drag would leave it before it's decided which way it's going
              <div
                className="timeline-frames-header"
                style={{ paddingTop: tabRoom }}
                {...dragHandlers({ captureAtOnce: true })}
              >
                <ThumbnailPanelHeader
                  title={scene.title || "Frames"}
                  info={`${formatTime(time)} / ${formatTime(duration)}`}
                  size={frameWidth}
                  sizeRange={TIMELINE_FRAME_WIDTH_RANGE}
                  sizeStep={1}
                  onSizeChange={setFrameWidth}
                  sizeLabel="Frame size"
                  controls={
                    <>
                      {frameStepChoices.length > 1 && (
                        // How many of the video's frames it shows: every one at the right, fewer to the left, a position for
                        // each number it can show. It fills from the left as the size does, full with every frame
                        <ThumbnailPanelHeaderSlider
                          className="frame-step"
                          value={frameStepChoices.length - 1 - frameStepChoices.indexOf(frameStep)}
                          range={[0, frameStepChoices.length - 1]}
                          step={1}
                          onChange={(position) =>
                            setFrameStep(frameStepChoices[frameStepChoices.length - 1 - position] ?? 1)
                          }
                          label="Frames shown"
                          startIcon={<span className="step-icon sparse" aria-hidden />}
                          endIcon={<span className="step-icon dense" aria-hidden />}
                        />
                      )}
                    </>
                  }
                  onHeightChange={setHeaderHeight}
                  centreGap={isFull ? INSIDE_TAB_LENGTH : undefined}
                  onCentreGapFitsChange={setTabInHeader}
                />
              </div>
            }
            // As the feed overview's: darkening as the strip comes up, and closing it when tapped
            backdrop={
              open
                ? {
                    opacity: 0.2 * Math.min(1, extent / (stops[1]?.extent || fullExtent)),
                    onClick: () => close(true),
                    "data-testid": "TimelineFrames--backdrop",
                  }
                : undefined
            }
            // Tapped, its halves open the panel right up to the grid or close it, and dragged, either pulls
            // the panel, a row at a time
            tab={{
              inside: isFull,
              className: "timeline-frames-tab",
              "data-testid": "TimelineFrames--tab",
              expand: {
                "data-testid": "TimelineFrames--expand",
                ...dragHandlers({ captureAtOnce: true, onTap: () => setPanelRows("grid") }),
              },
              collapse: {
                "data-testid": "TimelineFrames--collapse",
                ...dragHandlers({ captureAtOnce: true, onTap: () => close(true) }),
              },
              grip: { "data-testid": "TimelineFrames--grip", ...dragHandlers({ captureAtOnce: true }) },
            }}
            closing={closing}
            tabFadingOut={fadingOut}
            scrollBar
            {...dragHandlers()}
          />,
          slideElement,
        )}
    </>
  );
};

export default TimelineFrames;
