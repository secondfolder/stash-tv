import { useEffect } from "react";
import { updateReadOnlyProps } from "../helpers";
import { useFirstMountState } from "react-use";
import cx from "classnames";
import "./useViewportRotate.css";
import { propertyRemap } from "../helpers/propertyRemap";
import {
  isSideways,
  rotateMovement,
  rotatePoint,
  rotateRect,
  type Point,
  type Rotation,
} from "../../base/viewport-rotation";

// Exactly like useEffect but the first run happens synchronously on first render
function useEffectKeen(effect: () => void | (() => void), deps: React.DependencyList) {
  const isFirstMount = useFirstMountState();
  const firstRunResult = isFirstMount ? effect() : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: they're the caller's
  useEffect(() => {
    if (isFirstMount) {
      return firstRunResult;
    } else {
      return effect();
    }
  }, [...deps]);
}

/**
 * Where the page is shown on the screen when it doesn't fill it: scaled down, and its middle moved from the screen's by
 * `x` and `y` (px, along the turned page's own axes). `hidden` fades it out.
 */
export type PageFrame = { scale: number; x: number; y: number; hidden?: boolean };

/** How long the page takes to move to a new frame */
export const PAGE_FRAME_TRANSITION_MS = 200;

const getScreenRect = Element.prototype.getBoundingClientRect;

/** The page's box on the screen, and how much it's scaled by. Measured, so it's right part way through a transition */
function measurePage(sideways: boolean) {
  const root = document.documentElement;
  const rect = getScreenRect.call(root);
  const size = sideways ? { width: rect.height, height: rect.width } : { width: rect.width, height: rect.height };
  return { rect, size, scale: size.width / root.offsetWidth || 1 };
}

const TEXT_FIELDS = "input, textarea, [contenteditable]";

/**
 * How much taller than the viewport a turned page is, to fill the screen behind the status bar too (px)
 *
 * @see docs/state-and-config.md § "Behind the status bar"
 */
const turnedStatusBarRoom = () =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--turned-status-bar-room")) || 0;

/** Scrolls the window to where a turned page fills the screen: only what's scrolled off shows behind the status bar */
function scrollWindowToPage() {
  const top = turnedStatusBarRoom();
  if (window.scrollX || Math.abs(window.scrollY - top) >= 1) window.scrollTo(0, top);
}

/**
 * Turns the whole page by `rotation` (degrees clockwise), making everything that measures the page or where a pointer
 * is see it as if the screen itself were turned: the window's and root element's sizes (swapped for a quarter turn),
 * pointer and touch positions, and `getBoundingClientRect()`.
 *
 * Given a `frame`, it's shown there on the screen too, scaled down, for the guide to go around.
 *
 * @see docs/state-and-config.md § "Viewport rotation"
 * @see docs/guide.md § "Scaling the app"
 */
export function useViewportRotate(rotation: Rotation, frame: PageFrame | null = null) {
  const isFirstMount = useFirstMountState();
  // Scaled down, even an unturned page is a fixed box whose body scrolls
  const scaled = frame !== null;
  const rotationEnabled = rotation !== 0 || scaled;
  // Only a quarter turn swaps the page's width and height
  const sideways = isSideways(rotation);

  // <html /> is outside of React's control so we have to set the class manually
  document.documentElement.className = cx({
    "viewport-rotated": rotationEnabled,
    "viewport-sideways": sideways,
    [`viewport-rotated-${rotation}`]: rotationEnabled,
    "viewport-scaled": scaled,
    "viewport-app-hidden": !!frame?.hidden,
  });
  const { style } = document.documentElement;
  style.setProperty("--page-scale", String(frame?.scale ?? 1));
  style.setProperty("--page-offset-x", `${frame?.x ?? 0}px`);
  style.setProperty("--page-offset-y", `${frame?.y ?? 0}px`);
  style.setProperty("--page-radius", frame && frame.scale < 1 ? "20px" : "0px");
  style.setProperty("--page-transition-duration", `${PAGE_FRAME_TRANSITION_MS}ms`);

  // biome-ignore lint/correctness/useExhaustiveDependencies: for every turn or change of scale, not only the first
  useEffect(() => {
    if (!rotationEnabled) return;
    // Chrome seems to scroll the window down a bit when applying the rotation transform, probably to try and keep the
    // same content visible
    scrollWindowToPage();
    // While it's scaled down, focusing something can scroll the window towards what's off the page's side (the closed
    // settings drawer), though it's hidden and can't be scrolled to by hand. Behind the status bar, Safari can scroll it
    // back to the top as the app loads. The feed scrolls in <body>, not the window
    const scrollBack = () => {
      if (scaled || (turnedStatusBarRoom() && !document.activeElement?.matches(TEXT_FIELDS))) scrollWindowToPage();
    };
    window.addEventListener("scroll", scrollBack);
    // The status bar goes as the phone's turned on its side, and comes back
    window.addEventListener("resize", scrollBack);

    // iOS scrolls the window to keep a field above the keyboard, so it's left there until the field's done with. Nothing
    // else: scrolling as a press moves the focus would move what's pressed out from under it
    const onFocusOut = (event: FocusEvent) => {
      if ((event.target as Element).matches(TEXT_FIELDS)) scrollBack();
    };
    window.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("resize", scrollBack);
      window.removeEventListener("scroll", scrollBack);
      window.removeEventListener("focusout", onFocusOut);
    };
  }, [rotation, scaled]);

  usePropertyRemap(window, {
    innerWidth: "innerHeight",
    innerHeight: "innerWidth",
  });

  usePropertyRemap(
    document.documentElement,
    {
      clientWidth: "clientHeight",
      clientHeight: "clientWidth",
      scrollWidth: "clientHeight",
      scrollHeight: "clientWidth",
    },
    Element.prototype,
  );

  // Popper places poppers from <html>'s scroll size once it's positioned, as it is here. That's wider than the page with
  // anything off its side (the closed settings drawer), which put them that much too far left. The remap above does the
  // same for a quarter turn
  useEffectKeen(() => {
    if (!rotationEnabled || sideways) return;
    return propertyRemap(
      document.documentElement,
      { scrollWidth: "clientWidth", scrollHeight: "clientHeight" },
      Element.prototype,
    );
  }, [rotationEnabled, sideways]);

  usePropertyRemap(
    document.body,
    {
      clientWidth: "clientHeight",
      clientHeight: "clientWidth",
    },
    Element.prototype,
  );

  usePropertyRemap(
    window.visualViewport,
    {
      width: "height",
      height: "width",
    },
    // (Some browsers have none, nor its class)
    window.visualViewport ? VisualViewport.prototype : null,
  );

  /** Where a point on the screen is on the page */
  const toPage = (point: Point): Point => {
    const { rect, size, scale } = measurePage(sideways);
    const { x, y } = rotatePoint(rotation, { x: point.x - rect.x, y: point.y - rect.y }, size);
    return { x: x / scale, y: y / scale };
  };

  // Remap mouse events
  useEffectKeen(() => {
    if (!rotationEnabled) return;

    function remapMouseEventForRotation(event: MouseEvent) {
      const { x: effectiveClientX, y: effectiveClientY } = toPage({ x: event.clientX, y: event.clientY });
      const { x: effectiveMovementX, y: effectiveMovementY } = rotateMovement(rotation, {
        x: event.movementX / measurePage(sideways).scale,
        y: event.movementY / measurePage(sideways).scale,
      });

      updateReadOnlyProps(event, {
        clientX: effectiveClientX,
        clientY: effectiveClientY,
        movementX: effectiveMovementX,
        movementY: effectiveMovementY,
        x: effectiveClientX,
        y: effectiveClientY,
        pageX: effectiveClientX,
        pageY: effectiveClientY,
      });
    }

    window.addEventListener("pointerdown", remapMouseEventForRotation, { capture: true });
    window.addEventListener("pointermove", remapMouseEventForRotation, { capture: true });
    window.addEventListener("pointerup", remapMouseEventForRotation, { capture: true });
    window.addEventListener("mousedown", remapMouseEventForRotation, { capture: true });
    window.addEventListener("mousemove", remapMouseEventForRotation, { capture: true });
    window.addEventListener("mouseup", remapMouseEventForRotation, { capture: true });
    window.addEventListener("click", remapMouseEventForRotation, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", remapMouseEventForRotation, { capture: true });
      window.removeEventListener("pointermove", remapMouseEventForRotation, { capture: true });
      window.removeEventListener("pointerup", remapMouseEventForRotation, { capture: true });
      window.removeEventListener("mousedown", remapMouseEventForRotation, { capture: true });
      window.removeEventListener("mousemove", remapMouseEventForRotation, { capture: true });
      window.removeEventListener("mouseup", remapMouseEventForRotation, { capture: true });
      window.removeEventListener("click", remapMouseEventForRotation, { capture: true });
    };
  }, [rotation, scaled]);

  // Remap touch events
  useEffectKeen(() => {
    if (!rotationEnabled) return;

    function remapTouchEventForRotation(event: TouchEvent) {
      function remapTouch(touch: Touch) {
        const { x: effectiveClientX, y: effectiveClientY } = toPage({ x: touch.clientX, y: touch.clientY });
        return new Touch({
          ...("altitudeAngle" in touch && typeof touch.altitudeAngle === "number"
            ? { altitudeAngle: touch.altitudeAngle }
            : {}),
          ...("azimuthAngle" in touch && typeof touch.azimuthAngle === "number"
            ? { azimuthAngle: touch.azimuthAngle }
            : {}),
          clientX: effectiveClientX,
          clientY: effectiveClientY,
          force: touch.force,
          identifier: touch.identifier,
          pageX: effectiveClientX,
          pageY: effectiveClientY,
          radiusX: touch.radiusX,
          radiusY: touch.radiusY,
          rotationAngle: touch.rotationAngle,
          screenX: effectiveClientX,
          screenY: effectiveClientY,
          target: touch.target,
          ...("touchType" in touch ? { touchType: touch.touchType as TouchType } : {}),
        });
      }

      if ("pageX" in event && typeof event.pageX === "number" && "pageY" in event && typeof event.pageY === "number") {
        const { x: effectivePageX, y: effectivePageY } = toPage({ x: event.pageX, y: event.pageY });

        updateReadOnlyProps(event, {
          pageX: effectivePageX,
          pageY: effectivePageY,
        });
      }

      // We don't want to create a new touch event since doing so would loose it's trusted status. But there doesn't
      // appear we have to create new Touch objects for our changes to stick and we can't update or directly create a
      // new TouchList. We can however create a TouchList indirectly by creating a new TouchEvent and copying
      // out it's TouchList properties.
      const newTouchEvent = new TouchEvent("touchstart", {
        touches: Array.from(event.touches).map(remapTouch),
        targetTouches: Array.from(event.targetTouches).map(remapTouch),
        changedTouches: Array.from(event.changedTouches).map(remapTouch),
      });

      updateReadOnlyProps(event, {
        touches: newTouchEvent.touches,
        changedTouches: newTouchEvent.changedTouches,
        targetTouches: newTouchEvent.targetTouches,
      });
    }

    window.addEventListener("touchstart", remapTouchEventForRotation, { capture: true });
    window.addEventListener("touchmove", remapTouchEventForRotation, { capture: true });
    window.addEventListener("touchend", remapTouchEventForRotation, { capture: true });
    return () => {
      window.removeEventListener("touchstart", remapTouchEventForRotation, { capture: true });
      window.removeEventListener("touchmove", remapTouchEventForRotation, { capture: true });
      window.removeEventListener("touchend", remapTouchEventForRotation, { capture: true });
    };
  }, [rotation, scaled]);

  // Remap getBoundingClientRect()
  useEffectKeen(() => {
    if (!rotationEnabled) return;

    const originalGetBoundingClientRectFunc = Element.prototype.getBoundingClientRect;

    Element.prototype.getBoundingClientRect = function (...args) {
      // It seems like getBoundingClientRect knows an element has been rotated and so will measure the dimensions of the
      // rotated element. That means for a quarter turn width becomes height and vice versa. The x and y coordinates are
      // now measured from the same viewport edges but to the new closest edges on the element.
      const { rect: viewportRect, scale } = measurePage(sideways);
      const elementRect = originalGetBoundingClientRectFunc.apply(this, args);
      const { x, y, width, height } = rotateRect(rotation, viewportRect, elementRect);
      return new DOMRect(x / scale, y / scale, width / scale, height / scale);
    };

    return () => {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRectFunc;
    };
  }, [rotation, scaled]);

  function usePropertyRemap<ObjectToModify extends object, ParentObject extends ObjectToModify>(
    parentObject: ParentObject | null,
    propertyMap: Partial<
      Record<keyof ObjectToModify, keyof ObjectToModify | (() => ObjectToModify[keyof ObjectToModify])>
    >,
    objectToModify: ObjectToModify | null = parentObject,
  ) {
    useEffectKeen(() => {
      if (!sideways || !parentObject || !objectToModify) return;

      return propertyRemap(parentObject, propertyMap, objectToModify);
    }, [sideways]);
  }

  // Trigger a resize event when the rotation changes to force re-layout. Deliberately run after all the other
  // effects above have run.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a turn or change of scale is what the resize event is for
  useEffect(() => {
    if (isFirstMount) return;
    window.dispatchEvent(new Event("resize"));
  }, [rotation, scaled]);
}

/** The scale the page is shown at, or on its way to: 1, but for in the guide */
export const getPageScale = () => parseFloat(document.documentElement.style.getPropertyValue("--page-scale")) || 1;
