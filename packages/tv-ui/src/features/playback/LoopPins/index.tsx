import React, { useEffect, useRef, useState } from "react";
import cx from "classnames";
import { useLatest } from "react-use";
import TextUtils from "stash-ui/dist/src/utils/text";
import type { LoopRange } from "../../../shared/state/mediaItemState";
import { clamp } from "../../../shared/helpers";
import { rotateMovement } from "../../../base/viewport-rotation";
import { useResizeObserver } from "../../../shared/hooks/useResizeObserver";
import { useTvConfig } from "../../../config/tvConfig";
import Pin from "../../../shared/components/Pin";
import "./LoopPins.scss";

/** How close the pins can get, in seconds */
export const MIN_LOOP_SECONDS = 0.1;

/** How far apart the pins have to be to stand upright without covering each other: a pin's width, in px */
const UPRIGHT_GAP = 24;
/** How far each leans away from the other when they're in the same place, in degrees */
const MAX_LEAN = 25;

/**
 * Two pins on the progress bar for where a manual loop starts and ends, dragged to change it. The loop only changes
 * once a pin's let go of. One dragged into the other pushes it along. Rendered in Video.js's progress control.
 *
 * @see docs/video-player.md § "Looping part of a video"
 */
export function LoopPins({
  range,
  duration,
  onChange,
}: {
  range: LoopRange;
  duration: number;
  onChange: (range: LoopRange) => void;
}) {
  const [draft, setDraft] = useState<LoopRange | null>(null);
  // Read by a drag's next move, which can come before the last has rendered
  const draftRef = useRef<LoopRange | null>(null);
  const updateDraft = (newDraft: LoopRange | null) => {
    draftRef.current = newDraft;
    setDraft(newDraft);
  };
  const shown = draft ?? range;

  // The closer the pins are, the further they lean apart, or with a loop too short to see, one would hide the other
  const rangeRef = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState(0);
  useResizeObserver(
    () => rangeRef.current?.parentElement,
    () => setBarWidth(rangeRef.current?.parentElement?.offsetWidth ?? 0),
    { deps: [!duration] },
  );
  const gap = ((shown.end - shown.start) / duration) * barWidth;
  const lean = barWidth ? MAX_LEAN * clamp(0, 1 - gap / UPRIGHT_GAP, 1) : 0;
  const minLength = Math.min(MIN_LOOP_SECONDS, duration);

  const pinProps = (edge: keyof LoopRange) => ({
    edge,
    time: shown[edge],
    duration,
    lean: edge === "start" ? -lean : lean,
    // Anywhere on the bar, leaving room for the other pin
    min: edge === "start" ? 0 : minLength,
    max: edge === "start" ? duration - minLength : duration,
    onDrag: (time: number) => {
      const { start, end } = draftRef.current ?? range;
      updateDraft(
        edge === "start"
          ? { start: time, end: Math.max(end, time + minLength) }
          : { start: Math.min(start, time - minLength), end: time },
      );
    },
    onDragEnd: (cancelled: boolean) => {
      const dragged = draftRef.current;
      updateDraft(null);
      if (dragged && !cancelled) onChange(dragged);
    },
  });

  if (!duration) return null;
  return (
    <>
      <div
        ref={rangeRef}
        className="loop-pins-range"
        style={{
          left: `${(shown.start / duration) * 100}%`,
          width: `${((shown.end - shown.start) / duration) * 100}%`,
        }}
      />
      <LoopPin {...pinProps("start")} />
      <LoopPin {...pinProps("end")} />
    </>
  );
}

/** e.g. "1:05.3" */
function timestampWithTenths(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return `${TextUtils.secondsToTimestamp(Math.floor(tenths / 10))}.${tenths % 10}`;
}

function LoopPin(props: {
  edge: keyof LoopRange;
  time: number;
  duration: number;
  /** In degrees, clockwise */
  lean: number;
  min: number;
  max: number;
  onDrag: (time: number) => void;
  onDragEnd: (cancelled: boolean) => void;
}) {
  const { edge, time, duration, lean, min, max } = props;
  const pinRef = useRef<HTMLDivElement>(null);
  const latest = useLatest(props);
  const [dragging, setDragging] = useState(false);

  // Native listeners, as Video.js's and the timeline frames' on the progress control are: React's only run once an event
  // has got there, too late to stop a press on a pin from scrubbing
  useEffect(() => {
    const pin = pinRef.current;
    const bar = pin?.parentElement;
    if (!pin || !bar) return;
    let drag: { pointerId: number; x: number; y: number; from: number; moved: boolean } | null = null;

    const onPointerDown = (event: PointerEvent) => {
      event.stopPropagation();
      if (drag || event.button !== 0) return;
      drag = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        from: latest.current.time,
        moved: false,
      };
      pin.setPointerCapture(event.pointerId);
      setDragging(true);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (drag?.pointerId !== event.pointerId) return;
      const { duration, min, max, onDrag } = latest.current;
      const moved = rotateMovement(useTvConfig.getState().viewportRotation, {
        x: event.clientX - drag.x,
        y: event.clientY - drag.y,
      });
      if (!drag.moved && moved.x === 0) return;
      drag.moved = true;
      onDrag(clamp(min, drag.from + (moved.x / bar.offsetWidth) * duration, max));
    };
    const endDrag = (event: PointerEvent) => {
      if (drag?.pointerId !== event.pointerId) return;
      drag = null;
      setDragging(false);
      latest.current.onDragEnd(event.type !== "pointerup");
    };
    const stop = (event: Event) => event.stopPropagation();

    pin.addEventListener("pointerdown", onPointerDown);
    pin.addEventListener("pointermove", onPointerMove);
    pin.addEventListener("pointerup", endDrag);
    pin.addEventListener("pointercancel", endDrag);
    pin.addEventListener("lostpointercapture", endDrag);
    pin.addEventListener("mousedown", stop);
    pin.addEventListener("touchstart", stop, { passive: true });
    return () => {
      pin.removeEventListener("pointerdown", onPointerDown);
      pin.removeEventListener("pointermove", onPointerMove);
      pin.removeEventListener("pointerup", endDrag);
      pin.removeEventListener("pointercancel", endDrag);
      pin.removeEventListener("lostpointercapture", endDrag);
      pin.removeEventListener("mousedown", stop);
      pin.removeEventListener("touchstart", stop);
    };
  }, []);

  const label = timestampWithTenths(time);
  return (
    <div
      ref={pinRef}
      className={cx("LoopPin", edge, { dragging })}
      style={{ left: `${(time / duration) * 100}%`, "--lean": `${lean}deg` } as React.CSSProperties}
      role="slider"
      aria-label={edge === "start" ? "Loop start" : "Loop end"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={time}
      aria-valuetext={label}
    >
      <Pin pointing="down" />
      <span className="time">{label}</span>
    </div>
  );
}
