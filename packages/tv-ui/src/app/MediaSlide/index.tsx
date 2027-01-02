import cx from "classnames";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./MediaSlide.scss";
import ScenePlayer from "../../features/playback/ScenePlayer";
import videojs, { type VideoJsPlayer } from "video.js";
import { getLogger } from "@logtape/logtape";
import { useShallow } from "zustand/react/shallow";
import { getPlayer as getStashPlayer, setCurrentPlayer } from "stash-ui/dist/src/components/ScenePlayer/util";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { createPortal } from "react-dom";
import { useTvConfig } from "../../config/tvConfig";
import { useGlobalState } from "../../base/globalState";
import CrtEffect from "../../features/playback/CrtEffect";
import { sceneOf, type MediaItem, type MediaItemRef } from "../../shared/helpers/mediaItem";
import { getSceneStreamsKey } from "../../features/playback/getSceneStreamsKey";
import { roundTo } from "../../shared/helpers";
import { isSideways, type Rotation } from "../../base/viewport-rotation";
import {
  MediaItemStateContextProvider,
  useMediaItemState,
  useProvideMediaItemState,
} from "../../shared/state/mediaItemState";
import { useOfferGestureDemo } from "../../base/gestureDemos";
import { useAutomaticPlayback } from "../../features/playback/useAutomaticPlayback";
import { useCustomLoop } from "../../features/playback/useCustomLoop";
import { useCurrentSlideConsoleHelpers } from "../useDevConsoleHelpers";
import { useFollowChromecast } from "../../features/playback/useFollowChromecast";
import { useFollowPictureInPicture } from "../../features/playback/usePictureInPicture";
import { useGestureControls } from "../../features/playback/useGestureControls";
import { useHoldList } from "../../features/playback/useHoldList";
import { useJumps } from "../../features/playback/useJumps";
import { useLiveMediaItem } from "../../shared/hooks/useLiveMediaItem";
import { useMarkerClip } from "../../features/playback/useMarkerClip";
import { useMountLogging } from "../../shared/hooks/useMountLogging";
import { usePlaybackEnd } from "../../features/playback/usePlaybackEnd";
import { usePlaybackRange } from "../../features/playback/usePlaybackRange";
import { useGetPlayer, usePlayer, useProvidePlayer, useRenderOnTimeUpdate } from "../../shared/hooks/usePlayer";
import { usePlayerSettingsSync } from "../../features/playback/usePlayerSettingsSync";
import { useProgressBarTouch } from "../../features/playback/useProgressBarTouch";
import { useSceneInfoOpen } from "../useSceneInfoOpen";
import { useSeeking } from "../../features/playback/useSeeking";
import { useShortcutSeeking } from "../../features/playback/useShortcutSeeking";
import { useStickSkimming } from "../../features/playback/useStickSkimming";
import { useSyncPlayerWithPreferredStream } from "../../features/playback/useSyncPlayerWithPreferredStream";
import { useTimelineUse } from "../../features/playback/useTimelineUse";
import { useUiVisible } from "../../shared/hooks/useUiVisible";
import { useVideoDemo } from "../../features/playback/useVideoDemo";
import { useAnimateVideoZoom, useVideoZoom } from "../../features/playback/useVideoZoom";
import type { ScrollToIndexOptions } from "../VideoScroller";
import { ActionButtonStack } from "../../features/action-buttons/ActionButtonStack";
import HoldList from "../../features/playback/HoldList";
import { LoadingFeedback } from "../../features/playback/LoadingFeedback";
import JumpList from "../../features/playback/JumpList";
import TimelineFrames from "../../features/playback/TimelineFrames";
import { ProgressBarPins } from "../../features/playback/ProgressBarPins";
import SceneInfo from "../../features/scene-info/SceneInfo";
import { SlideControlBar } from "../../features/playback/SlideControlBar";
import { SlideShortcuts } from "../SlideShortcuts";
import { styledBigPlayButton } from "./video-js-plugins/styled-big-play-button";
import "./video-js-plugins/styled-big-play-button.css";

videojs.registerPlugin("styledBigPlayButton", styledBigPlayButton);

// Max length of video for which we disable scroll animation when seeking to next/previous video
const noAnimateDurationThreshold = 30;

type SlideProps = {
  mediaItem: MediaItem;
  changeItemHandler: (
    newIndex: number | ((currentIndex: number) => number),
    scrollOptions?: ScrollToIndexOptions,
  ) => void;
  removeMediaItem: (id: string) => void;
  isCurrentVideo: boolean;
  currentIndex: number;
  index: number;
  /** Whether there are none after it */
  isLast?: boolean;
  style?: React.CSSProperties | undefined;
  className?: string;
  currentlyScrolling?: boolean;
};

export type MediaSlideProps = Omit<SlideProps, "mediaItem"> & { mediaItemRef: MediaItemRef };

/**
 * One entry of the feed: its video, and everything over it.
 *
 * Reads the entry's data live from the Apollo cache, so a background update (a rating, tags, the play position being
 * saved) re-renders the slide with new data rather than remounting it -- unsaved input like an open tag editor's
 * selection survives. @see docs/media-loading.md § "Live item data"
 */
const MediaSlide: React.FC<MediaSlideProps> = ({ mediaItemRef, ...otherProps }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  if (!mediaItem) return null;
  return (
    <MediaItemStateContextProvider
      initialValues={{ preIncrementOCounterValue: sceneOf(mediaItem).o_counter ?? undefined }}
    >
      <Slide {...otherProps} mediaItem={mediaItem} />
    </MediaItemStateContextProvider>
  );
};

export default React.memo(MediaSlide);

const Slide = (props: SlideProps) => {
  const { mediaItem, isCurrentVideo, index } = props;
  const scene = sceneOf(mediaItem);
  const isMarker = mediaItem.entityType === "marker";
  const settings = useTvConfig(
    useShallow((state) => ({
      volume: state.volume,
      playbackRate: state.playbackRate,
      looping: state.looping,
      crtEffect: state.crtEffect,
      crtEffectStrength: state.crtEffectStrength,
      scenePreviewOnly: state.scenePreviewOnly,
      markerPreviewOnly: state.markerPreviewOnly,
      showOnscreenInfo: state.showDebuggingInfo.includes("onscreen-info"),
      autoPlay: state.autoPlay,
      showGuideOverlay: state.showGuideOverlay,
      leftHandedUi: state.leftHandedUi,
    })),
  );
  const { scenePreviewOnly, markerPreviewOnly } = settings;
  const { shown: uiShown, uiIdle } = useUiVisible(mediaItem.id);
  const mediaSlideElementRef = useMediaItemState((state) => state.mediaSlideElementRef);
  const { sceneInfoOpen, setSceneInfoOpen } = useSceneInfoOpen();

  const logger = useMemo(() => getLogger(["stash-tv", "MediaSlide", mediaItem.id]), [mediaItem.id]);
  useMountLogging(`MediaSlide (media id ${mediaItem.id})`);
  useCurrentSlideConsoleHelpers({ isCurrentVideo, mediaItem });

  /* --------------------------------- Player --------------------------------- */

  const player = usePlayer();
  const getPlayer = useGetPlayer();
  const providePlayer = useProvidePlayer();
  const setMediaItemState = useMediaItemState((state) => state.set);
  const setVideoElement = useCallback(
    (element: HTMLElement | null) => setMediaItemState("videoElement", element),
    [setMediaItemState],
  );

  useTellStashCurrentPlayer(isCurrentVideo ? player : null);

  // Keys ScenePlayer (below) so it remounts only when the streams really change. A plain hash of sceneStreams isn't
  // enough: Stash's save-activity mutation (sent every 10s of playback and on pause) evicts all cached findScenes
  // results, so the feed query refetches, and Stash versions that sign stream URLs (stashapp/stash#6529) return
  // a new expires/signature for every stream each time. That remounted the player and restarted playback.
  const sceneStreamsKey = useMemo(() => getSceneStreamsKey(scene.sceneStreams), [scene.sceneStreams]);

  // A slide that appears while the feed's scrolled past it doesn't load its video until it stops
  const [loadingDeferred, setLoadingDeferred] = useState(props.currentlyScrolling);
  if (loadingDeferred && !props.currentlyScrolling) setLoadingDeferred(false);

  useSyncPlayerWithPreferredStream({
    // Only apply stream preference to current and upcoming loaded slides or hasn't loaded yet so we keep buffered data
    // on previous slides.
    enabled: () => index >= props.currentIndex || getPlayer()?.readyState() === 0,
  });

  const { attempt, startedOver, tryAgain, startOver, resumeAfterRetry } = useTryAgain();

  /* ------------------------------ What it plays ----------------------------- */

  const markerClip = useMarkerClip(mediaItem, scene);
  const { playedClip } = markerClip;
  const duration: number | undefined = playedClip ? playedClip.end - playedClip.start : scene.files[0]?.duration;

  const customLoop = useCustomLoop({
    scene,
    clip: playedClip,
    previewOnly: isMarker ? markerPreviewOnly : scenePreviewOnly,
    playWholeScene: () => markerClip.playScene(true),
  });
  const loopingWhole = useStashAutoLoop(duration) || settings.looping;
  const looping = loopingWhole || !!customLoop.range;
  const range = usePlaybackRange({ mediaItem, duration, looping: loopingWhole });

  // If duration changes (such as when scenePreviewOnly is toggled) we manually update the player since the
  // progress bar doesn't seem to update otherwise
  const shownDurationRef = useRef(duration);
  useEffect(() => {
    if (shownDurationRef.current === duration) return;
    shownDurationRef.current = duration;
    if (duration !== undefined) getPlayer()?.duration(duration);
  }, [duration]);

  /* ----------------------------- Changing slides ---------------------------- */

  const goToItem = useGoToItem(props);

  // Deleting the current item shifts every later item down by one index, so re-pinning to the same index
  // (rather than leaving currentIndex untouched, or advancing it) is what lands on the next item. If the
  // deleted item was the last one loaded, this also naturally clamps back to the new last item since there's
  // nothing further to advance to yet.
  const { removeMediaItem, changeItemHandler } = props;
  const handleMediaItemDeleted = useCallback(() => {
    removeMediaItem(mediaItem.id);
    changeItemHandler(index, { behavior: "instant" });
  }, [removeMediaItem, mediaItem.id, changeItemHandler, index]);

  /* --------------------------- Playing and seeking -------------------------- */

  // It plays as soon as the guide starts closing: only once it's gone, the paused video's play button would flash up first
  const guideClosing = useGlobalState((state) => state.guideClosing);
  const autoplay = settings.autoPlay && isCurrentVideo && (!settings.showGuideOverlay || guideClosing);

  useFollowPictureInPicture({ isCurrentVideo, goToItem });
  // Before anything that pauses the player (see `useFollowChromecast()`)
  useFollowChromecast({
    isCurrentVideo,
    autoplay,
    defaultStart: (playedClip?.start ?? 0) + (range.start ?? 0),
  });
  useAutomaticPlayback({ isCurrentVideo, autoplay });

  // What a looping video loops between, or where one that isn't looping ends
  const loop = customLoop.range ?? range;
  const timelineUse = useTimelineUse({ mediaItemId: mediaItem.id, isCurrentVideo });
  useProgressBarTouch({ isCurrentVideo, onTouchingChange: timelineUse.setSeeking });
  const seeking = useSeeking({
    isCurrentVideo,
    looping,
    initialTimestamp: loop.start,
    endTimestamp: loop.end,
    onSeekingChange: timelineUse.setSeeking,
    logger,
  });
  usePlayerSettingsSync({ seeking, logger });
  const videoDemo = useVideoDemo({ start: loop.start, end: loop.end });
  useOfferGestureDemo("video", isCurrentVideo ? videoDemo : null);
  const jumps = useJumps({
    mediaItem,
    scene,
    scenePreviewOnly,
    looping,
    initialTimestamp: loop.start,
    endTimestamp: loop.end,
    isFirst: index === 0,
    goToPrevious: () => {
      if (videoDemo.isRunning()) videoDemo.stayWithin("start");
      else goToItem("previous");
    },
    onJump: timelineUse.jumped,
    logger,
  });
  const holdList = useHoldList({
    mediaItemId: mediaItem.id,
    isCurrentVideo,
    slideRef: mediaSlideElementRef,
    jumps,
    seeking,
  });
  useOfferGestureDemo("holdList", isCurrentVideo ? holdList.demo : null);
  const { gestureTargetElement } = useGestureControls({ isCurrentVideo, jumps, holdList, logger });
  useStickSkimming({ enabled: isCurrentVideo, jumps, seeking });
  const jumpListDemo = useShortcutSeeking({ mediaItemId: mediaItem.id, isCurrentVideo, jumps, seeking });
  useOfferGestureDemo("jumpList", isCurrentVideo ? jumpListDemo : null);

  // While the timeline's frames are open the video waits, paused, wherever it was scrubbed to: past the end timestamp
  // mustn't move the feed on
  const timelineFramesOpenRef = useRef(false);
  const { onEnded, onTimeUpdate } = usePlaybackEnd({
    isCurrentVideo,
    looping,
    loopedPart: customLoop.range,
    range,
    playingClip: isMarker && !markerClip.playingScene,
    isHeld: () => timelineFramesOpenRef.current,
    seeking,
    videoDemo,
    goToNext: () => goToItem("next"),
    logger,
  });

  // The same function every render, as the scene info panel's memoised: it's by far the most of a slide to render
  const pausePlayer = useCallback(() => getPlayer()?.pause(), []);

  /* ---------------------------- Zoom and rotation --------------------------- */

  // Turned on its own by the rotate button (see docs/video-player.md § "Rotation")
  const [videoRotationAngle, setVideoRotationAngle] = useState<Rotation>(0);
  const videoRotation = useMemo(
    () => ({ rotation: videoRotationAngle, set: setVideoRotationAngle }),
    [videoRotationAngle],
  );
  const videoSideways = isSideways(videoRotationAngle);
  const videoZoom = useVideoZoom({ scene, rotation: videoRotationAngle });
  const animateVideoZoom = useAnimateVideoZoom();
  useProvideMediaItemState({ videoZoom, videoRotation, customLoop });

  /* -------------------------------- Component ------------------------------- */

  return (
    <div
      className={cx(
        "MediaSlide",
        {
          "current-video": isCurrentVideo,
          "hide-controls": !uiShown,
          "ui-idle": uiIdle,
          "timeline-in-use": timelineUse.inUse,
          "left-handed": settings.leftHandedUi,
          "zoom-animating": animateVideoZoom,
          "video-sideways": videoSideways,
        },
        props.className,
      )}
      data-testid="MediaSlide--container"
      data-index={index}
      data-scene-id={scene.id}
      data-current-video={isCurrentVideo}
      data-zoom-level={videoZoom.level}
      ref={mediaSlideElementRef}
      style={
        {
          ...props.style,
          "--video-zoom": videoZoom.scale,
          "--video-rotation": `${videoRotationAngle}deg`,
          // Turned sideways, the video's box is the player's height by its width, so it fits the player once turned
          ...(videoSideways && videoZoom.frame
            ? {
                "--video-frame-width": `${videoZoom.frame.width}px`,
                "--video-frame-height": `${videoZoom.frame.height}px`,
              }
            : {}),
        } as React.CSSProperties
      }
    >
      <CrtEffect enabled={settings.crtEffect} strength={settings.crtEffectStrength} infoText={`STV-${index + 1}`}>
        {settings.showOnscreenInfo && (
          <DebugStats mediaItem={mediaItem} index={index} loadingDeferred={!!loadingDeferred} />
        )}
        {loadingDeferred && scene.paths.screenshot && (
          <img className="loadingDeferredPreview" src={scene.paths.screenshot} />
        )}
        {!loadingDeferred && (
          <ScenePlayer
            id={`scene-player-${mediaItem.id}`}
            // Force remount when scene streams change to ensure videojs reloads the source
            key={JSON.stringify([scene.id, sceneStreamsKey, attempt])}
            onTimeUpdate={onTimeUpdate}
            mediaItem={mediaItem}
            scene={scene}
            // We avoid showing the poster if we are auto-playing to prevent a flash of the poster before playback starts
            showPoster={!settings.autoPlay}
            hideScrubberOverride={true}
            muted={!settings.volume}
            volume={settings.volume}
            playbackRate={settings.playbackRate}
            autoplay={autoplay}
            // The whole video: one looping only part of it is sent back to that part when it ends (`usePlaybackEnd()`)
            loop={looping && !customLoop.range}
            preload={index >= props.currentIndex && index <= props.currentIndex + 1 ? "metadata" : "none"}
            initialTimestamp={startedOver ? 0 : range.start}
            sendSetTimestamp={() => {}}
            onNext={() => {}}
            onPrevious={() => {}}
            refVideo={setVideoElement}
            onEnded={onEnded}
            onVideojsPlayerCreated={(player) => {
              keepDragsFromSidebar(player);
              providePlayer(player);
              resumeAfterRetry(player);
            }}
            trackActivity={!scenePreviewOnly && !isMarker}
            scrubberThumbnail={!scenePreviewOnly && !isMarker}
            // While a marker's progress bar is its clip's, its scene's markers would be in the wrong places (see
            // docs/video-player.md § "Marker clips")
            markers={!scenePreviewOnly && (!isMarker || markerClip.playingScene)}
            optionsToMerge={{
              plugins: {
                styledBigPlayButton: {},
                ...(markerClip.clip
                  ? {
                      offset: {
                        start: playedClip?.start ?? 0,
                        end: playedClip?.end ?? 0,
                        // This moves the play head to the start of the marker clip but does not resume play even if loop is
                        // true so we handle that ourselves (`usePlaybackEnd()`)
                        restart_beginning: true,
                      },
                    }
                  : {}),
                abLoopPlugin: {
                  createButtons: false,
                },
              },
            }}
          />
        )}
        <LoadingFeedback
          scene={scene}
          isCurrentVideo={isCurrentVideo}
          isPreview={isMarker ? markerPreviewOnly : scenePreviewOnly}
          onSkip={props.isLast ? undefined : () => goToItem("next")}
          onTryAgain={tryAgain}
          onStartOver={startOver}
        />
        <SlideControlBar
          mediaItem={mediaItem}
          scene={scene}
          playingScene={markerClip.playingScene}
          onPlayScene={
            markerClip.clip &&
            ((playingScene) => {
              // A loop chosen in the scene may well be outside the marker
              if (!playingScene) customLoop.clear();
              markerClip.playScene(playingScene);
            })
          }
          uiShown={uiShown}
        />
        {player?.el() && createPortal(gestureTargetElement, player.el())}
        {/* Frames from the video, pulled up out of the progress bar. Not for previews, which have no sprite */}
        {!scenePreviewOnly && !(isMarker && markerPreviewOnly) && (
          <TimelineFrames
            player={player}
            slideElement={mediaSlideElementRef.current}
            scene={scene}
            isCurrentVideo={isCurrentVideo}
            clip={playedClip}
            playedRange={
              customLoop.range ??
              (range.isPart && range.end !== undefined ? { start: range.start ?? 0, end: range.end } : undefined)
            }
            onOpenChange={(open) => {
              timelineFramesOpenRef.current = open;
            }}
            onPick={timelineUse.jumped}
          />
        )}
        <ProgressBarPins customLoop={customLoop} looping={looping} start={loop.start} end={loop.end} />
        <SceneInfo scene={scene} open={sceneInfoOpen} onExternalLinkClick={pausePlayer} />
        <ActionButtonStack
          mediaItem={mediaItem}
          sceneInfoOpen={sceneInfoOpen}
          setSceneInfoOpen={setSceneInfoOpen}
          onMediaItemDeleted={handleMediaItemDeleted}
        />
        {isCurrentVideo && (
          <>
            <JumpList mediaItemId={mediaItem.id} jumps={jumps} />
            <HoldList mediaItemId={mediaItem.id} jumps={jumps} />
          </>
        )}
        <SlideShortcuts
          mediaItem={mediaItem}
          scene={scene}
          isCurrentVideo={isCurrentVideo}
          onMediaItemDeleted={handleMediaItemDeleted}
        />
      </CrtEffect>
    </div>
  );
};

/**
 * Stash's "maximum loop duration" setting has videos shorter than it loop, whatever our own loop setting is. Returns
 * whether a video of the given length does.
 */
function useStashAutoLoop(duration: number | undefined) {
  const { configuration } = useConfigurationContext();
  const maximumLoopDuration = configuration?.interface.maximumLoopDuration ?? 0;
  return maximumLoopDuration > 0 && !!duration && duration < maximumLoopDuration;
}

/** Going to the next or previous slide from this one, without animating it if this one's hardly been played */
function useGoToItem({ isCurrentVideo, changeItemHandler }: SlideProps) {
  const getPlayer = useGetPlayer();
  // To avoid accidentally calling next several times we track if there's already a pending change
  const pendingChangeRef = useRef<"next" | "previous">();
  useEffect(() => {
    if (isCurrentVideo) pendingChangeRef.current = undefined;
  }, [isCurrentVideo]);

  return useCallback(
    (direction: "next" | "previous") => {
      if (!isCurrentVideo || pendingChangeRef.current === direction) return;
      pendingChangeRef.current = direction;
      const played = getPlayer()?.played();
      let totalPlayedLength = 0;
      for (let i = 0; i < (played?.length ?? 0); i++) {
        if (played) totalPlayedLength += played.end(i) - played.start(i);
      }
      const skipAnimation = totalPlayedLength < noAnimateDurationThreshold;
      changeItemHandler(
        (currentIndex) => Math.max(currentIndex + (direction === "next" ? 1 : -1), 0),
        skipAnimation ? { behavior: "instant" } : {},
      );
    },
    [changeItemHandler, isCurrentVideo],
  );
}

/**
 * Loading the video again from scratch, for one that wouldn't play, by making its player again. Picking its stream again
 * would do nothing, as Stash's source selector ignores the one that's already picked.
 */
function useTryAgain() {
  const getPlayer = useGetPlayer();
  const [attempt, setAttempt] = useState(0);
  /** Whether it was made again to play from the start, rather than from its start position */
  const [startedOver, setStartedOver] = useState(false);
  const resumeAtRef = useRef<number | null>(null);

  const tryAgain = useCallback(() => {
    resumeAtRef.current = getPlayer()?.currentTime() ?? 0;
    setAttempt((attempt) => attempt + 1);
  }, []);

  /**
   * A new player has nothing left that would put it back where it was. And going back to the start of a video that's
   * slow to seek can have to wait for the seek.
   */
  const startOver = useCallback(() => {
    resumeAtRef.current = 0;
    setStartedOver(true);
    setAttempt((attempt) => attempt + 1);
  }, []);

  /** Has the new player carry on from where the last one was */
  const resumeAfterRetry = useCallback((player: VideoJsPlayer) => {
    const resumeAt = resumeAtRef.current;
    if (resumeAt === null) return;
    resumeAtRef.current = null;
    player.one("loadedmetadata", () => {
      if (resumeAt > 0) player.currentTime(resumeAt);
      player.play();
    });
  }, []);

  return { attempt, startedOver, tryAgain, startOver, resumeAfterRetry };
}

/** Seeking with the progress bar must not reach the window, where it'd drag the settings open */
function keepDragsFromSidebar(player: VideoJsPlayer) {
  const progressControl = player.getChild("ControlBar")?.getChild("ProgressControl")?.el();
  progressControl?.addEventListener("pointermove", (event) => event.stopPropagation());
}

/** For the "On-screen info" debugging option */
function DebugStats({
  mediaItem,
  index,
  loadingDeferred,
}: {
  mediaItem: MediaItem;
  index: number;
  loadingDeferred: boolean;
}) {
  const player = usePlayer();
  useRenderOnTimeUpdate();
  return (
    <>
      <div className="debugStats">
        {index} - {sceneOf(mediaItem).id} {loadingDeferred ? "(Loading deferred)" : ""}{" "}
        {mediaItem.entityType === "marker" ? `(Marker: ${mediaItem.entity.primary_tag.name})` : ""} (duration:{" "}
        {roundTo(player?.duration() || 0, 2)}s, current time: {roundTo(player?.currentTime() || 0, 2)}s)
      </div>
      <div className="loadingDeferredDebugBackground" />
    </>
  );
}

/** Has Stash's components (e.g. its marker form) act on the current slide's player. @see docs/video-player.md § "Current-Player Tracking" */
function useTellStashCurrentPlayer(player: VideoJsPlayer | null) {
  useEffect(() => {
    if (!player) return;
    setCurrentPlayer(player);
    return () => {
      if (getStashPlayer() === player) setCurrentPlayer(null);
    };
  }, [player]);
}
