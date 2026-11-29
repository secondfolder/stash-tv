import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import cx from "classnames";
import type { VideoJsPlayer } from "video.js";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { getLogger } from "@logtape/logtape";
import { useTvConfig } from "../../store/tvConfig";
import { useGlobalState } from "../../store/globalState";
import { useSafeInsets } from "../../hooks/useSafeInsets";
import { useDraftValue } from "../../hooks/useDraftValue";
import { clamp } from "../../helpers";
import {
  PanelLevel,
  columnsFor,
  gridLayout,
  levelExtent,
  snapLevel,
  stripExtentFor,
  stripLayout,
} from "../../helpers/thumbnail-panel";
import { SpriteFrame, frameIndexAt, parseThumbnailsVtt, spriteSize } from "../../helpers/thumbnails-vtt";
import ThumbnailPanel from "../ThumbnailPanel";
import ThumbnailPanelHeader from "../ThumbnailPanelHeader";
import "./TimelineFrames.scss";

const logger = getLogger(["stash-tv", "TimelineFrames"]);

/** How far up a scrub must go before the strip starts to rise */
const RISE_THRESHOLD = 12
/** How long the panel takes to settle on a level when let go */
const SETTLE_DURATION = 220
/** Room at the top of the grid for its header, until it's measured (it's taller when it wraps) */
const HEADER_HEIGHT = 64
/** Room above the header for its grip */
const HEADER_GRIP_HEIGHT = 12
/** The frame size's range, as a fraction of the screen's shorter side */
export const TIMELINE_FRAME_SIZE_RANGE = [0.14, 0.5] as const

/** A frame as the timeline shows it: in the player's time, which for a marker is its clip's */
type TimelineFrame = SpriteFrame & { time: number }

const frameCache = new Map<string, Promise<SpriteFrame[]>>()
/** A scene's sprite frames. Stash gives `paths.vtt` even with no sprite generated: then there are none */
function loadFrames(vttUrl: string): Promise<SpriteFrame[]> {
  let frames = frameCache.get(vttUrl)
  if (!frames) {
    frames = fetch(vttUrl)
      .then(response => response.ok ? response.text() : "")
      .then(text => parseThumbnailsVtt(text, vttUrl))
      .catch(error => {
        logger.warn("Couldn't load the scene's thumbnails VTT {*}", { vttUrl, error })
        frameCache.delete(vttUrl)
        return []
      })
    frameCache.set(vttUrl, frames)
  }
  return frames
}

function formatTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const secs = String(whole % 60).padStart(2, "0")
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`
}

/** How far `element`'s top is from `ancestor`'s, by layout (which forced landscape's rotation doesn't change) */
function offsetTopWithin(element: HTMLElement, ancestor: HTMLElement) {
  let top = 0
  let current: HTMLElement | null = element
  while (current && current !== ancestor) {
    top += current.offsetTop
    const parent: Element | null = current.offsetParent
    current = parent instanceof HTMLElement && ancestor.contains(parent) ? parent : null
  }
  return top
}

export type TimelineFramesProps = {
  player: VideoJsPlayer | null
  /** The slide the panel's shown in, over its other controls, above the video's control bar */
  slideElement: HTMLElement | null
  scene: GQL.SceneDataFragment
  isCurrentVideo: boolean
  /** For a marker's clip: where it starts and ends in the scene. Frames outside it aren't shown */
  clip?: { start: number, end: number }
  /** The part of the video the slide plays (a fixed or random play length), in the player's time. Frames outside it are dimmed */
  playedRange?: { start: number, end?: number }
  /** Called as the panel opens and closes */
  onOpenChange?: (open: boolean) => void
}

/**
 * Frames from the current video, pulled up out of the progress bar while scrubbing: a strip of frames around the
 * scrub, then a grid of the whole video. Closing it without picking a frame goes back to where the video was.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
const TimelineFrames: React.FC<TimelineFramesProps> = ({ player, slideElement, scene, isCurrentVideo, clip, playedRange, onOpenChange }) => {
  const { timelineFrameSize: savedFrameSize, set: setTvConfig } = useTvConfig();
  // Shown as it's dragged or pinched, saved once it's still
  const [timelineFrameSize, setFrameSize] = useDraftValue(savedFrameSize, size => setTvConfig("timelineFrameSize", size));
  const thumbnailPanel = useGlobalState(state => state.thumbnailPanel);
  const setGlobalState = useGlobalState(state => state.set);

  const [sceneFrames, setSceneFrames] = useState<SpriteFrame[]>([]);
  const vttUrl = scene.paths.vtt;
  useEffect(() => {
    if (!isCurrentVideo || !vttUrl) return;
    let cancelled = false;
    loadFrames(vttUrl).then(frames => { if (!cancelled) setSceneFrames(frames) });
    return () => { cancelled = true };
  }, [isCurrentVideo, vttUrl]);
  const frames = useMemo((): TimelineFrame[] => {
    if (!clip) return sceneFrames.map(frame => ({ ...frame, time: frame.start }));
    return sceneFrames
      .filter(frame => frame.end > clip.start && frame.start < clip.end)
      .map(frame => ({ ...frame, time: Math.max(0, frame.start - clip.start) }));
  }, [sceneFrames, clip?.start, clip?.end]);
  const sprite = useMemo(() => spriteSize(frames), [frames]);

  // Sizes, by layout (which forced landscape's rotation doesn't change): the panel sits on the control bar's top
  const controlBar = player?.getChild("ControlBar")?.el() as HTMLElement | undefined;
  const progressControl = player?.getChild("ControlBar")?.getChild("ProgressControl")?.el() as HTMLElement | undefined;
  const [playerSize, setPlayerSize] = useState({ width: 0, controlBarTop: 0, slideHeight: 0 });
  useLayoutEffect(() => {
    if (!slideElement || !controlBar) return;
    const measure = () => setPlayerSize({
      width: slideElement.offsetWidth,
      controlBarTop: offsetTopWithin(controlBar, slideElement),
      slideHeight: slideElement.offsetHeight,
    });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [slideElement, controlBar]);
  // Inside the safe area
  const insets = useSafeInsets();
  const across = Math.max(1, playerSize.width - insets.left - insets.right);
  const tileWidth = timelineFrameSize * Math.min(window.innerWidth, window.innerHeight);
  const aspect = frames[0] ? frames[0].height / frames[0].width : 9 / 16;
  const stripExtent = stripExtentFor(tileWidth * aspect);
  const fullExtent = Math.max(stripExtent, playerSize.controlBarTop - 8 - insets.top);

  const [extent, setExtent] = useState(0);
  const extentRef = useRef(0);
  extentRef.current = extent;
  const open = extent > 0;
  const isGrid = extent > stripExtent * 1.5;
  const isFull = extent >= fullExtent - 1;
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

  useEffect(() => { onOpenChange?.(open) }, [open]);
  // The progress bar's own preview thumbnail would show over the frames
  useEffect(() => {
    if (!player || player.isDisposed()) return;
    player.toggleClass("timeline-frames-open", open);
  }, [player, open]);

  // Where the video was before the scrub that opened the panel, and whether it was playing, to go back to on closing
  const originRef = useRef<{ time: number, playing: boolean }>();
  const [originTime, setOriginTime] = useState<number>();
  // The time being scrubbed to, or the video's while the panel's open
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!player || !open) return;
    const update = () => setTime(player.currentTime());
    update();
    player.on(["timeupdate", "seeking"], update);
    return () => { if (!player.isDisposed()) player.off(["timeupdate", "seeking"], update) };
  }, [player, open]);

  const close = useCallback((goBack: boolean) => {
    const origin = originRef.current;
    originRef.current = undefined;
    setOriginTime(undefined);
    settleTo(0);
    if (useGlobalState.getState().thumbnailPanel?.kind === "timeline") setGlobalState("thumbnailPanel", null);
    if (goBack && origin && player && !player.isDisposed()) {
      player.currentTime(origin.time);
      if (origin.playing) void player.play();
    }
  }, [player, settleTo, setGlobalState]);

  const pick = (frame: TimelineFrame) => {
    originRef.current = undefined;
    close(false);
    if (!player || player.isDisposed()) return;
    player.currentTime(frame.time);
    void player.play();
  };

  // Closes without going back when the slide stops being current, or the feed overview opens
  useEffect(() => {
    if (!isCurrentVideo && extentRef.current > 0) close(false);
  }, [isCurrentVideo]);
  useEffect(() => {
    if (thumbnailPanel?.kind === "feed" && extentRef.current > 0) close(false);
  }, [thumbnailPanel?.kind]);

  // The gesture: pressing the progress bar scrubs as always (Video.js's seek bar handles that). Dragging up from it
  // raises the panel. MediaSlide stops `pointermove` leaving the progress control, so it takes the pointer and listens
  // there itself.
  const dragRef = useRef<{ pointerId: number, y: number, extent: number }>();
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const levelsRef = useRef({ stripExtent, fullExtent });
  levelsRef.current = { stripExtent, fullExtent };
  useEffect(() => {
    if (!progressControl || !player || !isCurrentVideo) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      // Before Video.js's own (compatibility) mousedown moves the video
      if (extentRef.current === 0) originRef.current = { time: player.currentTime(), playing: !player.paused() };
      dragRef.current = { pointerId: event.pointerId, y: event.clientY, extent: extentRef.current };
      progressControl.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      // With no frames (none generated, or not loaded yet) it's just a scrub
      if (!drag || drag.pointerId !== event.pointerId || !framesRef.current.length) return;
      const up = drag.y - event.clientY;
      const newExtent = clamp(0, drag.extent + (drag.extent === 0 ? Math.max(0, up - RISE_THRESHOLD) : up), levelsRef.current.fullExtent);
      if (newExtent > 0 && extentRef.current === 0) {
        setGlobalState("thumbnailPanel", { kind: "timeline" });
        setOriginTime(originRef.current?.time);
      }
      setExtent(newExtent);
    };
    const onPointerUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = undefined;
      const { stripExtent, fullExtent } = levelsRef.current;
      const level: PanelLevel = snapLevel(extentRef.current, stripExtent, fullExtent);
      if (level === "closed") {
        // An ordinary scrub: the video plays from where it was let go, as Video.js does
        originRef.current = undefined;
        setOriginTime(undefined);
        settleTo(0);
        if (useGlobalState.getState().thumbnailPanel?.kind === "timeline") setGlobalState("thumbnailPanel", null);
        return;
      }
      // Left open: the video stays paused. Video.js plays it on mouseup if it was playing when the scrub started,
      // which comes after this, so it's told it wasn't
      const seekBar = player.getChild("ControlBar")?.getChild("ProgressControl")?.getChild("SeekBar") as { videoWasPlaying?: boolean } | undefined;
      if (seekBar) seekBar.videoWasPlaying = false;
      settleTo(levelExtent(level, stripExtent, fullExtent));
    };
    progressControl.addEventListener("pointerdown", onPointerDown);
    progressControl.addEventListener("pointermove", onPointerMove);
    progressControl.addEventListener("pointerup", onPointerUp);
    progressControl.addEventListener("pointercancel", onPointerUp);
    return () => {
      progressControl.removeEventListener("pointerdown", onPointerDown);
      progressControl.removeEventListener("pointermove", onPointerMove);
      progressControl.removeEventListener("pointerup", onPointerUp);
      progressControl.removeEventListener("pointercancel", onPointerUp);
    };
  }, [progressControl, player, isCurrentVideo, settleTo, setGlobalState]);

  // Resizing from the panel itself: dragging the strip up or down, or the grid's header
  const resizeRef = useRef<{ pointerId: number, y: number, x: number, extent: number, resizing: boolean }>();
  // The panel stays while it's resized, even dragged right down: gone, it would never hear the pointer let go
  const [resizing, setResizing] = useState(false);
  const onPanelPointerDown = (event: React.PointerEvent<HTMLDivElement>, fromHeader: boolean) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!fromHeader && isGrid) return; // The grid scrolls up and down: it's resized by its header
    if ((event.target as HTMLElement).closest("button, .Slider")) return;
    resizeRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, extent: extentRef.current, resizing: false };
  };
  const onPanelPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    const dx = event.clientX - resize.x;
    const dy = event.clientY - resize.y;
    if (!resize.resizing) {
      if (Math.hypot(dx, dy) < 5) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        resizeRef.current = undefined; // Scrolling along the strip
        return;
      }
      resize.resizing = true;
      setResizing(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    }
    setExtent(clamp(0, resize.extent - dy, fullExtent));
  };
  const lastResizeEndRef = useRef(0);
  const onPanelPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    resizeRef.current = undefined;
    if (!resize.resizing) return;
    setResizing(false);
    lastResizeEndRef.current = performance.now();
    const level = snapLevel(extentRef.current, stripExtent, fullExtent);
    if (level === "closed") close(true);
    else settleTo(levelExtent(level, stripExtent, fullExtent));
  };

  const [headerHeight, setHeaderHeight] = useState(HEADER_HEIGHT);
  const focusIndex = Math.min(frames.length - 1, Math.max(0, frameIndexAt(frames.map(frame => ({ ...frame, start: frame.time })), time)));
  const columns = columnsFor(across, tileWidth);
  const layout = useMemo(
    () => isGrid
      ? gridLayout(frames.length, across, columns, aspect, isFull ? headerHeight : 6)
      : stripLayout(frames.length, tileWidth, aspect),
    [isGrid, isFull, frames.length, across, columns, tileWidth, aspect, headerHeight]
  );

  const markerAt = (frame: TimelineFrame) => scene.scene_markers.find(marker => marker.seconds >= frame.start && marker.seconds < frame.end);
  const outsidePlayed = (frame: TimelineFrame) => !!playedRange
    && (frame.time + (frame.end - frame.start) <= playedRange.start || (playedRange.end !== undefined && frame.time > playedRange.end));

  const renderTile = (index: number, style: React.CSSProperties) => {
    const frame = frames[index];
    if (!frame) return null;
    const scale = Number(style.width) / frame.width;
    const marker = markerAt(frame);
    const dimmed = outsidePlayed(frame);
    const label = formatTime(frame.time);
    return (
      <button
        key={index}
        type="button"
        className={cx("timeline-frame", { current: index === focusIndex, marker: !!marker, dimmed })}
        data-tile-index={index}
        data-testid="TimelineFrames--frame"
        aria-label={marker ? `${label}, ${marker.title || marker.primary_tag.name}` : label}
        disabled={dimmed}
        onClick={() => { if (performance.now() - lastResizeEndRef.current > 100) pick(frame) }}
        style={{
          ...style,
          backgroundImage: `url("${frame.image}")`,
          backgroundSize: `${sprite.width * scale}px ${sprite.height * scale}px`,
          backgroundPosition: `${-frame.x * scale}px ${-frame.y * scale}px`,
        }}
      >
        <span className="frame-time" aria-hidden>
          {label}
          {marker && <span className="frame-marker"> · {marker.title || marker.primary_tag.name}</span>}
        </span>
      </button>
    );
  };

  const duration = player && !player.isDisposed() ? player.duration() : 0;
  return <>
    {progressControl && originTime !== undefined && duration > 0 && createPortal(
      <div className="timeline-origin-tick" style={{ left: `${(originTime / duration) * 100}%` }} title="Where the video was" />,
      progressControl,
    )}
    {(open || resizing) && slideElement && createPortal(
      <ThumbnailPanel
        edge="bottom"
        extent={extent}
        layout={layout}
        focusIndex={focusIndex}
        followFocus
        renderTile={renderTile}
        className="timeline-frames-panel"
        onPinch={(factor) => setFrameSize(size => clamp(TIMELINE_FRAME_SIZE_RANGE[0], size * factor, TIMELINE_FRAME_SIZE_RANGE[1]))}
        style={{ bottom: playerSize.slideHeight - playerSize.controlBarTop }}
        onPointerDown={(event) => onPanelPointerDown(event, false)}
        onPointerMove={onPanelPointerMove}
        onPointerUp={onPanelPointerUp}
        onPointerCancel={onPanelPointerUp}
        header={isGrid && (
          <div
            className="timeline-frames-header"
            onPointerDown={(event) => { event.stopPropagation(); onPanelPointerDown(event, true) }}
          >
            <div className="grip" aria-hidden />
            {isFull && (
              <ThumbnailPanelHeader
                title={scene.title || "Frames"}
                info={`${formatTime(time)} / ${formatTime(duration)}`}
                size={timelineFrameSize}
                sizeRange={TIMELINE_FRAME_SIZE_RANGE}
                onSizeChange={setFrameSize}
                sizeLabel="Frame size"
                onHeightChange={(height) => setHeaderHeight(height + HEADER_GRIP_HEIGHT)}
              />
            )}
          </div>
        )}
      />,
      slideElement,
    )}
  </>;
};

export default TimelineFrames;
