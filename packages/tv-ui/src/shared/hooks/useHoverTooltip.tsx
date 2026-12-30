import React, { useEffect, useId, useRef, useState } from "react";
import { Overlay, Tooltip } from "react-bootstrap";
import "./useHoverTooltip.css";

/** How long a mouse or pen must rest on something before its tooltip shows */
export const HOVER_TOOLTIP_DELAY = 500;

/**
 * A tooltip saying what something is, shown once a mouse or pen has rested on it for `HOVER_TOOLTIP_DELAY`. Pass `ref`
 * to the element and render `tooltip` anywhere. Touch never shows it, since a tap's emulated hover would leave it stuck
 * open. A pen that can't hover (one on a touch screen) only enters as it touches down, which hides it again. Pressing the element hides it until the mouse leaves and comes back, so it's not in the way of whatever
 * the press opens. `shown` says whether it's showing, e.g. to hide what it covers.
 *
 * @see docs/action-buttons.md § "Tooltips"
 */
export function useHoverTooltip({
  content,
  placement,
  disabled = false,
}: {
  content: React.ReactNode;
  placement: "left" | "right" | "top" | "bottom";
  /** Hides it, e.g. while the UI it's for is hidden */
  disabled?: boolean;
}) {
  const id = `hover-tooltip-${useId()}`;
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!target) return;
    const hide = () => {
      clearTimeout(timer.current);
      setHovered(false);
    };
    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setHovered(true), HOVER_TOOLTIP_DELAY);
    };
    target.addEventListener("pointerenter", onPointerEnter);
    target.addEventListener("pointerleave", hide);
    target.addEventListener("pointerdown", hide);
    return () => {
      hide();
      target.removeEventListener("pointerenter", onPointerEnter);
      target.removeEventListener("pointerleave", hide);
      target.removeEventListener("pointerdown", hide);
    };
  }, [target]);

  const shown = hovered && !disabled && !!target;

  const tooltip = (
    <Overlay target={target} show={shown} placement={placement}>
      <Tooltip id={id} className="HoverTooltip">
        {content}
      </Tooltip>
    </Overlay>
  );

  return { ref: setTarget, tooltip, shown };
}
