import React, { useEffect, useRef, useState } from "react";
import cx from "classnames";
import { useLatest } from "react-use";
import TextUtils from "stash-ui/dist/src/utils/text";
import type { LoopRange } from "../../../hooks/useCustomLoop";
import { clamp } from "../../../helpers";
import { rotateMovement } from "../../../helpers/viewport-rotation";
import { useTvConfig } from "../../../store/tvConfig";
import "./LoopPins.scss";

/** The shortest loop the pins can be dragged to, in seconds */
export const MIN_LOOP_SECONDS = 1;

/**
 * Two pins on the progress bar for where a manual loop starts and ends, dragged to change it. The loop only changes
 * once a pin's let go of. Rendered in Video.js's progress control.
 *
 * @see docs/video-player.md § "Looping part of a video"
 */
export function LoopPins({ range, duration, onChange }: {
  range: LoopRange,
  duration: number,
  onChange: (range: LoopRange) => void,
}) {
  const [draft, setDraft] = useState<LoopRange | null>(null);
  const shown = draft ?? range;
  const minLength = Math.min(MIN_LOOP_SECONDS, range.end - range.start);

  const pinProps = (edge: keyof LoopRange) => ({
    edge,
    time: shown[edge],
    duration,
    min: edge === "start" ? 0 : range.start + minLength,
    max: edge === "start" ? range.end - minLength : duration,
    onDrag: (time: number) => setDraft({ ...range, [edge]: time }),
    onDragEnd: (time: number | null) => {
      setDraft(null);
      if (time !== null) onChange({ ...range, [edge]: time });
    },
  });

  if (!duration) return null;
  return <>
    <div
      className="loop-pins-range"
      style={{ left: `${(shown.start / duration) * 100}%`, width: `${((shown.end - shown.start) / duration) * 100}%` }}
    />
    <LoopPin {...pinProps("start")} />
    <LoopPin {...pinProps("end")} />
  </>;
}

function LoopPin(props: {
  edge: keyof LoopRange,
  time: number,
  duration: number,
  min: number,
  max: number,
  onDrag: (time: number) => void,
  /** Given where it was let go, or null if the drag was cancelled or didn't move it */
  onDragEnd: (time: number | null) => void,
}) {
  const { edge, time, duration, min, max } = props;
  const pinRef = useRef<HTMLDivElement>(null);
  const latest = useLatest(props);
  const [dragging, setDragging] = useState(false);

  // Native listeners, as Video.js's and the timeline frames' on the progress control are: React's only run once an event
  // has got there, too late to stop a press on a pin from scrubbing
  useEffect(() => {
    const pin = pinRef.current;
    const bar = pin?.parentElement;
    if (!pin || !bar) return;
    let drag: { pointerId: number, x: number, y: number, from: number, time: number | null } | null = null;

    const onPointerDown = (event: PointerEvent) => {
      event.stopPropagation();
      if (drag || event.button !== 0) return;
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, from: latest.current.time, time: null };
      pin.setPointerCapture(event.pointerId);
      setDragging(true);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (drag?.pointerId !== event.pointerId) return;
      const { duration, min, max, onDrag } = latest.current;
      const moved = rotateMovement(
        useTvConfig.getState().viewportRotation,
        { x: event.clientX - drag.x, y: event.clientY - drag.y },
      );
      if (drag.time === null && moved.x === 0) return;
      drag.time = clamp(min, drag.from + (moved.x / bar.offsetWidth) * duration, max);
      onDrag(drag.time);
    };
    const endDrag = (event: PointerEvent) => {
      if (drag?.pointerId !== event.pointerId) return;
      const { time } = drag;
      drag = null;
      setDragging(false);
      latest.current.onDragEnd(event.type === "pointerup" ? time : null);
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

  const label = TextUtils.secondsToTimestamp(time);
  return (
    <div
      ref={pinRef}
      className={cx("LoopPin", edge, { dragging })}
      style={{ left: `${(time / duration) * 100}%` }}
      role="slider"
      aria-label={edge === "start" ? "Loop start" : "Loop end"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={time}
      aria-valuetext={label}
    >
      <span className="time">{label}</span>
    </div>
  );
}
