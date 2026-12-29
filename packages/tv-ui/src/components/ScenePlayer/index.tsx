import ScenePlayerOriginal from "stash-ui/wrappers/components/ScenePlayer";
import "./ScenePlayer.scss";
import React, { ForwardedRef, forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { default as cx } from "classnames";
import videojs, { VideoJsPlayerOptions, type VideoJsPlayer } from "video.js";
import { allowPluginRemoval } from "./video.js/allow-plugin-removal";
import { completeChromecastTech } from "./video.js/chromecast-tech";
import { addVideoJsHook } from "./video.js/global-additions";
import { moveStreamToFront } from "./video.js/source-selector-access";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../../store/tvConfig";
import 'videojs-offset'
import { getLogger } from "@logtape/logtape";
import "./video.js/pause-loading-plugin"
import "./video.js/hide-stale-frames-plugin"
import "./video.js/seek-bar-redraw-plugin"
import "./video.js/frame-accurate-loop-plugin"
import "./video.js/markers-plugin"
import { usePlayerManager } from "./video.js/usePlayerManager";
import { MediaItem } from "../../hooks/useMediaItems";
import { useDefaultMarkerLength } from "../../hooks/useDefaultMarkerLength";
import { markerEndTime } from "../../helpers/mediaItem";
import { useShallow } from "zustand/react/shallow";

declare module "video.js" {
  interface VideoJsPlayer {
    /**
     * Where a marker's clip starts in its scene, for players with the videojs-offset plugin. It adds this to every
     * player once one has it, returning `undefined` for those without it, and is missing before then.
     */
    startOffset?: () => number | undefined;
  }
}

const mountCount = new Map<string, number>();


type FunctionKeys<T> = {
  [K in keyof T]: T[K] extends (...args: any[]) => any ? K : never
}[keyof T];

function wrapPlayerFunction<FunctionName extends Exclude<FunctionKeys<VideoJsPlayer>, undefined>>(
  player: VideoJsPlayer,
  functionName: FunctionName,
  wrapper: (callback: VideoJsPlayer[FunctionName], ...args: Parameters<VideoJsPlayer[FunctionName]>) => ReturnType<VideoJsPlayer[FunctionName]>
) {
    const originalFunction = player[functionName].bind(player) as VideoJsPlayer[FunctionName];
    player[functionName] = ((...args: Parameters<VideoJsPlayer[FunctionName]>) => {
        return wrapper.call(player, originalFunction, ...args);
    }) as VideoJsPlayer[FunctionName];
}

addVideoJsHook('scene-player', 'setup', (player) => {
    // Stop ScenePlayer from stealing focus on mount
    player.focus = () => {}

    /////////////////////////////////////////////////////////////////////////////////
    //
    //    Trial removing the following and add back in if things break
    //
    /////////////////////////////////////////////////////////////////////////////////

    // wrapPlayerFunction(player, 'currentTime', ((originalCurrentTimeFunction: VideoJsPlayer['currentTime'], ...args: Parameters<VideoJsPlayer['currentTime']>) => {
    //   if (args.length) {
    //     // If we attempt to set the time before metadata is loaded then it seem to work but with the negative side
    //     // effect that .played() will report the starting time as 0 even if we set currentTime to something else. To
    //     // avoid this we delay setting currentTime until after metadata has loaded if it hasn't already.
    //     if (player.readyState() >= 1) {
    //       const duration = player.duration()
    //       if (args[0] < 0 || args[0] > duration) {
    //         console.warn(`Attempting to set currentTime to ${args[0]} which is outside the bounds of the video duration (0 - ${duration}). This may cause playback issues.`, player);
    //       }
    //       const result = originalCurrentTimeFunction(...args)
    //       return result
    //     } else {
    //       player.one('loadedmetadata', () => {
    //         player.currentTime(...args)
    //       });
    //       return
    //     }
    //   } else {
    //     return originalCurrentTimeFunction(...args);
    //   }
    // }) as {(originalCurrentTimeFunction: VideoJsPlayer['currentTime'], seconds: number): void; (originalCurrentTimeFunction: VideoJsPlayer['currentTime'], ): number;} )
});

addVideoJsHook('scene-player', 'beforesetup', function(videoEl, options) {
    // Will be merged in with existing options
    return {
        userActions: {
            click: false,
            doubleClick: false
        },
        inactivityTimeout: 5000,
        // Stash's has the Chromecast first, which every player would then load its video on while one's connected. Only
        // the current slide's gets to (see useFollowChromecast)
        techOrder: ["html5"],
        // The browser's native hover PiP icon (independent of video.js's own control bar, which
        // already excludes pictureInPictureToggle) interferes with Stash TV's own menu overlay and
        // has no use for this plugin.
        disablePictureInPicture: true,
        controlBar: {
            children: [
                'progressControl',
                'currentTimeDisplay',
                'customControlSpacer',
                'durationDisplay',
                // The fullscreen button is expected to exist by the sourceSelector plugin but we don't
                // want to show it so we hide in css
                'fullscreenToggle',
            ],
            volumePanel: false,
        },
        plugins: {
            sourceSelector: undefined,
            bigButtons: undefined,
            seekButtons: undefined,
            skipButtons: undefined,
            persistVolume: undefined,
            vrMenu: undefined,
            // Every rendered slide's player would take over the browser's global media session handlers (media keys,
            // play/pause/next/previous) as it became ready, so they'd drive whichever loaded last. Stash TV registers
            // its own while in picture-in-picture (see usePictureInPicture)
            mediaSession: undefined,
            // Its control bar button toggles Stash's own autoplay setting (saving it to Stash's config), but Stash TV
            // has its own, which it passes as the autoplay prop
            autostartButton: undefined,
            // Stash TV has a cast action button instead of theirs in the control bar. It still uses the plugins to cast
            airPlay: { addButtonToControlBar: false },
            chromecast: { addButtonToControlBar: false },
        },
    }
});

allowPluginRemoval();
completeChromecastTech();

ScenePlayerOriginal.displayName = "ScenePlayerOriginal";

export type ScenePlayerProps = Omit<React.ComponentProps<typeof ScenePlayerOriginal>, 'scene' | 'onComplete' | 'initialTimestamp'> & {
    id?: string;
    className?: string;
    onTimeUpdate?: (event: Event) => void;
    // We define onEnded instead of using wrapped ScenePlayer's onComplete prop so we can make it optional as well as
    // use a name that's more inline with standard HTMLVideoElement event name
    onEnded?: (event: Event) => void;
    hideControls?: boolean;
    hideProgressBar?: boolean;
    onClick?: (event: MouseEvent) => void;
    onPointerUp?: (event: PointerEvent) => void;
    onVideojsPlayerCreated?: (player: VideoJsPlayer) => void;
    optionsToMerge?: VideoJsPlayerOptions;
    mediaItem: MediaItem,
    scene: GQL.SceneDataFragment;
    muted?: boolean;
    volume?: number;
    playbackRate?: number;
    showPoster?: boolean;
    loop?: boolean;
    preload?: "auto" | "metadata" | "none";
    trackActivity?: boolean;
    scrubberThumbnail?: boolean;
    /** Whether the scene's markers show on the progress bar. Can change without the player reloading */
    markers?: boolean;
    /** What shows the video: a `<video>`, except while it's playing on a Chromecast */
    refVideo?: ForwardedRef<HTMLElement>
    onPlay?: HTMLVideoElement["onplay"],
    onPause?: HTMLVideoElement["onpause"],
    // Redefine to make optional
    initialTimestamp?: number;
}
const ScenePlayer = forwardRef<
    HTMLDivElement,
    ScenePlayerProps
>(({
    id,
    className,
    onTimeUpdate,
    hideControls,
    hideProgressBar,
    onClick,
    onPointerUp,
    onEnded,
    onVideojsPlayerCreated,
    optionsToMerge,
    muted,
    volume,
    playbackRate,
    showPoster = true,
    loop,
    preload,
    trackActivity = true,
    scrubberThumbnail = true,
    markers = true,
    refVideo,
    onPlay,
    onPause,
    initialTimestamp,
    mediaItem,
    ...otherProps
}: ScenePlayerProps, ref) => {
    const logger = getLogger(["stash-tv", "ScenePlayer", otherProps.scene.id]);

    const { videoJsEventsToLog, showDebuggingInfo } = useTvConfig(useShallow(state => ({
      videoJsEventsToLog: state.videoJsEventsToLog,
      showDebuggingInfo: state.showDebuggingInfo,
    })));

    useMemo(() => {
      if (!showDebuggingInfo.includes("render-debugging")) return
      const timesMounted = mountCount.get(otherProps.scene.id) || 0;
      console.log(`🔜 ScenePlayer (scene id ${otherProps.scene.id}) mounting${timesMounted ? ` (count: ${timesMounted})` : ""}`)
      mountCount.set(otherProps.scene.id, timesMounted + 1);
    }, [])
    useEffect(() => () => { showDebuggingInfo.includes("render-debugging") && console.log(`🔚 ScenePlayer (scene id ${otherProps.scene.id}) unmounting`) }, [])

    const {
      playerRef,
      modifyPlayerSetupOptions,
      playerSetupHook,
      playerId,
      playerParentProps,
    } = usePlayerManager({mediaItem})

    // We don't use `ref` directly on our root element since `ref` since we also need access to the root element in this
    // file and if we use `ref` it might be a function which once set we don't have access to it's contents. Therefore
    // we use containerRef as an intermediary.
    const containerRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const rootElm = containerRef.current
        if (!rootElm) {
            console.warn("ScenePlayer: Could not get root elm");
            return;
        }

        // Set the video element to the ref provided by the parent component
        if (ref) {
            if (typeof ref === 'function') {
                ref(rootElm);
            } else {
                ref.current = rootElm;
            }
        }
    }, []);

    const videoJsEventsToLogAttached = useRef<Record<string, boolean>>({});
    const logVideoJsEvent = useCallback((event: Event) =>{
      console.groupCollapsed(`ScenePlayer [id=${id}] event: ${event.type}`);
      console.info(event);
      if (event.type === "timeupdate") {
        console.info("currentTime:", playerRef.current?.currentTime());
      }
      console.groupEnd();
    }, [])
    useEffect(() => {
      // Attach lot to events that should be attached but aren't yet
      for (const eventName of videoJsEventsToLog) {
        if (!videoJsEventsToLogAttached.current[eventName]) {
          const player = playerRef.current;
          if (!player) continue;
          player.on(eventName, logVideoJsEvent)
          videoJsEventsToLogAttached.current[eventName] = true;
        }
      }
      // Detach log from events that are attached but shouldn't be any more
      const attachedEvents = Object.entries(videoJsEventsToLogAttached.current).filter(([, attached]) => attached).map(([eventName]) => eventName);
      for (const eventName of attachedEvents) {
        if (!videoJsEventsToLog.includes(eventName)) {
          const player = playerRef.current;
          if (!player) continue;
          player.off(eventName, logVideoJsEvent)
          videoJsEventsToLogAttached.current[eventName] = false;
        }
      }
    }, [videoJsEventsToLog, videoJsEventsToLogAttached]);

    const [videoElm, setVideoElm] = useState<HTMLElement | null>(null);
    const [videojsPlayer, setVideojsPlayer] = useState<VideoJsPlayer | null>(null);

    // While a scene wouldn't normally contain a stream for the preview video if the provided for whatever reason then
    // it will be treated as not a direct stream by the wrapped ScenePlayer component. This causes playback issues
    // especially around seeking. The check to determine if a stream is direct or not is hardcoded to recognise certain
    // urls. We can't change this so as a workaround we temporarily change the preview URL to end with /stream which
    // ScenePlayer treats as a direct stream at the point where it processes the streams to load. Then we add a wrapper
    // to the Video.js instance's sourceSelector function to revert any preview urls back to remove the "/stream" suffix
    // before Video.js actually uses them.
    // Memoised as the wrapped ScenePlayer removes and remakes the scene's markers whenever it's given a new scene object,
    // so they couldn't animate, and lost the mouse, if that was on every render
    const originalScene = otherProps.scene;
    otherProps.scene = useMemo(() => ({
        ...originalScene,
        sceneStreams: originalScene.sceneStreams
            .map(
                stream => ({
                    ...stream,
                    url: stream.url.replace(/\/preview$/, '/preview/stream')
                })
            ),
    }), [originalScene]);
    function addSourceSelectorWrappers(player: VideoJsPlayer) {
        const originalSourceSelector = player.sourceSelector
        player.sourceSelector = function(...args) {
            const sourceSelector = originalSourceSelector.apply(this, args);
            const originalSetSources = sourceSelector.setSources;
            sourceSelector.setSources = function(sources, ...otherArgs) {
                sources.forEach(source => {
                    if (source.src) {
                        source.src = source.src.replace(/\/preview\/stream$/, '/preview');
                    }
                });
                // If the user has a preferred stream (set via the resolution action button) move it to
                // the front of the list. The source selector plugin loads sources[0] as the default, so
                // this applies the preference without playing, keeping preloaded adjacent slides paused.
                const preferredStreamLabel = useTvConfig.getState().get("preferredStreamLabel");
                const sourcesToLoad = preferredStreamLabel
                    ? moveStreamToFront(sources, preferredStreamLabel)
                    : sources;
                originalSetSources.apply(this, [sourcesToLoad, ...otherArgs]);
            };
            return sourceSelector;
        };
    }

    // The wrapped ScenePlayer component has a buggy implementation of onComplete handling that results in all "ended"
    // handlers being removed periodically. So we disable it and reimplement making sure we only remove the onComplete
    // listener when cleaning up.
    function disableBuggyOnEndHandling(player: VideoJsPlayer) {
        const originalOn = player.on;
        player.on = function(...args) {
            const [event, listener] = args;
            if (event === 'ended' && listener === stubOnComplete) {
                return;
            }
            // @ts-expect-error - on has multiple overloads
            return originalOn.apply(this, args);
        };
        const originalOff = player.off;
        player.off = function(...args) {
            const [event, listener] = args;
            if (event === 'ended' && !listener) {
                return;
            }
            // @ts-expect-error - off has multiple overloads
            return originalOff.apply(this, args);
        };
    }
    function stubOnComplete() {}
    useEffect(() => {
        const player = playerRef.current
        if (!onEnded || !player || player.isDisposed()) return;

        player.on("ended", onEnded);

        return () => player.off("ended", onEnded);
    }, [onEnded]);

    // Code to be run when wrapped ScenePlayer's Video.js player has been created
    playerSetupHook((player) => {
      if (volume !== undefined) player.volume(volume);
      if (playbackRate !== undefined) {
        player.defaultPlaybackRate(playbackRate);
        // @ts-expect-error - This version of video.js doesn't seem to correctly set the cached playback rate value if
        // set before the video is ready. So we have to manually set it.
        player.cache_.lastPlaybackRate = playbackRate;
      }

      for (const eventName of videoJsEventsToLog) {
        player.on(eventName, logVideoJsEvent)
        videoJsEventsToLogAttached.current[eventName] = true;
      }
      if (loop !== undefined) {
        // Ideally we wouldn't need this. See comment for "loop" in modifyPlayerSetupOptions() call
        setTimeout(() => !player.isDisposed() && player.loop(loop), 100);
      }
      addSourceSelectorWrappers(player);
      disableBuggyOnEndHandling(player);
      onVideojsPlayerCreated?.(player);
      setVideojsPlayer(player);

      const videoElm = player.el()?.querySelector('video')
      if (!videoElm) {
        console.warn("ScenePlayer: No video element found in container");
        return;
      }

      setVideoElm(videoElm);
      // Moving on or off a Chromecast replaces it
      player.on("loadstart", () => {
        const techElm = player.tech(true)?.el();
        if (techElm instanceof HTMLElement) setVideoElm(techElm);
      });
    })

    /* Very annoyingly the wrapped ScenePlayer component will autoplay even if the autoplay prop is set to false, when
    initialTimestamp is greater than 0. To stop this behaviour we set the initialTimestamp to 0 for the wrapped
    ScenePlayer and handle starting at the initialTimestamp ourselves once the Video.js player has been created.
    */
    function handleInitialTimestamp() {
        if (!initialTimestamp) return;
        playerRef.current?.currentTime(initialTimestamp);
    }
    useEffect(handleInitialTimestamp, [initialTimestamp]);

    /* Before the player is ready, `player.currentTime()` only moves the video once it can play, by which point it has
    shown (and when autoplaying, played) the start of the scene. The videojs-offset plugin, which plays a marker's clip,
    doesn't move it at all: it changes what `currentTime()` means but leaves the video to load from the start of the
    scene. So as the video starts loading we set where it starts on the <video> element itself, which then loads and
    shows it from there. See docs/video-player.md § "Marker clips"
    */
    const initialTimestampRef = useRef(initialTimestamp);
    initialTimestampRef.current = initialTimestamp;
    playerSetupHook((player) => {
      player.one("loadstart", () => {
        if (player.isDisposed()) return;
        const start = (player.startOffset?.() ?? 0) + (initialTimestampRef.current ?? 0);
        const videoElm = player.tech(true)?.el();
        if (!start || !(videoElm instanceof HTMLVideoElement) || videoElm.currentTime >= start) return;
        videoElm.currentTime = start;
      });
    });

    // Options to inject into wrapped ScenePlayer's Video.js instance when it's being created
    modifyPlayerSetupOptions({
      muted,
      loop: loop, // Unfortunately this doesn't seem to work since the stash ScenePlayer component seems immediately set
      // the loop value itself after initialization so we have to set it the player ready callback
      ...(!preload ? { preload } : {}),
      ...optionsToMerge,
      plugins: {
        pauseLoading: {},
        hideStaleFrames: {},
        seekBarRedraw: {},
        frameAccurateLoop: {},
        ...(!trackActivity ? { trackActivity: undefined } : {}),
        ...(!scrubberThumbnail ? { vttThumbnails: undefined } : {}),
        ...optionsToMerge?.plugins,
      },
    })

    // On muted prop change update Video.js player state. We also set muted on player creation via the options.
    useEffect(() => {
        const player = playerRef.current
        if (muted === undefined || !player || player.isDisposed() || muted === player.muted()) return;
        player.muted(muted);
    }, [muted]);

    // On volume prop change update Video.js player state. We also set volume on player creation via videoJsSetupCallback.
    useEffect(() => {
        const player = playerRef.current
        if (volume === undefined || !player || player.isDisposed() || volume === player.volume()) return;
        player.volume(volume);
    }, [volume]);

    // On playbackRate prop change update Video.js player state. We also set playbackRate on player creation via videoJsSetupCallback.
    useEffect(() => {
        const player = playerRef.current
        if (playbackRate === undefined || !player || player.isDisposed() || playbackRate === player.playbackRate()) return;
        player.playbackRate(playbackRate);
    }, [playbackRate]);

    // On loop prop change update Video.js player state. We also set loop on player creation via the options.
    useEffect(() => {
        const player = playerRef.current
        if (loop === undefined || !player || player.isDisposed() || loop === player.loop()) return;
        player.loop(loop);
    }, [loop]);

    // On preload prop change update Video.js player state. We also set preload on player creation via the options.
    useEffect(() => {
        const player = playerRef.current
        if (preload === undefined || !player || player.isDisposed() || preload === player.preload()) return;
        // @ts-expect-error - Video.js preload method seems to be incorrectly typed as not accepting a string argument
        player.preload(preload);
    }, [preload]);

    // Fix bug in wrapped ScenePlayer that some times results in an error being thrown on unmount
    useEffect(() => {
      return () => {
        const videojsPlayer = playerRef.current
        if (videojsPlayer) {
          const vttThumbnailsPlugin = videojsPlayer.vttThumbnails()
          videojsPlayer.on("dispose", () => {
            if (vttThumbnailsPlugin) {
              // @ts-expect-error - This is a private method but we have no other way to stop this being called
              vttThumbnailsPlugin.setupThumbnailElement = () => {};
            }
            // Prevent bug in markers plugin where it tries to operate on the player element after it's been
            // disposed
            videojsPlayer.markers = () => ({
                clearMarkers: () => {}
            } as ReturnType<VideoJsPlayer["markers"]>)
          })
        }
      }
    }, [])

    useEffect(() => {
        if (videojsPlayer) {
            (videojsPlayer as any)._scene = otherProps.scene
        }
    }, [videojsPlayer, otherProps.scene]);

    // Set the `refVideo` prop to the video element
    useEffect(() => {
        if (refVideo) {
            if (typeof refVideo === 'function') {
                refVideo(videoElm);
            } else {
                refVideo.current = videoElm;
            }
        }
    }, [videoElm, refVideo]);

    // Attach the onPlay event handler to the video element
    useEffect(() => {
        if (!videoElm || !onPlay) return;
        videoElm.addEventListener('play', onPlay);
        return () => {
            videoElm.removeEventListener('play', onPlay);
        }
    }, [videoElm, onPlay]);

    // Attach the onPause event handler to the video element
    useEffect(() => {
        if (!videoElm || !onPause) return;
        videoElm.addEventListener('pause', onPause);
        return () => {
            videoElm.removeEventListener('pause', onPause);
        }
    }, [videoElm, onPause]);

    // Attach the onTimeUpdate event handler to the player, as there's no video element while it plays on a Chromecast
    useEffect(() => {
        if (!videojsPlayer || !onTimeUpdate) return;
        videojsPlayer.on('timeupdate', onTimeUpdate);
        return () => {
            if (!videojsPlayer.isDisposed()) videojsPlayer.off('timeupdate', onTimeUpdate);
        }
    }, [videojsPlayer, onTimeUpdate]);

    const defaultMarkerLength = useDefaultMarkerLength();
    const scene = useMemo(() => {
        const scene: GQL.SceneDataFragment = JSON.parse(JSON.stringify(otherProps.scene));

        // Wrapped ScenePlayer will start playback from resume_time even if initialTimestamp is set when it's set to 0.
        // By making resume_time at least as long as duration we short circuit some of it's logic and cause it to use
        // initialTimestamp.
        if (initialTimestamp !== undefined) {
            scene.resume_time = Infinity;
        }

        // Wrapped ScenePlayer updates the markers whenever the scene changes, so giving it none hides them, and giving it
        // them again shows them, with the same player
        if (!markers) scene.scene_markers = [];

        // Markers without an end last a default length, so they're shown as long as that, like the others
        const duration = scene.files[0]?.duration ?? Infinity;
        for (const marker of scene.scene_markers) {
            marker.end_seconds = markerEndTime(marker, duration, defaultMarkerLength);
        }

        // Wrapped ScenePlayer only needs a subset of SceneDataFragment so to reduce network request
        // times we only give it the necessary fields
        return scene;
    }, [otherProps.scene, initialTimestamp, markers, defaultMarkerLength]);


    // We want tapping to trigger click events on mobile which is normally what would happen but Video.js
    // behaves differently:
    // https://github.com/videojs/video.js/issues/8950#issuecomment-2578709881
    // So we map tap events to click events ourselves
    const lastTouchEndEventRef = useRef<Event | null>(null);
    useEffect(() => {
        if (!videojsPlayer || !onClick) return;
        videojsPlayer.emitTapEvents();

        videojsPlayer.el().addEventListener('touchend', (event) => { lastTouchEndEventRef.current = event }, { capture: true });
        const onTapHandler = (event: TouchEvent) => {
            const touchEvent = lastTouchEndEventRef.current
            const touches = touchEvent && 'changedTouches' in touchEvent && touchEvent.changedTouches instanceof TouchList ? touchEvent.changedTouches : null
            if (!touches || touches.length === 0) {
                console.warn("Tap event detected but no touches found", event, touchEvent);
                return;
            }
            const lastTouch = touches[touches.length - 1];
            const equivalentMouseEvent = new MouseEvent('click', {
                clientX: lastTouch.clientX,
                clientY: lastTouch.clientY,
            });
            event.target?.dispatchEvent(equivalentMouseEvent);
        }
        videojsPlayer.on('tap', onTapHandler);
        return () => {
            videojsPlayer.off('tap', onTapHandler);
        }
    }, [videojsPlayer]);

    useEffect(() => {
        if (!videojsPlayer || !onClick) return;
        videojsPlayer.on('click', onClick);
        return () => {
            videojsPlayer.off('click', onClick);
        }
    }, [videojsPlayer, onClick]);

    useEffect(() => {
        if (!videojsPlayer || !onPointerUp) return;
        videojsPlayer.on('pointerup', onPointerUp);
        return () => {
            videojsPlayer.off('pointerup', onPointerUp);
        }
    }, [videojsPlayer, onPointerUp]);


    // Stash's ScenePlayer sets the poster on any change to scene, even if that scene's poster hasn't changed.
    // this messes with us temporally setting the poster to the last frame when loading is canceled.
    // https://github.com/stashapp/stash/blob/74a8f2e5d59ad70f2e7cd676fdf02537f03d6457/ui/v2.5/src/components/ScenePlayer/ScenePlayer.tsx#L791
    // + we want control when the poster is set anyway since we want to avoid setting the poster when autoPlay is on since
    // it's less distracting to flash quickly between black to the poster to the video.
    const originalPosterFunction = playerRef.current?.poster
    if (playerRef.current) {
      playerRef.current.poster = ((src: string) => {
        if (!src) return ""
      }) as {(src: string): void, (): string}
    }
    useEffect(() => {
      if (!playerRef.current || !originalPosterFunction) return
      playerRef.current.poster = originalPosterFunction
    }, [Date.now()])
    useEffect(() => {
      if (!playerRef.current) return;
      const newPoster = showPoster
        ? scene.paths.screenshot ?? ""
        : ""
      if (playerRef.current.poster() !== newPoster) {
        playerRef.current.poster(newPoster);
      }
    }, [scene.paths.screenshot, showPoster])

    return (
      <div
        className={cx(['ScenePlayer', className, {'hide-controls': hideControls, 'hide-progress-bar': hideProgressBar}])}
        ref={containerRef}
        data-scene-id={otherProps.scene?.id}
        {...playerParentProps}
        id={id}
      >
        <ScenePlayerOriginal
          {...otherProps}
          initialTimestamp={0 /* See comment for handleInitialTimestamp */}
          permitLoop={true}
          scene={scene}
          onComplete={stubOnComplete}
        />
      </div>
    )
});

ScenePlayer.displayName = "ScenePlayer";
export default ScenePlayer;
