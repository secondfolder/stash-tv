import { useEffect } from "react";
import { useLatest } from "react-use";
import type { VideoJsPlayer } from "video.js";
import { useGlobalState } from "../store/globalState";
import { holdDelay } from "../helpers/seek-speed";

/** How far along the progress bar a finger must move before it's scrubbing, in px */
const SCRUB_THRESHOLD = 5;

/** On the player while a finger's on its progress bar, to show the time there */
const TOUCHED_CLASS = "progress-bar-touched";

/**
 * On the player from when anything's touched until a mouse is moved: iOS has the bar match `:hover` from a touch on it, or
 * near it, until something else is touched, so what shows on hover mustn't meanwhile
 */
const USING_TOUCH_CLASS = "using-touch";

/**
 * Triggered on the player when its progress bar's tapped, once the video's moved there, with the element tapped as its
 * `pressed`: a marker may move the video to its start instead
 */
export const PROGRESS_BAR_TAP_EVENT = "progressbartap";

/** What Video.js's seek bar does with a press, missing from its types */
type SeekBar = ReturnType<VideoJsPlayer["getChild"]> & { handleMouseDown: (event: Event) => void, handleMouseUp: (event?: Event) => void };
type ProgressControl = ReturnType<VideoJsPlayer["getChild"]> & { handleMouseMove: (event: Event) => void };
/** Private methods, but there's no other way to show the thumbnail for a time */
type Thumbnails = { showThumbnailHolder: () => void, hideThumbnailHolder: () => void, onBarPointerMove?: (event: Event) => void };

/**
 * Lets a finger rest on a video's progress bar without moving the video. Video.js seeks as soon as the bar's pressed, so
 * this keeps touches from it until it's clear what they are: a quick tap seeks there, moving along the bar scrubs, and
 * holding it still does neither, only showing the scene's markers (`onTouchingChange`) and the time and frame there.
 *
 * @see docs/video-player.md § "Touching the progress bar"
 */
export function useProgressBarTouch(options: {
  player: VideoJsPlayer | null,
  isCurrentVideo: boolean,
  /** Called when a finger's put on the bar (true) and lifted (false) */
  onTouchingChange: (touching: boolean) => void,
}) {
  const { player, isCurrentVideo } = options;
  const latest = useLatest(options);

  useEffect(() => {
    if (!player || player.isDisposed() || !isCurrentVideo) return;
    const progressControl = player.getChild("ControlBar")?.getChild("ProgressControl") as ProgressControl | undefined;
    const seekBar = progressControl?.getChild("SeekBar") as SeekBar | undefined;
    const element = progressControl?.el();
    if (!progressControl || !seekBar || !element) return;

    // The time and knob at the pointer. Video.js leaves it out on iOS and Android
    if (!seekBar.getChild("MouseTimeDisplay")) seekBar.addChild("MouseTimeDisplay");

    // "pull" is pulling up the timeline frames (see TimelineFrames), which isn't a scrub
    let press: { touchId: number, x: number, startedAt: number, mode: "undecided" | "scrub" | "pull" } | null = null;

    const showTouchedTime = (event: TouchEvent) => {
      progressControl.handleMouseMove(event);
      const thumbnails = player.vttThumbnails() as unknown as Thumbnails;
      thumbnails.showThumbnailHolder();
      thumbnails.onBarPointerMove?.(event);
    };

    const end = () => {
      press = null;
      latest.current.onTouchingChange(false);
      if (player.isDisposed()) return;
      player.removeClass(TOUCHED_CLASS);
      (player.vttThumbnails() as unknown as Thumbnails).hideThumbnailHolder();
    };

    const pressTouch = (event: TouchEvent) => [...event.changedTouches].find(({ identifier }) => identifier === press?.touchId);

    const onTouchStart = (event: TouchEvent) => {
      // Neither Video.js's listeners, on the elements inside, nor the mouse events browsers follow a touch with
      event.stopPropagation();
      event.preventDefault();
      if (press) return;
      const [touch] = event.changedTouches;
      press = { touchId: touch.identifier, x: touch.clientX, startedAt: event.timeStamp, mode: "undecided" };
      player.addClass(TOUCHED_CLASS);
      latest.current.onTouchingChange(true);
      showTouchedTime(event);
    };

    const onTouchMove = (event: TouchEvent) => {
      const touch = pressTouch(event);
      if (!press || !touch) return;
      showTouchedTime(event);
      if (player.hasClass("timeline-frames-pulling")) press.mode = "pull";
      if (press.mode !== "undecided" || Math.abs(touch.clientX - press.x) < SCRUB_THRESHOLD) return;
      press.mode = "scrub";
      // From here Video.js follows the finger itself, until it's lifted
      seekBar.handleMouseDown(event);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!press || !pressTouch(event)) return;
      const isTap = press.mode === "undecided" && event.timeStamp - press.startedAt < holdDelay;
      // Tapped while the UI was auto-hidden, it only brings it back: where it'd seek to couldn't be seen
      if (isTap && !useGlobalState.getState().get("pressWokeUi")) {
        seekBar.handleMouseDown(event);
        seekBar.handleMouseUp();
        player.trigger({ type: PROGRESS_BAR_TAP_EVENT, pressed: event.target });
      }
      end();
    };

    const onTouchCancel = (event: TouchEvent) => {
      if (!press || !pressTouch(event)) return;
      // Video.js only listens for touches ending
      if (press.mode === "scrub") seekBar.handleMouseUp();
      end();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") player.addClass(USING_TOUCH_CLASS);
    };
    const onPointerMove = (event: PointerEvent) => {
      // Browsers send one without the mouse moving when what's under it changes
      if (event.pointerType === "mouse" && (event.movementX || event.movementY)) player.removeClass(USING_TOUCH_CLASS);
    };

    const listening = new AbortController();
    // Before Video.js's own, and able to keep the touch from it and the browser
    const listenerOptions = { capture: true, passive: false, signal: listening.signal };
    element.addEventListener("touchstart", onTouchStart as EventListener, listenerOptions);
    element.addEventListener("touchmove", onTouchMove as EventListener, listenerOptions);
    element.addEventListener("touchend", onTouchEnd as EventListener, listenerOptions);
    element.addEventListener("touchcancel", onTouchCancel as EventListener, listenerOptions);
    window.addEventListener("pointerdown", onPointerDown, listenerOptions);
    window.addEventListener("pointermove", onPointerMove, listenerOptions);
    return () => {
      listening.abort();
      if (!press) return;
      if (press.mode === "scrub" && !player.isDisposed()) seekBar.handleMouseUp();
      end();
    };
  }, [player, isCurrentVideo]);
}
