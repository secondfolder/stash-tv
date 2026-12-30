import { useEffect } from "react";
import { UI_CONTROLS_SELECTOR, UI_PANELS_SELECTOR } from "../base/constants";
import { useGlobalState } from "../base/globalState";
import { useTvConfig } from "../config/tvConfig";
import { useSceneInfoEditorState } from "../features/scene-info/SceneInfo/sceneInfoEditorState";

/**
 * The least time the timer waits, so a delay of 0 ("immediately") hides the UI once the mouse has stopped: every mouse
 * move restarts the timer, so without it the UI (and the cursor, which hides at once) would flicker between moves
 * while the mouse is moving. It may still hide while the mouse moves slowly, which is fine: never over the UI itself.
 */
const MOUSE_STOPPED_MS = 100;

/**
 * The least time it waits after a finger's lifted. A finger can't rest over a control to keep it there, so with a delay
 * of 0 the UI would go before anything on it could be pressed.
 */
const TOUCH_LEAST_MS = 1000;

const isOver = (event: Event, selector: string) => event.target instanceof Element && !!event.target.closest(selector);
const isOverControls = (event: Event) => isOver(event, UI_CONTROLS_SELECTOR);
const isOverProgressBar = (event: Event) => isOver(event, ".vjs-progress-control");

/** How long the UI takes to fade out after the delay, in seconds: quicker for a short delay, which wants it gone soon */
export function uiIdleFadeSeconds(delay: number) {
  if (delay <= 0) return 0.1;
  if (delay <= 1) return 0.3;
  return 1;
}

/**
 * Fades out the current slide's UI (sets `globalState.uiIdleMediaItemId`) once the user has been idle on it, with a mouse
 * or a touch screen, for `tvConfig.uiAutoHideDelay` seconds (-1 is off), and brings it back on any interaction. A slide
 * that becomes current starts with its UI shown. Call it once, from the feed.
 *
 * @see docs/state-and-config.md § "UI visibility & auto-hide"
 */
export function useUiAutoHide() {
  const tvConfigLoaded = useGlobalState((state) => state.tvConfigLoaded);
  const uiVisible = useTvConfig((state) => state.uiVisible);
  const delay = useTvConfig((state) => state.uiAutoHideDelay);

  useEffect(() => {
    document.documentElement.style.setProperty("--ui-idle-transition-duration", `${uiIdleFadeSeconds(delay)}s`);
  }, [delay]);

  useEffect(() => {
    if (!tvConfigLoaded || !uiVisible || delay < 0) return;

    const { get: getGlobalState, set: setGlobalState } = useGlobalState.getState();
    // What was last used, if either has been: someone only using a keyboard or gamepad keeps the UI
    let using: "mouse" | "touch" | null = null;
    let overControls = false;
    /** The fingers (or pen) down */
    const touches = new Set<number>();
    let lastPointerPosition: { x: number; y: number } | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const currentSlideIdle = () => {
      const idleMediaItemId = getGlobalState("uiIdleMediaItemId");
      return idleMediaItemId !== null && idleMediaItemId === getGlobalState("currentMediaItemId");
    };

    const stopTimer = () => {
      clearTimeout(timeout);
      timeout = undefined;
    };

    /** Show the UI, returning whether the current slide's was hidden */
    const wake = () => {
      stopTimer();
      const wasIdle = currentSlideIdle();
      if (getGlobalState("uiIdleMediaItemId") !== null) setGlobalState("uiIdleMediaItemId", null);
      return wasIdle;
    };

    const isBlocked = () =>
      overControls ||
      // A mouse rests over a panel being used, but a finger's lifted from it
      (using === "touch" && document.querySelector(UI_PANELS_SELECTOR) !== null) ||
      document.querySelector<HTMLVideoElement>(".MediaSlide.current-video video")?.paused !== false ||
      getGlobalState("showSettings") ||
      useSceneInfoEditorState.getState().draft !== null ||
      getGlobalState("thumbnailPanel") !== null ||
      !!getGlobalState("timelineUse")?.seeking ||
      !!useTvConfig.getState().showGuideOverlay ||
      document.body.classList.contains("modal-open");

    // Anything that makes the UI wanted again (closing a panel, playing) comes with an interaction or a `play`, which
    // restarts the timer, so a blocked timer can just give up rather than poll
    const startTimer = () => {
      stopTimer();
      if (!using || overControls || touches.size > 0) return;
      timeout = setTimeout(
        () => {
          timeout = undefined;
          if (!isBlocked()) setGlobalState("uiIdleMediaItemId", getGlobalState("currentMediaItemId"));
        },
        Math.max(delay * 1000, using === "touch" ? TOUCH_LEAST_MS : MOUSE_STOPPED_MS),
      );
    };

    const restartTimer = () => {
      wake();
      startTimer();
    };

    const handleTouch = (event: PointerEvent) => {
      using = "touch";
      overControls = false;
      if (event.type === "pointerdown") {
        // The first finger down, so any others are ones whose lifting was missed
        if (event.isPrimary) touches.clear();
        touches.add(event.pointerId);
        const woke = wake();
        setGlobalState("pressWokeUi", woke);
        // It only wakes the UI: it mustn't press the control it's on, which couldn't be seen, or start a hold on it. The
        // progress bar can still be held or dragged, and makes nothing of a tap itself (see useProgressBarTouch)
        if (woke && isOverControls(event) && !isOverProgressBar(event)) event.stopPropagation();
        return;
      }
      if (event.type !== "pointermove") touches.delete(event.pointerId);
      restartTimer();
    };

    const handlePointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        handleTouch(event);
        return;
      }
      if (event.type === "pointerup" || event.type === "pointercancel") return;
      // Browsers send pointermove without the mouse moving, e.g. when what's under it changes (like the UI fading)
      if (
        event.type === "pointermove" &&
        lastPointerPosition?.x === event.clientX &&
        lastPointerPosition?.y === event.clientY
      )
        return;
      lastPointerPosition = { x: event.clientX, y: event.clientY };
      using = "mouse";
      touches.clear();
      overControls = isOverControls(event);
      if (event.type === "pointerdown") setGlobalState("pressWokeUi", currentSlideIdle());
      restartTimer();
    };

    const handleClick = (event: MouseEvent) => {
      if (!getGlobalState("pressWokeUi")) return;
      setGlobalState("pressWokeUi", false);
      if (!isOverControls(event)) return;
      event.stopPropagation();
      event.preventDefault();
    };

    const handlePlay = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.closest(".MediaSlide.current-video")) return;
      startTimer();
    };

    // The new current slide's UI is shown (it isn't the idle one) without waking the UI, which would fade the previous
    // slide's back in as it leaves. It hides once the user has been idle for the delay on it.
    // Seeking or jumping shows it too, whatever it's done with (a gamepad sends no events of its own here).
    const unsubscribeFromGlobalState = useGlobalState.subscribe((state, previous) => {
      if (state.currentMediaItemId !== previous.currentMediaItemId) startTimer();
      if (state.timelineUse && state.timelineUse !== previous.timelineUse) restartTimer();
    });

    const options = { capture: true };
    window.addEventListener("pointermove", handlePointer, options);
    window.addEventListener("pointerdown", handlePointer, options);
    window.addEventListener("pointerup", handlePointer, options);
    window.addEventListener("pointercancel", handlePointer, options);
    window.addEventListener("click", handleClick, options);
    window.addEventListener("keydown", restartTimer, options);
    window.addEventListener("wheel", restartTimer, options);
    // Media events don't bubble, but they can be caught on the way down
    document.addEventListener("play", handlePlay, options);
    return () => {
      window.removeEventListener("pointermove", handlePointer, options);
      window.removeEventListener("pointerdown", handlePointer, options);
      window.removeEventListener("pointerup", handlePointer, options);
      window.removeEventListener("pointercancel", handlePointer, options);
      window.removeEventListener("click", handleClick, options);
      window.removeEventListener("keydown", restartTimer, options);
      window.removeEventListener("wheel", restartTimer, options);
      document.removeEventListener("play", handlePlay, options);
      unsubscribeFromGlobalState();
      wake();
    };
  }, [tvConfigLoaded, uiVisible, delay]);
}
