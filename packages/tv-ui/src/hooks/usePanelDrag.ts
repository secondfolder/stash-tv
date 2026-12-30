import { useCallback, useRef, useState } from "react";
import type { usePanelPull } from "./usePanelPull";
import type { PanelLines } from "../helpers/thumbnail-panel";

/** How far a press must move before it counts as a drag, and which way */
const DRAG_THRESHOLD = 5;

type PointerEvent = React.PointerEvent<HTMLElement>;

type PanelDragHandlersOptions = {
  /**
   * For something small, which a quick drag leaves before it's decided which way it's going: keeps the pointer from the
   * start. The panel itself waits, so a tap on a thumbnail is still the thumbnail's.
   */
  captureAtOnce?: boolean;
  /** What a press that doesn't move does */
  onTap?: () => void;
  /** What a drag across the way the panel's pulled does. Without it, it's left to scroll the panel */
  across?: {
    onPress(event: PointerEvent): void;
    onMove(event: PointerEvent): void;
    onEnd(event: PointerEvent, cancelled: boolean): void;
  };
};

type Drag = {
  pointerId: number;
  x: number;
  y: number;
  /** How far out the panel was when the pull started, or undefined if it isn't one (yet) */
  pulledFrom?: number;
  mode: "undecided" | "pull" | "across";
  onTap?: () => void;
};

/**
 * Pulling a thumbnail panel in or out by pressing something and dragging it: the panel itself, its tab, its header or
 * its handle. Once a press has moved far enough, which way it went decides whether it's a pull or a drag across.
 *
 * ⚠️ A press on its own leaves the panel to finish settling: only a pull stops it, wherever it's got to by then.
 *
 * @see docs/thumbnail-panels.md § "Levels"
 */
export function usePanelDrag({
  panel: { extentRef, startPull, pull, endPull },
  axis,
  extentAfter,
  onLetGo,
  stopPropagation = false,
}: {
  panel: Pick<ReturnType<typeof usePanelPull>, "extentRef" | "startPull" | "pull" | "endPull">;
  /** The way the panel's pulled in and out */
  axis: "x" | "y";
  /** How far out the panel would be, unheld, pulled from `from` with the pointer having moved `moved` px along the axis */
  extentAfter: (from: number, moved: number) => number;
  /** A pull's been let go, nearest the level with this many lines */
  onLetGo: (lines: PanelLines) => void;
  /** Keep presses from what's around the panel */
  stopPropagation?: boolean;
}) {
  const dragRef = useRef<Drag>();
  const [dragging, setDragging] = useState(false);
  const lastDragEndRef = useRef(Number.NEGATIVE_INFINITY);

  const endDrag = (event: PointerEvent, cancelled: boolean, { across }: PanelDragHandlersOptions) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    dragRef.current = undefined;
    if (drag.mode === "undecided") {
      if (!cancelled) drag.onTap?.();
      return;
    }
    setDragging(false);
    lastDragEndRef.current = performance.now();
    if (drag.mode === "pull") onLetGo(endPull(cancelled).lines);
    else across?.onEnd(event, cancelled);
  };

  /** What to put on something the panel can be dragged by */
  const dragHandlers = (options: PanelDragHandlersOptions = {}) => ({
    onPointerDown(event: PointerEvent) {
      if (event.pointerType !== "touch" && event.button !== 0) return;
      if (stopPropagation) event.stopPropagation();
      if (options.captureAtOnce) event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        mode: "undecided",
        onTap: options.onTap,
      };
      options.across?.onPress(event);
    },
    onPointerMove(event: PointerEvent) {
      const drag = dragRef.current;
      if (drag?.pointerId !== event.pointerId) return;
      const moved = { x: event.clientX - drag.x, y: event.clientY - drag.y };
      if (drag.mode === "undecided") {
        if (Math.hypot(moved.x, moved.y) < DRAG_THRESHOLD) return;
        const alongAxis = axis === "x" ? Math.abs(moved.x) > Math.abs(moved.y) : Math.abs(moved.y) >= Math.abs(moved.x);
        if (!alongAxis && !options.across) {
          dragRef.current = undefined;
          return;
        }
        drag.mode = alongAxis ? "pull" : "across";
        // Keep the pointer once it's ours, so the drag carries on wherever it goes
        if (!event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        if (alongAxis) {
          drag.pulledFrom = extentRef.current;
          startPull();
        }
      }
      if (drag.pulledFrom !== undefined) pull(extentAfter(drag.pulledFrom, moved[axis]));
      else options.across?.onMove(event);
    },
    onPointerUp: (event: PointerEvent) => endDrag(event, false, options),
    onPointerCancel: (event: PointerEvent) => endDrag(event, true, options),
  });

  /** Whether a drag's only just ended, for ignoring the click that comes with letting go on whatever's under it */
  const justDragged = useCallback(() => performance.now() - lastDragEndRef.current < 100, []);

  return {
    dragHandlers,
    /**
     * Whether it's being dragged. Keep the panel while it is, even pulled right closed: gone, it would never hear the
     * pointer let go
     */
    dragging,
    justDragged,
  };
}
