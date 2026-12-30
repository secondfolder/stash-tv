import cx from "classnames";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./MediaSlide.scss";
import ScenePlayer from "../../ScenePlayer";
import type { VideoJsPlayer } from "video.js";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../../../config/tvConfig";
import CrtEffect from "../../CrtEffect";
import type { MediaItem, MediaItemRef } from "../../../features/feed/useMediaItems";
import { markerEndTime } from "../../../helpers/mediaItem";
import { markersPlayingAt } from "../../../helpers/markers";
import { toggleLooping, useCustomLoop } from "../../../hooks/useCustomLoop";
import { useDefaultMarkerLength } from "../../../hooks/useDefaultMarkerLength";
import { useLiveMediaItem } from "../../../hooks/useLiveMediaItem";
import { useUiVisible } from "../../../hooks/useUiVisible";
import { useRatingShortcuts } from "../../../hooks/rating/useRatingShortcuts";
import { toggleFullscreen } from "../../../helpers/fullscreen";
import { getSceneStreamsKey } from "../../../helpers/getSceneStreamsKey";
import { createPortal } from "react-dom";
import { useGetterRef } from "../../../hooks/useGetterRef";
import videojs from "video.js";
import { styledBigPlayButton } from "./video-js-plugins/styled-big-play-button";
import "./video-js-plugins/styled-big-play-button.css";
import type { ScrollToIndexOptions } from "../../VideoScroller";
import { ActionButtonStack } from "../../action-buttons/ActionButtonStack";
import SceneInfo from "../SceneInfo";
import { getLogger } from "@logtape/logtape";
import type { Options as AbLoopPluginOptions } from "videojs-abloop";
import ClipTimestamp from "../ClipTimestamp";
import { LoopPins } from "../LoopPins";
import { MarkerScene } from "../MarkerScene";
import { setPlayedClip } from "../../ScenePlayer/video.js/played-clip";
import TimelineFrames from "../../TimelineFrames";
import { roundTo } from "../../../helpers";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGamepad } from "@fortawesome/free-solid-svg-icons";
import { useGamepadStatus } from "../../../hooks/useGamepadStatus";
import { useSeeking } from "../../../hooks/useSeeking";
import { useJumps } from "../../../hooks/useJumps";
import { useTimelineUse } from "../../../hooks/useTimelineUse";
import { useProgressBarTouch } from "../../../hooks/useProgressBarTouch";
import { useHoldList } from "../../../hooks/useHoldList";
import { useOfferGestureDemo } from "../../../store/gestureDemos";
import { useStickSkimming } from "../../../hooks/useStickSkimming";
import JumpList from "../../JumpList";
import HoldList from "../../HoldList";
import { useGestureControls } from "../../../hooks/useGestureControls";
import { useShortcutSeeking } from "../../../hooks/useShortcutSeeking";
import { useVideoDemo } from "../../../hooks/useVideoDemo";
import { onShortcut } from "../../../helpers/shortcut-actions/input";
import type { ShortcutActionId } from "../../../helpers/shortcut-actions/actions";
import { objectKeys } from "ts-extras";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useFirstMountState, useLatest } from "react-use";
import { MediaItemStateContextProvider } from "../../../store/mediaItemState";
import { useDeleteMediaItemDialog } from "../../../hooks/useDeleteMediaItemDialog";
import { useGlobalState } from "../../../base/globalState";
import { useCurrentOpenPopover } from "../../PopoverPanel";
import { useMediaItemTags } from "../../../hooks/useMediaItemTags";
import { EditTagsContents } from "../../EditTagsContents";
import { Modal } from "../../containers/Modal";
import { useSceneStreamSelection } from "../../../hooks/useSceneStreamSelection";
import { useAnimateVideoZoom, useCycleVideoZoom, useVideoZoom } from "../../../hooks/useVideoZoom";
import { isSideways, type Rotation } from "../../../helpers/viewport-rotation";
import { toggleMute } from "../../../helpers/volume";
import { useSyncPlayerWithPreferredStream } from "../../../hooks/useSyncPlayerWithPreferredStream";
import { useFollowChromecast } from "../../../hooks/useFollowChromecast";
import { useFollowPictureInPicture } from "../../../hooks/usePictureInPicture";
import { isPictureInPictureSupported, togglePictureInPicture } from "../../../helpers/picture-in-picture";
import { isDirectStream, ORIGINAL_RESOLUTION_LABEL } from "../../ScenePlayer/video.js/source-selector-access";
import { useShallow } from "zustand/react/shallow";

videojs.registerPlugin("styledBigPlayButton", styledBigPlayButton);

// Max length of video for which we disable scroll animation when seeking to next/previous video
const noAnimateDurationThreshold = 30;

export interface MediaSlideContentProps {
  mediaItem: MediaItem;
  changeItemHandler: (
    newIndex: number | ((currentIndex: number) => number),
    scrollOptions?: ScrollToIndexOptions,
  ) => void;
  removeMediaItem: (id: string) => void;
  isCurrentVideo: boolean;
  currentIndex: number;
  index: number;
  style?: React.CSSProperties | undefined;
  className?: string;
  currentlyScrolling?: boolean;
}

const mountCount = new Map<string, number>();

/** A slide for the given item's data. Use the default export (MediaSlide) to show a feed entry with live data. */
export const MediaSlideContent: React.FC<MediaSlideContentProps> = (props) => {
  const { isCurrentVideo } = props;
  const {
    volume,
    playbackRate,
    looping,
    showSubtitles,
    crtEffect,
    crtEffectStrength,
    scenePreviewOnly,
    markerPreviewOnly,
    showDevOptions,
    showDebuggingInfo,
    autoPlay: globalAutoPlay,
    startPosition,
    endPosition,
    playLength,
    minPlayLength,
    maxPlayLength,
    showGuideOverlay,
    leftHandedUi,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      volume: state.volume,
      playbackRate: state.playbackRate,
      looping: state.looping,
      showSubtitles: state.showSubtitles,
      crtEffect: state.crtEffect,
      crtEffectStrength: state.crtEffectStrength,
      scenePreviewOnly: state.scenePreviewOnly,
      markerPreviewOnly: state.markerPreviewOnly,
      showDevOptions: state.showDevOptions,
      showDebuggingInfo: state.showDebuggingInfo,
      autoPlay: state.autoPlay,
      startPosition: state.startPosition,
      endPosition: state.endPosition,
      playLength: state.playLength,
      minPlayLength: state.minPlayLength,
      maxPlayLength: state.maxPlayLength,
      showGuideOverlay: state.showGuideOverlay,
      leftHandedUi: state.leftHandedUi,
      set: state.set,
    })),
  );
  const { shown: uiShown, uiIdle } = useUiVisible(props.mediaItem.id);

  const mediaSlideElementRef = useRef<HTMLDivElement>(null);

  const { configuration: stashConfig } = useConfigurationContext();
  const defaultMarkerLength = useDefaultMarkerLength();
  const { connectedAt: gamepadConnectedAt } = useGamepadStatus();
  const gamepadConnectedAWhileAgo = Date.now() - (gamepadConnectedAt ?? 0) > 6000;

  const logger = getLogger(["stash-tv", "MediaSlide", props.mediaItem.id]);

  useMemo(() => {
    if (!showDebuggingInfo.includes("render-debugging")) return;
    const timesMounted = mountCount.get(props.mediaItem.id) || 0;
    console.log(
      `🔜 MediaSlide (media id ${props.mediaItem.id}) mounting${timesMounted ? ` (count: ${timesMounted})` : ""}`,
    );
    mountCount.set(props.mediaItem.id, timesMounted + 1);
  }, []);
  useEffect(
    () => () => {
      showDebuggingInfo.includes("render-debugging") &&
        console.log(`🔚 MediaSlide (media id ${props.mediaItem.id}) unmounting`);
    },
    [],
  );

  useEffect(() => {
    if (isCurrentVideo) logger.info(`Current video set to ${props.mediaItem.id} {*}`, { mediaItem: props.mediaItem });
  }, [isCurrentVideo, props.mediaItem.id]);

  const scene = props.mediaItem.entityType === "scene" ? props.mediaItem.entity : props.mediaItem.entity.scene;

  // Keys ScenePlayer (below) so it remounts only when the streams really change. A plain hash of sceneStreams isn't
  // enough: Stash's save-activity mutation (sent every 10s of playback and on pause) evicts all cached findScenes
  // results, so the feed query refetches, and Stash versions that sign stream URLs (stashapp/stash#6529) return
  // a new expires/signature for every stream each time. That remounted the player and restarted playback.
  const sceneStreamsKey = useMemo(() => getSceneStreamsKey(scene.sceneStreams), [scene.sceneStreams]);

  // A marker plays only its own stretch of the scene, unless preview-only mode swapped the scene for the marker's preview
  const markerEnd =
    props.mediaItem.entityType === "marker" && !markerPreviewOnly
      ? markerEndTime(props.mediaItem.entity, scene.files[0].duration, defaultMarkerLength)
      : undefined;
  const markerClip =
    props.mediaItem.entityType === "marker" && markerEnd !== undefined
      ? { start: props.mediaItem.entity.seconds, end: markerEnd }
      : undefined;
  // ...or, once asked to, the whole scene (see docs/video-player.md § "Playing on into the whole scene")
  const [playingMarkerScene, setPlayingMarkerScene] = useState(false);
  const playedClip = playingMarkerScene ? undefined : markerClip;
  const getMediaItemDuration = () => (playedClip ? playedClip.end - playedClip.start : scene.files[0]?.duration);

  // Stash itself has a "maximum loop duration" setting: videos shorter than it auto-loop regardless of our own
  // loop toggle. Respect that alongside our own setting whenever it's set to something other than 0 (disabled).
  const maximumLoopDuration = stashConfig?.interface.maximumLoopDuration ?? 0;
  const mediaItemDuration = getMediaItemDuration();
  const stashAutoLoop = maximumLoopDuration > 0 && !!mediaItemDuration && mediaItemDuration < maximumLoopDuration;
  const loopingWhole = looping || stashAutoLoop;

  // Don't return player if it's disposed
  const videojsPlayerRef = useGetterRef<VideoJsPlayer | null>(
    (player) => (player?.isDisposed() ? null : player),
    null,
    [],
  );
  const videoRef = useRef<HTMLElement | null>(null);
  // Set so that a render follows videoRef changing, for the gestures on it to move to its new element
  const [, setTechElement] = useState<Element | undefined>();

  // Part of the video, looped instead of all of it (see docs/video-player.md § "Looping part of a video")
  const customLoop = useCustomLoop({
    playerRef: videojsPlayerRef,
    scene,
    clip: playedClip,
    previewOnly: props.mediaItem.entityType === "marker" ? markerPreviewOnly : scenePreviewOnly,
    playWholeScene: () => changePlayingMarkerScene(true),
  });
  const customLoopRef = useLatest(customLoop);
  const effectiveLooping = loopingWhole || !!customLoop.range;

  // Even if we don't use this state setting it means we can make sure a render occurs right after the player has
  // a duration which is important for certain elements that use the duration when rendering like the end timestamp
  // indicator
  const [metadataLoaded, setMetadataLoaded] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);

  const [loadingDeferred, setLoadingDeferred] = useState(props.currentlyScrolling);
  useEffect(() => {
    if (loadingDeferred) {
      setLoadingDeferred(props.currentlyScrolling);
    }
  }, [loadingDeferred, props.currentlyScrolling]);

  // Currently hardcoded but could be made configurable later
  // It plays as soon as the guide starts closing: only once it's gone, the paused video's play button would flash up first
  const guideClosing = useGlobalState((state) => state.guideClosing);
  const autoplay = globalAutoPlay && isCurrentVideo && (!showGuideOverlay || guideClosing);

  function handleVideojsPlayerCreated(player: VideoJsPlayer) {
    videojsPlayerRef.current = player;

    const getPlayerVolume = () => (videojsPlayerRef.current?.muted() ? 0 : videojsPlayerRef.current?.volume() || 0);
    player.on("volumechange", () => {
      logger.info(`Video.js player volumechange event - player volume is ${getPlayerVolume() * 100}%`);
      setTvConfig("volume", getPlayerVolume());
    });
    // Should ideally not be used since we set the video volume to `volume` on player creation but if for some reason
    // the player doesn't get set correctly it's better to update our volume setting so the UI shows the actual player
    // volume not what we want it to be but isn't.
    if (volume !== getPlayerVolume()) {
      logger.info(`Video.js player loaded - player volume is ${getPlayerVolume() * 100}%`);
      setTvConfig("volume", getPlayerVolume());
    }

    player.on("ratechange", () => {
      // The speed of a gesture's or arrow key's seek is only temporary, not the user's chosen playback rate
      if (seeking.isSeeking()) return;
      logger.info(`Video.js player ratechange event - player playback rate is ${player.playbackRate()}`);
      setTvConfig("playbackRate", player.playbackRate());
    });
    // We resort to `any` here because the types for videojs are incomplete
    (player.getChild("ControlBar") as any)?.progressControl
      ?.el()
      .addEventListener("pointermove", (event: MouseEvent) => {
        // Stop event propagation so pointermove event doesn't make it to window and trigger a sidebar drag when we're
        // trying to seek
        event.stopPropagation();
      });

    player.on("loadstart", () => setTechElement(player.tech(true)?.el()));

    updatePlayableClass();
    player.one("loadedmetadata", () => {
      setMetadataLoaded(true);
    });
    setPlayerReady(true);
  }

  // To avoid accidentally calling next several times we track if there's already a pending change
  const currentMediaItemPendingChangeRef = useRef<"next" | "previous">();
  useEffect(() => {
    currentMediaItemPendingChangeRef.current = undefined;
  }, [isCurrentVideo]);

  const goToItem = useCallback(
    (direction: "next" | "previous") => {
      if (!isCurrentVideo || currentMediaItemPendingChangeRef.current === direction) return;
      currentMediaItemPendingChangeRef.current = direction;
      const played = videojsPlayerRef.current?.played();
      let totalPlayedLength = 0;
      if (played) {
        for (let i = 0; i < (played.length || 0); i++) {
          totalPlayedLength += played.end(i) - played.start(i);
        }
      }

      logger.debug(`Going to ${direction} item from index ${props.index} {*}`, {
        totalPlayedLength,
        noAnimateDurationThreshold,
        isCurrentVideo,
      });

      const shouldSkipAnimation = totalPlayedLength < noAnimateDurationThreshold;
      props.changeItemHandler((currentIndex) => Math.max(currentIndex + (direction === "next" ? 1 : -1), 0), {
        ...(shouldSkipAnimation ? { behavior: "instant" } : {}),
      });
    },
    [noAnimateDurationThreshold, props.changeItemHandler, props.index, isCurrentVideo],
  );

  useFollowPictureInPicture({ playerRef: videojsPlayerRef, isCurrentVideo, playerReady, goToItem });

  // Turned on its own by the rotate button (see docs/video-player.md § "Rotation")
  const [videoRotationAngle, setVideoRotationAngle] = useState<Rotation>(0);
  const videoRotation = useMemo(
    () => ({ rotation: videoRotationAngle, set: setVideoRotationAngle }),
    [videoRotationAngle],
  );
  const videoSideways = isSideways(videoRotationAngle);
  const videoZoom = useVideoZoom({
    slideRef: mediaSlideElementRef,
    scene,
    player: playerReady ? videojsPlayerRef.current : null,
    rotation: videoRotationAngle,
  });
  const cycleVideoZoom = useCycleVideoZoom(videoZoom);
  const animateVideoZoom = useAnimateVideoZoom();

  useEffect(() => {
    if (!isCurrentVideo || !videojsPlayerRef.current) return;
    window.videojs = videojs as unknown as typeof window.videojs;
    window.tvCurrentPlayer = showDevOptions ? videojsPlayerRef.current : undefined;
    window.tvAllPlayers = showDevOptions ? videojs.getAllPlayers() : undefined;
    window.tvCurrentMediaItem = showDevOptions ? props.mediaItem : undefined;
  }, [isCurrentVideo, showDevOptions, playerReady, props.mediaItem]);

  const changePlayingMarkerScene = (playingScene: boolean) => {
    const player = videojsPlayerRef.current;
    if (!player || !markerClip) return;
    setPlayingMarkerScene(playingScene);
    // A loop chosen in the scene may well be outside the marker
    if (!playingScene) customLoop.clear();
    setPlayedClip(player, playingScene ? null : markerClip);
    player.play();
  };

  // If duration changes (such as when scenePreviewOnly is toggled) we manually update the player since the
  // progress bar doesn't seem to update otherwise
  const firstDurationChangeRef = useRef(true);
  useEffect(() => {
    if (!videojsPlayerRef.current) return;
    if (firstDurationChangeRef.current) {
      firstDurationChangeRef.current = false;
      return;
    }
    videojsPlayerRef.current?.duration(getMediaItemDuration()); // Force update of duration
  }, [getMediaItemDuration()]);

  useEffect(() => {
    if (!effectiveLooping || props.mediaItem.entityType !== "marker" || playingMarkerScene || !videojsPlayerRef.current)
      return;
    // videojs-offset doesn't seem to respect loop so we have to manually restart video after it's ended
    // when loop is true
    const handleEnded = () => {
      videojsPlayerRef.current?.one("loadstart", () => {
        videojsPlayerRef.current?.play();
      });
      seeking.seek(null);
    };
    videojsPlayerRef.current?.on("ended", handleEnded);
    return () => {
      videojsPlayerRef.current?.off("ended", handleEnded);
    };
  }, [effectiveLooping, playingMarkerScene]);

  const initialTimestamp = useMemo(() => {
    if (props.mediaItem.entityType === "marker" || startPosition === "beginning") {
      return 0;
    } else if (startPosition === "random") {
      return getRandomPointInScene(scene);
    }
    return props.mediaItem.entity.resume_time ?? undefined;
  }, [props.mediaItem.entityType === "marker" || startPosition, getMediaItemDuration()]);

  /* ------------------------------- Chromecast ------------------------------- */

  useFollowChromecast({
    playerRef: videojsPlayerRef,
    isCurrentVideo,
    playerReady,
    autoplay,
    defaultStart: (playedClip?.start ?? 0) + (initialTimestamp ?? 0),
  });

  /* ------------------------------- Play/pause ------------------------------- */

  const isFirstMount = useFirstMountState();
  // Closing the guide plays the video, unless it was paused already when that was opened
  const pausedBeforeGuideRef = useRef(false);
  useEffect(() => {
    // Play/pause the video based only on viewport
    if (!videojsPlayerRef.current) return;
    if (isCurrentVideo) {
      if (!autoplay) return;
      const stayPaused = pausedBeforeGuideRef.current;
      pausedBeforeGuideRef.current = false;
      if (stayPaused) return;
      videojsPlayerRef.current?.play();
    } else if (!isFirstMount) {
      const player = videojsPlayerRef.current;
      player.pause();
      if (!player.isInPictureInPicture()) {
        player.cancelLoading?.();
        return;
      }
      // Unloading clears the video's source which would close picture-in-picture before it's moved to the new current
      // video, so wait till it has been
      const cancelLoading = () => player.cancelLoading?.();
      player.one("leavepictureinpicture", cancelLoading);
      return () => {
        if (!player.isDisposed()) player.off("leavepictureinpicture", cancelLoading);
      };
    }
  }, [isCurrentVideo, autoplay]);

  const endTimestamp = useMemo(() => {
    if (props.mediaItem.entityType === "marker" || (props.mediaItem.entityType === "scene" && scenePreviewOnly))
      return undefined;
    const duration = props.mediaItem.entity.files[0]?.duration;
    const lengthRemaining = duration - (initialTimestamp ?? 0);
    if (endPosition === "fixed-length") {
      return Math.min((initialTimestamp || 0) + (playLength ?? Infinity), duration);
    } else if (endPosition === "random-length") {
      const effectiveMinPlayLength = Math.min(minPlayLength ?? 1, lengthRemaining);
      const effectiveMaxPlayLength = Math.max(
        effectiveMinPlayLength,
        Math.min(maxPlayLength ?? Infinity, lengthRemaining),
      );

      return (
        (initialTimestamp || 0) +
        Math.floor(Math.random() * (effectiveMaxPlayLength - effectiveMinPlayLength + 1)) +
        effectiveMinPlayLength
      );
    } else if (endPosition === "video-end") {
      return loopingWhole ? duration : undefined;
    } else {
      endPosition satisfies never;
      return undefined;
    }
  }, [
    endPosition,
    initialTimestamp,
    minPlayLength,
    maxPlayLength,
    playLength,
    getMediaItemDuration(),
    scenePreviewOnly,
    loopingWhole,
  ]);

  // What a looping video loops between, or where one that isn't looping ends
  const loopStart = customLoop.range ? customLoop.range.start : initialTimestamp;
  const loopEnd = customLoop.range ? customLoop.range.end : endTimestamp;

  useEffect(() => {
    logger.info(`Initial timestamp: ${initialTimestamp}, End timestamp: ${endTimestamp}`, {
      initialTimestamp,
      endTimestamp,
    });
  }, [initialTimestamp, endTimestamp]);

  useEffect(() => {
    if (!showGuideOverlay) return;
    const player = videojsPlayerRef.current;
    // (Not one that's yet to play, when the guide's shown as the app opens)
    pausedBeforeGuideRef.current = metadataLoaded && !!player?.paused();
    player?.pause();
  }, [showGuideOverlay]);

  // The feed overview's grid covers the video, so it's paused while it's open and resumed when it closes, unless
  // something else was picked from it (the slide is then no longer current by the time it would resume)
  // @see docs/thumbnail-panels.md § "Columns and grid"
  const feedGridOpen = useGlobalState(
    (state) => state.thumbnailPanel?.kind === "feed" && state.thumbnailPanel.columns === "grid",
  );
  const isCurrentVideoRef = useRef(isCurrentVideo);
  isCurrentVideoRef.current = isCurrentVideo;
  const resumeAfterGridRef = useRef(false);
  useEffect(() => {
    const player = videojsPlayerRef.current;
    if (!player) return;
    if (feedGridOpen) {
      if (!isCurrentVideo) return;
      resumeAfterGridRef.current = !player.paused();
      player.pause();
      return;
    }
    if (!resumeAfterGridRef.current) return;
    resumeAfterGridRef.current = false;
    // A pick moves the feed a moment after the grid closes
    const timeout = setTimeout(() => {
      if (isCurrentVideoRef.current) videojsPlayerRef.current?.play();
    }, 200);
    return () => clearTimeout(timeout);
  }, [feedGridOpen]);

  const timelineUse = useTimelineUse({ mediaItemId: props.mediaItem.id, isCurrentVideo });
  useProgressBarTouch({
    player: playerReady ? videojsPlayerRef.current : null,
    isCurrentVideo,
    onTouchingChange: timelineUse.setSeeking,
  });
  const seeking = useSeeking({
    isCurrentVideo,
    videoRef,
    playerRef: videojsPlayerRef,
    looping: effectiveLooping,
    initialTimestamp: loopStart,
    endTimestamp: loopEnd,
    onSeekingChange: timelineUse.setSeeking,
    logger,
  });
  const videoDemo = useVideoDemo({ playerRef: videojsPlayerRef, start: loopStart, end: loopEnd });
  useOfferGestureDemo("video", isCurrentVideo ? videoDemo : null);
  const jumps = useJumps({
    playerRef: videojsPlayerRef,
    mediaItem: props.mediaItem,
    scene,
    scenePreviewOnly,
    looping: effectiveLooping,
    initialTimestamp: loopStart,
    endTimestamp: loopEnd,
    isFirst: props.index === 0,
    goToPrevious: () => {
      if (videoDemo.isRunning()) videoDemo.stayWithin("start");
      else goToItem("previous");
    },
    onJump: (time) => {
      setCurrentlyPlayingMarkers(findCurrentlyPlayingMarkers(time));
      timelineUse.jumped();
    },
    logger,
  });
  const holdList = useHoldList({
    mediaItemId: props.mediaItem.id,
    isCurrentVideo,
    slideRef: mediaSlideElementRef,
    jumps,
    seeking,
  });
  useOfferGestureDemo("holdList", isCurrentVideo ? holdList.demo : null);
  const { gestureTargetElement } = useGestureControls({
    isCurrentVideo,
    videoRef,
    playerRef: videojsPlayerRef,
    jumps,
    holdList,
    logger,
  });
  useStickSkimming({ enabled: isCurrentVideo, jumps, seeking });
  const jumpListDemo = useShortcutSeeking({
    mediaItemId: props.mediaItem.id,
    isCurrentVideo,
    playerRef: videojsPlayerRef,
    playerReady,
    jumps,
    seeking,
  });
  useOfferGestureDemo("jumpList", isCurrentVideo ? jumpListDemo : null);

  // These classes allow us to better control when the big play button shows to avoid showing it if we're likely to
  // immediately hide it again such as when auto-playing
  const updatePlayableClass = useCallback(() => {
    const className = "playable";
    let timeoutId: NodeJS.Timeout;
    if (globalAutoPlay) {
      // We slightly delay this to give the player a moment to start playing so we don't flash the play button
      // unnecessarily
      timeoutId = setTimeout(() => {
        if (isCurrentVideo) {
          videojsPlayerRef.current?.addClass(className);
        } else {
          videojsPlayerRef.current?.removeClass(className);
        }
      }, 100);
    } else {
      videojsPlayerRef.current?.addClass(className);
    }
    // Cleanup function for useEffect usage
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isCurrentVideo, globalAutoPlay]);
  useEffect(updatePlayableClass, [updatePlayableClass]);

  /* ------------------------------ On end event ------------------------------ */

  /** Handle the event fired at the end of video playback. */
  const handleOnEnded = () => {
    // The guide's showing a gesture that got to the end: the feed stays where it is
    if (videoDemo.isRunning()) {
      seeking.end();
      videoDemo.stayWithin("end");
      return;
    }
    if (customLoopRef.current.range) {
      // The end of the video (or a marker's clip) got to before the AB loop plugin looped, or played on to from past the
      // loop. Once this event's been handled, as the offset plugin goes to the clip's start after sending it.
      queueMicrotask(() => {
        const range = customLoopRef.current.range;
        if (!range) return;
        videojsPlayerRef.current?.currentTime(range.start);
        videojsPlayerRef.current?.play();
      });
      return;
    }
    // If not looping on end, scroll to the next item.
    if (effectiveLooping) return;
    videojsPlayerRef.current?.pause();
    if (isCurrentVideo) {
      videojsPlayerRef.current?.currentTime(initialTimestamp || 0);
      goToItem("next");
    }
  };

  /* ------------------------------- Scene info ------------------------------- */

  const sceneInfoPanelRef = useRef(null);
  const pausePlayer = useCallback(() => videojsPlayerRef.current?.pause(), []);

  /* ---------------------------- Keyboard shortcuts --------------------------- */

  // Deleting the current item shifts every later item down by one index, so re-pinning to the same index
  // (rather than leaving currentIndex untouched, or advancing it) is what lands on the next item. If the
  // deleted item was the last one loaded, this also naturally clamps back to the new last item since there's
  // nothing further to advance to yet.
  const handleMediaItemDeleted = useCallback(() => {
    props.removeMediaItem(props.mediaItem.id);
    props.changeItemHandler(props.index, { behavior: "instant" });
  }, [props.removeMediaItem, props.mediaItem.id, props.changeItemHandler, props.index]);
  const { open: openDeleteConfirmation, dialog: deleteConfirmationDialog } = useDeleteMediaItemDialog(
    props.mediaItem,
    handleMediaItemDeleted,
  );
  const { set: setGlobalState, sceneInfoOpen } = useGlobalState(
    useShallow((state) => ({
      set: state.set,
      sceneInfoOpen: state.sceneInfoOpen,
    })),
  );
  const setSceneInfoOpen = useCallback(
    (open: boolean) => {
      // Opening the panel closes any side panel (each slide's open folder closes itself, see ActionButtonStack)
      if (open) useCurrentOpenPopover.setState(null);
      setGlobalState("sceneInfoOpen", open);
    },
    [setGlobalState],
  );
  const {
    tags: mediaItemTags,
    primaryTag: mediaItemPrimaryTag,
    setTags: setMediaItemTags,
  } = useMediaItemTags(props.mediaItem);
  const [showTagEditor, setShowTagEditor] = useState(false);

  const { selectedStream } = useSceneStreamSelection({
    playerRef: videojsPlayerRef,
  });
  useSyncPlayerWithPreferredStream({
    playerRef: videojsPlayerRef,
    // Only apply stream preference to current and upcoming loaded slides or hasn't loaded yet so we keep buffered data
    // on previous slides.
    enabled: () => props.index >= props.currentIndex || videojsPlayerRef.current?.readyState() === 0,
  });

  useEffect(() => {
    if (!isCurrentVideo) return;
    const handlers = {
      delete: () => openDeleteConfirmation(),
      "toggle-scene-info": () => setSceneInfoOpen(!sceneInfoOpen),
      "edit-tags": () => setShowTagEditor(true),
      "toggle-mute": toggleMute,
      "toggle-viewport-rotation": () => setTvConfig("viewportRotation", (prev) => (prev ? 0 : 270)),
      "cycle-zoom": cycleVideoZoom,
      "toggle-looping": () => toggleLooping(customLoopRef.current),
      "toggle-subtitles": () => setTvConfig("showSubtitles", (prev) => !prev),
      "toggle-fullscreen": () => void toggleFullscreen(),
      "toggle-pip": () => {
        if (!isPictureInPictureSupported()) return;
        // Failures are logged; unlike the action button there's nowhere to show a note
        void togglePictureInPicture(videojsPlayerRef.current);
      },
    } satisfies Partial<Record<ShortcutActionId, () => void>>;
    return onShortcut("press", (trigger) => {
      const action = trigger.match(objectKeys(handlers));
      if (action) handlers[action]();
    });
  }, [isCurrentVideo, openDeleteConfirmation, sceneInfoOpen, setSceneInfoOpen, setTvConfig, cycleVideoZoom]);

  // Every rendered slide calls this but only the current one binds the keys. Markers rate their parent scene.
  useRatingShortcuts(scene, { enabled: isCurrentVideo });

  /* -------------------------------- Subtitles ------------------------------- */
  // Update the subtitles track via the ref object
  useEffect(() => {
    if (videoRef.current instanceof HTMLVideoElement && videoRef.current.textTracks.length)
      videoRef.current.textTracks[0].mode = showSubtitles ? "showing" : "disabled";
  }, [showSubtitles]);

  function getRandomPointInScene(scene: GQL.SceneDataFragment) {
    if (scene.scene_markers.length) {
      // Pick a random marker
      const randomMarker = scene.scene_markers[Math.floor(Math.random() * scene.scene_markers.length)];
      return randomMarker.seconds;
    }
    const duration = scene.files?.[0]?.duration || 0;
    // Avoid start and end 5% of scene
    const min = duration * 0.05;
    const max = duration * 0.95;
    const randomPoint = Math.random() * (max - min) + min;
    return Math.floor(randomPoint);
  }

  useEffect(() => {
    if (!playerReady) return;
    let options: AbLoopPluginOptions = {
      ...(videojsPlayerRef.current?.abLoopPlugin?.getOptions() ?? {}),
      // Only playing on to the end of the loop goes back to its start. A video scrubbed outside the loop plays on from
      // there (see docs/video-player.md § "Looping")
      loopIfBeforeStart: false,
      loopIfAfterEnd: false,
      pauseAfterLooping: false,
      pauseBeforeLooping: false,
      enabled: effectiveLooping,
      start: loopStart ?? false,
      end: loopEnd ?? false,
    };
    logger.debug(`Setting AB loop plugin options{*}`, { options });
    videojsPlayerRef.current?.abLoopPlugin.setOptions(options);
  }, [effectiveLooping, playerReady, loopStart, loopEnd]);

  // Track what marker (if any) is currently playing
  const findCurrentlyPlayingMarkers = (currentTime: number) => {
    if (props.mediaItem.entityType === "marker") {
      return [props.mediaItem.entity];
    } else if (props.mediaItem.entityType === "scene") {
      return markersPlayingAt(props.mediaItem.entity, currentTime, defaultMarkerLength);
    } else {
      props.mediaItem satisfies never;
      throw new Error(`Unknown media item type: ${props.mediaItem}`);
    }
  };
  const [currentlyPlayingMarkers, setCurrentlyPlayingMarkers] = useState<
    GQL.SceneDataFragment["scene_markers"][number][]
  >(findCurrentlyPlayingMarkers(0));
  const currentlyPlayingMarkersDisplayName = useMemo(() => {
    if (!currentlyPlayingMarkers) return null;

    const markerNames: { name: string; type: "tag" | "title" }[] = [];
    for (const marker of currentlyPlayingMarkers) {
      const tags = [marker.primary_tag, ...marker.tags];
      if (marker.title) {
        markerNames.push({ name: marker.title, type: "title" });
        continue;
      }
      markerNames.push(...tags.map((tag) => ({ name: tag.name, type: "tag" }) as const));
    }
    return markerNames.map(({ name, type }, index) => {
      let joiner;
      if (index === markerNames.length - 2) {
        joiner = " & ";
      } else if (index < markerNames.length - 2) {
        joiner = ", ";
      }
      return (
        <React.Fragment key={name + index}>
          <span className={type}>{name}</span>
          {joiner && <span className="joiner">{joiner}</span>}
        </React.Fragment>
      );
    });
  }, [currentlyPlayingMarkers]);
  const updateCurrentlyPlayingMarkers = useCallback(
    (currentTime: number) => {
      const markers = findCurrentlyPlayingMarkers(currentTime);
      if (
        markers.length === currentlyPlayingMarkers.length &&
        markers.every((marker) => currentlyPlayingMarkers.includes(marker))
      )
        return;
      logger.debug(`Marker playback update{*}`, { currentTime, markers });
      setCurrentlyPlayingMarkers(markers);
    },
    [currentlyPlayingMarkers, props.mediaItem],
  );
  // Also update when the scene's markers change (e.g. one was just added), not only as the video plays, so it's right
  // while paused too
  useEffect(() => {
    const currentTime = videojsPlayerRef.current?.currentTime();
    if (currentTime !== undefined) updateCurrentlyPlayingMarkers(currentTime);
  }, [props.mediaItem]);
  // While the timeline's frames are open the video waits, paused, wherever it was scrubbed to: past the end timestamp
  // mustn't move the feed on
  const [timelineFramesOpen, setTimelineFramesOpen] = useState(false);
  const timelineFramesOpenRef = useRef(false);
  timelineFramesOpenRef.current = timelineFramesOpen;
  const handleOnTimeUpdate = useCallback(() => {
    const currentTime = videojsPlayerRef.current?.currentTime();
    if (currentTime === undefined) return;
    // A loop of part of the video takes the place of where it would end
    if (
      !customLoop.range &&
      endTimestamp !== undefined &&
      currentTime >= endTimestamp &&
      currentTime <= endTimestamp + 3 &&
      !videojsPlayerRef.current?.scrubbing() &&
      !timelineFramesOpenRef.current
    ) {
      logger.debug(`End timestamp reached at ${currentTime}s (end: ${endTimestamp}s)`);
      videojsPlayerRef.current?.trigger("ended");
    }
    updateCurrentlyPlayingMarkers(currentTime);
  }, [endTimestamp, !customLoop.range, updateCurrentlyPlayingMarkers]);

  /* -------------------------------- Component ------------------------------- */

  const videoJsControlBarElm = videojsPlayerRef.current?.getChild("ControlBar")?.el();
  const videoJsProgressControlElm = videojsPlayerRef.current?.getChild("ControlBar")?.getChild("ProgressControl")?.el();

  return (
    <MediaItemStateContextProvider
      initialValues={{
        mediaSlideElementRef,
        preIncrementOCounterValue: scene.o_counter ?? undefined,
      }}
      values={{ videoZoom, videoRotation, customLoop }}
    >
      <div
        className={cx(
          "MediaSlide",
          {
            "current-video": isCurrentVideo,
            "hide-controls": !uiShown,
            "ui-idle": uiIdle,
            "timeline-in-use": timelineUse.inUse,
            "left-handed": leftHandedUi,
            "zoom-animating": animateVideoZoom,
            "video-sideways": videoSideways,
          },
          props.className,
        )}
        data-testid="MediaSlide--container"
        data-index={props.index}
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
        <CrtEffect enabled={crtEffect} strength={crtEffectStrength} infoText={`STV-${props.index + 1}`}>
          {showDebuggingInfo.includes("onscreen-info") && (
            <>
              <div className="debugStats">
                {props.index} - {scene.id} {loadingDeferred ? "(Loading deferred)" : ""}{" "}
                {props.mediaItem.entityType === "marker" ? `(Marker: ${props.mediaItem.entity.primary_tag.name})` : ""}{" "}
                (duration: {roundTo(videojsPlayerRef.current?.duration() || 0, 2)}s, current time:{" "}
                {roundTo(videojsPlayerRef.current?.currentTime() || 0, 2)}s)
              </div>
              <div className="loadingDeferredDebugBackground" />
            </>
          )}
          {loadingDeferred && scene.paths.screenshot && (
            <img className="loadingDeferredPreview" src={scene.paths.screenshot} />
          )}
          {!loadingDeferred && (
            <ScenePlayer
              id={`scene-player-${props.mediaItem.id}`}
              // Force remount when scene streams change to ensure videojs reloads the source
              key={JSON.stringify([scene.id, sceneStreamsKey])}
              onTimeUpdate={handleOnTimeUpdate}
              mediaItem={props.mediaItem}
              scene={scene}
              // We avoid showing the poster if we are auto-playing to prevent a flash of the poster before playback starts
              showPoster={!globalAutoPlay}
              hideScrubberOverride={true}
              muted={!volume}
              volume={volume}
              playbackRate={playbackRate}
              autoplay={autoplay}
              // The whole video: one looping only part of it is sent back to that part when it ends (handleOnEnded)
              loop={effectiveLooping && !customLoop.range}
              preload={props.index >= props.currentIndex && props.index <= props.currentIndex + 1 ? "metadata" : "none"}
              initialTimestamp={initialTimestamp}
              sendSetTimestamp={() => {}}
              onNext={() => {}}
              onPrevious={() => {}}
              refVideo={videoRef}
              onEnded={handleOnEnded}
              onVideojsPlayerCreated={handleVideojsPlayerCreated}
              trackActivity={!scenePreviewOnly && props.mediaItem.entityType !== "marker"}
              scrubberThumbnail={!scenePreviewOnly && props.mediaItem.entityType !== "marker"}
              // While a marker's progress bar is its clip's, its scene's markers would be in the wrong places (see
              // docs/video-player.md § "Marker clips")
              markers={!scenePreviewOnly && (props.mediaItem.entityType !== "marker" || playingMarkerScene)}
              optionsToMerge={{
                plugins: {
                  styledBigPlayButton: {},
                  ...(markerClip
                    ? {
                        offset: {
                          start: playedClip?.start ?? 0,
                          end: playedClip?.end ?? 0,
                          // This moves the play head to the start of the marker clip but does not resume play even if loop is
                          // true so we handle that ourselves in an onEnded handler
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
          {videoJsControlBarElm &&
            createPortal(
              <>
                <div className={cx("center-controls", { "with-scene": props.mediaItem.entityType === "marker" })}>
                  {currentlyPlayingMarkers.length > 0 && (
                    <div className="vjs-control currently-playing-marker">{currentlyPlayingMarkersDisplayName}</div>
                  )}
                  {props.mediaItem.entityType === "marker" && (
                    <MarkerScene
                      scene={scene}
                      playingScene={playingMarkerScene}
                      onChange={markerClip && changePlayingMarkerScene}
                      uiShown={uiShown}
                    />
                  )}
                </div>
                <div className="vjs-custom-control-spacer vjs-spacer">&nbsp;</div>
                <div className="right-controls">
                  {selectedStream && !isDirectStream(selectedStream) && (
                    <div className="vjs-control current-stream-indicator">
                      {selectedStream.resolutionName !== ORIGINAL_RESOLUTION_LABEL &&
                        `${selectedStream.resolutionName} `}
                      {selectedStream.format}
                    </div>
                  )}
                  {gamepadConnectedAt && !gamepadConnectedAWhileAgo && (
                    <FontAwesomeIcon icon={faGamepad} className="vjs-control gamepad-connected-indicator" />
                  )}
                </div>
              </>,
              videoJsControlBarElm,
            )}
          {videojsPlayerRef.current?.el() && createPortal(gestureTargetElement, videojsPlayerRef.current?.el())}
          {/* Frames from the video, pulled up out of the progress bar. Not for previews, which have no sprite */}
          {!scenePreviewOnly && !(props.mediaItem.entityType === "marker" && markerPreviewOnly) && (
            <TimelineFrames
              player={playerReady ? videojsPlayerRef.current : null}
              slideElement={mediaSlideElementRef.current}
              scene={scene}
              isCurrentVideo={isCurrentVideo}
              clip={playedClip}
              playedRange={
                customLoop.range ??
                (endTimestamp !== undefined && endPosition !== "video-end"
                  ? { start: initialTimestamp ?? 0, end: endTimestamp }
                  : undefined)
              }
              onOpenChange={setTimelineFramesOpen}
              onPick={timelineUse.jumped}
            />
          )}
          {customLoop.type === "manual" &&
            customLoop.range &&
            videoJsProgressControlElm &&
            createPortal(
              <LoopPins
                range={customLoop.range}
                duration={videojsPlayerRef.current?.duration() || 0}
                onChange={customLoop.setManualRange}
              />,
              videoJsProgressControlElm,
            )}
          {customLoop.type !== "manual" &&
            effectiveLooping &&
            loopStart !== undefined &&
            videoJsProgressControlElm &&
            createPortal(
              <ClipTimestamp
                type="start"
                progressPercentage={(loopStart / (videojsPlayerRef.current?.duration() || 1)) * 100}
              />,
              videoJsProgressControlElm,
            )}
          {customLoop.type !== "manual" &&
            loopEnd !== undefined &&
            videoJsProgressControlElm &&
            createPortal(
              <ClipTimestamp
                type="end"
                progressPercentage={(loopEnd / (videojsPlayerRef.current?.duration() || 1)) * 100}
              />,
              videoJsProgressControlElm,
            )}
          <SceneInfo ref={sceneInfoPanelRef} scene={scene} open={sceneInfoOpen} onExternalLinkClick={pausePlayer} />
          <ActionButtonStack
            mediaItem={props.mediaItem}
            sceneInfoOpen={sceneInfoOpen}
            setSceneInfoOpen={setSceneInfoOpen}
            playerRef={videojsPlayerRef}
            player={playerReady ? videojsPlayerRef.current : null}
            onMediaItemDeleted={handleMediaItemDeleted}
          />
          {isCurrentVideo && (
            <>
              <JumpList mediaItemId={props.mediaItem.id} jumps={jumps} playerRef={videojsPlayerRef} />
              <HoldList mediaItemId={props.mediaItem.id} jumps={jumps} playerRef={videojsPlayerRef} />
            </>
          )}
          {deleteConfirmationDialog}
          {showTagEditor && (
            <Modal show onHide={() => setShowTagEditor(false)}>
              <Modal.Header closeButton>
                <Modal.Title>Edit tags</Modal.Title>
              </Modal.Header>
              <Modal.Body>
                <EditTagsContents
                  initialTags={mediaItemTags}
                  primaryTag={mediaItemPrimaryTag}
                  save={setMediaItemTags}
                  cancel={() => setShowTagEditor(false)}
                />
              </Modal.Body>
            </Modal>
          )}
        </CrtEffect>
      </div>
    </MediaItemStateContextProvider>
  );
};

export interface MediaSlideProps extends Omit<MediaSlideContentProps, "mediaItem"> {
  mediaItemRef: MediaItemRef;
}

// Reads the entry's data live from the Apollo cache, so a background update (a rating, tags, the play position being
// saved) re-renders the slide with new data rather than remounting it -- unsaved input like an open tag editor's
// selection survives. @see docs/media-loading.md § "Live item data"
const MediaSlide: React.FC<MediaSlideProps> = ({ mediaItemRef, ...otherProps }) => {
  const mediaItem = useLiveMediaItem(mediaItemRef);
  if (!mediaItem) return null;
  return <MediaSlideContent {...otherProps} mediaItem={mediaItem} />;
};

export default React.memo(MediaSlide);

declare global {
  interface Window {
    tvCurrentPlayer?: VideoJsPlayer;
    tvAllPlayers?: VideoJsPlayer[] | undefined;
    tvCurrentMediaItem?: MediaItem;
  }
}
