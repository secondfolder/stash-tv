import React, { useEffect, useMemo, useRef } from "react";
import { type VideoJsPlayer } from "video.js";
import { type Logger } from "@logtape/logtape";
import { useGesture } from "@use-gesture/react";
import { useLatest } from "react-use";
import { UAParser } from "ua-parser-js";
import { gestureArea, holdDelay, type GestureArea } from "../helpers/seek-speed";
import type { Point } from "../helpers/viewport-rotation";
import { type Jumps } from "./useJumps";
import { type HoldMenu } from "./hold-menu";
import { useGlobalState } from "../store/globalState";

type Press = {
  /** The third of the video it's in, for a tap */
  area: GestureArea,
  pointerId: number,
  pointerType: string,
  /** Where it started on the page, and where the pointer is now */
  start: Point,
  point: Point,
  /** The menu it opens if it's held, or is on */
  menu: HoldMenu,
  /** Whether it's on a menu left open by the last one, rather than the video */
  onMenu: boolean,
  /** Whether it's been held long enough to open the menu (or bring all of it back), which it now works */
  held: boolean,
  holdTimer?: ReturnType<typeof setTimeout>,
};

/**
 * Tapping, holding and dragging on a slide's video: a tap on its left, middle or right third skips back, plays/pauses
 * or skips forwards, and a hold opens a menu where it is, to drag to how fast to skim or how far to jump.
 * @see docs/video-player.md § "Gestures"
 *
 * Returns an element to render in the player, which gestures are also made on. On iOS it goes over the video and
 * stands in for it: iOS ignores `user-select: none` on a Video.js video, so a long press on it selects text. Elsewhere
 * it goes under the video, for the part of the player a video zoomed smaller than the player doesn't cover; gestures
 * stay on the video itself so right-clicking it still gives the browser's video menu.
 */
export function useGestureControls(options: {
  isCurrentVideo: boolean,
  videoRef: React.RefObject<HTMLVideoElement | null>,
  playerRef: React.RefObject<VideoJsPlayer | null>,
  jumps: Jumps,
  /** The menu a hold opens */
  holdMenu: HoldMenu,
  /** Every menu that could've been left open: a gamepad can open one a hold doesn't */
  menus: readonly HoldMenu[],
  logger: Logger,
}) {
  const { isCurrentVideo, videoRef } = options;
  // Handlers read the latest options rather than the ones from when the press started
  const latest = useLatest(options);
  const pressRef = useRef<Press | null>(null);

  const isIos = useMemo(() => !!UAParser().os.name?.includes("iOS"), []);
  const iosTargetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  /**
   * Forget the press, without letting go: closes the menu it opened (unless its slide's no longer current, which
   * closes it itself), or if it was only pressing a menu left open, leaves that open
   */
  function endPress({ closeMenu = true } = {}) {
    const press = pressRef.current;
    if (!press) return;
    pressRef.current = null;
    clearTimeout(press.holdTimer);
    if (!closeMenu) return;
    if (press.held) press.menu.close();
    else if (press.onMenu) press.menu.rest();
  }

  function hold(press: Press) {
    latest.current.logger.getChild("useGestureControls").debug("Holding");
    clearTimeout(press.holdTimer);
    press.held = true;
    if (!press.onMenu) press.menu.open(press.point);
    // A drag made before it was held counts
    press.menu.pointAt(press.point);
  }

  const restingMenu = () => latest.current.menus.find((menu) => menu.isResting());

  function tap(area: GestureArea) {
    const { playerRef, jumps } = latest.current;
    if (area === "left") {
      jumps.skip("backwards");
    } else if (area === "right") {
      jumps.skip("forwards");
    } else if (playerRef.current?.paused()) {
      playerRef.current.play();
    } else {
      playerRef.current?.pause();
    }
  }

  const handlers: Parameters<typeof useGesture>[0] = {
    onPointerDown: ({ event }) => {
      if (!(event.target instanceof HTMLElement)) return;
      // While a thumbnail panel's open, a press on the video is the panel's (its backdrop closes it), never a gesture,
      // however it got here: in Firefox, a click on the timeline frames' backdrop also played or paused the video
      if (useGlobalState.getState().thumbnailPanel) return;
      // Only the primary button (always it for touch and pens): a right-click would otherwise be a tap, and its context
      // menu takes the release, leaving it held
      if (event.button !== 0) return;
      endPress();
      const point = { x: event.clientX, y: event.clientY };
      const openMenu = restingMenu();
      if (openMenu) {
        if (openMenu.whatsAt(point) !== "option") {
          // Its X, or anywhere else. That's all the press does.
          openMenu.close();
          return;
        }
        openMenu.press(point);
      }
      // The elements pressed on are the player's size, but the video is turned (see docs/video-player.md § "Rotation")
      // and scaled by its zoom (§ "Zoom") about its middle, so a point on it is mapped back to where it is across the
      // player. A press's offset is in the element's own, unturned and unscaled, coordinates.
      const { x, width } = pressAcrossPlayer(event.target, event.offsetX, event.offsetY);
      const { target, pointerId, pointerType } = event;
      const press: Press = {
        area: gestureArea(x, width),
        pointerId,
        pointerType,
        start: point,
        point,
        menu: openMenu ?? latest.current.holdMenu,
        onMenu: openMenu !== undefined,
        held: false,
      };
      // Until it's been held a moment it might be a tap
      press.holdTimer = setTimeout(() => {
        // Dragged off the video (over the action buttons, say), it still works the menu
        if (target.isConnected && !target.hasPointerCapture(pointerId)) {
          try { target.setPointerCapture(pointerId); } catch { /* It's been let go of since */ }
        }
        hold(press);
      }, holdDelay);
      pressRef.current = press;
    },
    onPointerMove: ({ event }) => {
      const point = { x: event.clientX, y: event.clientY };
      const press = pressRef.current;
      if (!press) {
        // A mouse over a menu left open
        restingMenu()?.highlight(point, { canClose: true });
        return;
      }
      if (event.pointerId !== press.pointerId) return;
      press.point = point;
      if (press.held) {
        press.menu.pointAt(point);
      } else if (press.onMenu) {
        if (press.menu.whatsAt(point) === "more") hold(press);
        // (Letting go on its X doesn't close it)
        else press.menu.highlight(point, { canClose: false });
      }
    },
    // Video.js stops click events on touch devices, so a tap is a pointerup before the press is held
    onPointerUp: () => {
      const press = pressRef.current;
      if (!press) return;
      pressRef.current = null;
      clearTimeout(press.holdTimer);
      const { menu } = press;
      if (press.held) menu.release();
      else if (!press.onMenu) tap(press.area);
      else if (menu.whatsAt(press.point) === "option") menu.release();
      // Slid off its options: that's thinking better of it, not pressing the X
      else menu.rest();
    },
    // Its release never comes: iOS cancels a touch that moves a little, taking it over to scroll, and if it's left
    // waiting it becomes a hold, opening the menu with nothing pressing it
    onPointerCancel: () => endPress(),
    // Captured pointers end with their release, which is handled first, so this is a press lost some other way
    onLostPointerCapture: () => endPress(),
    // The drag itself is followed by onPointerMove, but use-gesture is what stops it scrolling the feed
    onDrag: ({ canceled }) => {
      if (canceled) endPress();
    },
  };
  const config = {
    drag: {
      filterTaps: true,
      preventScroll: true,
      // A drag can be made with the keyboard but a gesture is about where on the video it is
      pointer: { keys: false },
    },
  };
  useGesture(handlers, { ...config, target: isIos ? iosTargetRef : videoRef });
  useGesture(handlers, { ...config, target: backdropRef });

  // A workaround for https://github.com/pmndrs/use-gesture/issues/593
  // Removed on unmount so listeners don't pile up as slides are virtualised in and out
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      Object.defineProperty(event, 'detail', { value: 0, writable: true });
    };
    window.addEventListener("click", handleClick, { capture: true });
    return () => window.removeEventListener("click", handleClick, { capture: true });
  }, []);

  // A finger swiping sideways on a menu left open is using it, but the browser would take a quick one over to scroll,
  // cancelling the press. Up or down still scrolls the feed.
  useEffect(() => {
    if (!isCurrentVideo) return;
    const handleTouchMove = (event: TouchEvent) => {
      const press = pressRef.current;
      if (!press?.onMenu || !event.cancelable) return;
      // (Its pointermove comes first, with where it is on the page, however that's turned)
      const { start, point } = press;
      const sideways = Math.abs(point.x - start.x) >= Math.abs(point.y - start.y);
      if (press.held || sideways) event.preventDefault();
    };
    const targets = [videoRef.current, iosTargetRef.current, backdropRef.current]
      .filter((element): element is HTMLVideoElement | HTMLDivElement => element !== null);
    targets.forEach((element: HTMLElement) => element.addEventListener("touchmove", handleTouchMove, { passive: false }));
    return () => targets.forEach((element: HTMLElement) => element.removeEventListener("touchmove", handleTouchMove));
  }, [isCurrentVideo]);

  // Scrolling the feed (e.g. a touch swipe) during a press means it wasn't a tap, and closes a menu left open
  useEffect(() => {
    const handleScroll = () => {
      if (pressRef.current && !pressRef.current.held) endPress();
      restingMenu()?.close();
    };
    window.addEventListener("scroll", handleScroll, { capture: true });
    return () => window.removeEventListener("scroll", handleScroll, { capture: true });
  }, []);

  // A press anywhere but the video (a button, the progress bar) closes a menu left open, as one on the video does
  useEffect(() => {
    if (!isCurrentVideo) return;
    const handlePointerDown = ({ target }: PointerEvent) => {
      const gestureTargets = [videoRef.current, iosTargetRef.current, backdropRef.current];
      if (gestureTargets.some((element) => element === target)) return;
      restingMenu()?.close();
    };
    window.addEventListener("pointerdown", handlePointerDown, { capture: true });
    return () => window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
  }, [isCurrentVideo]);

  // A context menu opened during a mouse press (e.g. Ctrl+click on macOS) takes its release, so the press ends there.
  // Not for touch, where a long press can open one and shouldn't cut a hold short.
  useEffect(() => {
    const handleContextMenu = () => {
      if (pressRef.current?.pointerType === "mouse") endPress();
    };
    window.addEventListener("contextmenu", handleContextMenu, { capture: true });
    return () => window.removeEventListener("contextmenu", handleContextMenu, { capture: true });
  }, []);

  // The window losing focus mid-press (an OS menu, switching apps) means its release may never come
  useEffect(() => {
    const handleBlur = () => endPress();
    window.addEventListener("blur", handleBlur);
    return () => window.removeEventListener("blur", handleBlur);
  }, []);

  // A press belongs to the slide it started on, as does its menu, which closes itself
  useEffect(() => {
    if (!isCurrentVideo) endPress({ closeMenu: false });
  }, [isCurrentVideo]);
  useEffect(() => () => clearTimeout(pressRef.current?.holdTimer), []);

  return {
    gestureTargetElement: isIos
      ? <div ref={iosTargetRef} className="text-selection-on-gesture-workaround" />
      : <div ref={backdropRef} className="gesture-backdrop" />,
  };
}

/**
 * Where a press at `offsetX`, `offsetY` on `target` (in its own coordinates) is across the player, and the player's
 * width. The video element is turned by `--video-rotation` and scaled by `--video-zoom` about its middle.
 */
function pressAcrossPlayer(target: HTMLElement, offsetX: number, offsetY: number): { x: number, width: number } {
  const width = target.clientWidth;
  const height = target.clientHeight;
  if (!(target instanceof HTMLVideoElement)) return { x: offsetX, width };
  const style = getComputedStyle(target);
  const zoom = parseFloat(style.getPropertyValue("--video-zoom")) || 1;
  const rotation = parseFloat(style.getPropertyValue("--video-rotation")) || 0;
  const angle = rotation * Math.PI / 180;
  // (A test's synthetic press may have no offsetY)
  const fromMiddle = { x: (offsetX - width / 2) * zoom, y: ((offsetY || 0) - height / 2) * zoom };
  // Turned clockwise on the screen (whose y points down)
  const turnedX = fromMiddle.x * Math.cos(angle) - fromMiddle.y * Math.sin(angle);
  // Turned sideways, the video's box is the player's height by its width
  const playerWidth = Math.round(Math.abs(Math.sin(angle))) ? height : width;
  return { x: playerWidth / 2 + turnedX, width: playerWidth };
}
