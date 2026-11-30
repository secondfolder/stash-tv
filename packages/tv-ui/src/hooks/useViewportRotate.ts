import { useEffect } from "react";
import { updateReadOnlyProps } from "../helpers";
import { useFirstMountState } from "react-use";
import cx from "classnames";
import "./useViewportRotate.css";
import { propertyRemap } from "../helpers/propertyRemap";
import { isSideways, rotateMovement, rotatePoint, rotateRect, type Rotation } from "../helpers/viewport-rotation";

// Exactly like useEffect but the first run happens synchronously on first render
function useEffectKeen(effect: () => void | (() => void), deps: React.DependencyList) {
  const isFirstMount = useFirstMountState();
  const firstRunResult = isFirstMount ? effect() : undefined;
  useEffect(() => {
    if (isFirstMount) {
      return firstRunResult;
    } else {
      return effect();
    }
  }, deps);
}

/**
 * Turns the whole page by `rotation` (degrees clockwise), making everything that measures the page or where a pointer
 * is see it as if the screen itself were turned: the window's and root element's sizes (swapped for a quarter turn),
 * pointer and touch positions, and `getBoundingClientRect()`.
 *
 * @see docs/state-and-config.md § "Viewport rotation"
 */
export function useViewportRotate(rotation: Rotation) {
  const isFirstMount = useFirstMountState();
  const rotationEnabled = rotation !== 0;
  // Only a quarter turn swaps the page's width and height
  const sideways = isSideways(rotation);

  // <html /> is outside of React's control so we have to set the class manually
  document.documentElement.className = cx({
    "viewport-rotated": rotationEnabled,
    "viewport-sideways": sideways,
    [`viewport-rotated-${rotation}`]: rotationEnabled,
  });

  useEffect(() => {
    /*
    * Chrome seems to scroll the window element down a bit when applying the rotation transform,
    * probably to try and keep the same content visible. This messes up our positioning however
    * so we manually scroll back to the top when enabling rotation.
    */
    if (rotationEnabled) window.scrollTo(0,0);
  }, [rotation]);

  usePropertyRemap(
    window,
    {
      innerWidth: 'innerHeight',
      innerHeight: 'innerWidth'
    }
  );

  usePropertyRemap(
    document.documentElement,
    {
      clientWidth: 'clientHeight',
      clientHeight: 'clientWidth',
      scrollWidth: 'clientHeight',
      scrollHeight: 'clientWidth',
    },
    Element.prototype
  );

  usePropertyRemap(
    document.body,
    {
      clientWidth: 'clientHeight',
      clientHeight: 'clientWidth'
    },
    Element.prototype
  );

  window.visualViewport && usePropertyRemap(
    window.visualViewport,
    {
      width: 'height',
      height: 'width'
    },
    VisualViewport.prototype
  );

  // The page's size as it's laid out (before it's turned). The window's are remapped to it while it's sideways.
  const pageSize = () => ({ width: window.innerWidth, height: window.innerHeight })

  // Remap mouse events
  useEffectKeen(() => {
    if (!rotationEnabled) return;

    function remapMouseEventForRotation(event: MouseEvent) {
      const { x: effectiveClientX, y: effectiveClientY } = rotatePoint(rotation, { x: event.clientX, y: event.clientY }, pageSize())
      const { x: effectiveMovementX, y: effectiveMovementY } = rotateMovement(rotation, { x: event.movementX, y: event.movementY })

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
    }
  }, [rotation])

  // Remap touch events
  useEffectKeen(() => {
    if (!rotationEnabled) return;

    function remapTouchEventForRotation(event: TouchEvent) {
      function remapTouch(touch: Touch) {
        const { x: effectiveClientX, y: effectiveClientY } = rotatePoint(rotation, { x: touch.clientX, y: touch.clientY }, pageSize())
        return new Touch({
          ...('altitudeAngle' in touch && typeof touch.altitudeAngle === 'number' ? { altitudeAngle: touch.altitudeAngle } : {}),
          ...('azimuthAngle' in touch && typeof touch.azimuthAngle === 'number' ? { azimuthAngle: touch.azimuthAngle } : {}),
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
          ...('touchType' in touch ? { touchType: touch.touchType as TouchType } : {}),
        })
      }

      if ('pageX' in event && typeof event.pageX === 'number' && 'pageY' in event && typeof event.pageY === 'number') {
        const { x: effectivePageX, y: effectivePageY } = rotatePoint(rotation, { x: event.pageX, y: event.pageY }, pageSize())

        updateReadOnlyProps(event, {
          pageX: effectivePageX,
          pageY: effectivePageY,
        })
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
      })
    }

    window.addEventListener("touchstart", remapTouchEventForRotation, { capture: true });
    window.addEventListener("touchmove", remapTouchEventForRotation, { capture: true });
    window.addEventListener("touchend", remapTouchEventForRotation, { capture: true });
    return () => {
      window.removeEventListener("touchstart", remapTouchEventForRotation, { capture: true });
      window.removeEventListener("touchmove", remapTouchEventForRotation, { capture: true });
      window.removeEventListener("touchend", remapTouchEventForRotation, { capture: true });
    }
  }, [rotation])

  // Remap getBoundingClientRect()
  useEffectKeen(() => {
    if (!rotationEnabled) return;

    const originalGetBoundingClientRectFunc = Element.prototype.getBoundingClientRect;

    Element.prototype.getBoundingClientRect = function(...args) {
      // It seems like getBoundingClientRect knows an element has been rotated and so will measure the dimensions of the
      // rotated element. That means for a quarter turn width becomes height and vice versa. The x and y coordinates are
      // now measured from the same viewport edges but to the new closest edges on the element.
      const viewportRect = originalGetBoundingClientRectFunc.apply(document.documentElement, args);
      const elementRect = originalGetBoundingClientRectFunc.apply(this, args);
      const { x, y, width, height } = rotateRect(rotation, viewportRect, elementRect);
      return new DOMRect(x, y, width, height);
    };

    return () => {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRectFunc;
    }
  }, [rotation])

  function usePropertyRemap<ObjectToModify extends object, ParentObject extends ObjectToModify>(
    parentObject: ParentObject,
    propertyMap: Partial<Record<keyof ObjectToModify, keyof ObjectToModify | (() => ObjectToModify[keyof ObjectToModify])>>,
    objectToModify: ObjectToModify = parentObject
  ) {
    useEffectKeen(() => {
      if (!sideways) return;

      return propertyRemap(
        parentObject,
        propertyMap,
        objectToModify,
      );
    }, [sideways])
  }

  // Trigger a resize event when the rotation changes to force re-layout. Deliberately run after all the other
  // effects above have run.
  useEffect(() => {
    if (isFirstMount) return;
    window.dispatchEvent(new Event("resize"));
  }, [rotation])
}
