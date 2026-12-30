import React from "react";
import { ArrowCounterclockwise, Film } from "react-bootstrap-icons";
import Pin, { type PinProps } from "../../../shared/components/Pin";
import "./pins.scss";

type TimelinePinProps = Omit<PinProps, "pointing" | "children" | "className">;

/** Marks where the video was before it was moved with the frames open. @see docs/thumbnail-panels.md § "Pins on the progress bar" */
export const ReturnPin: React.FC<TimelinePinProps> = (props) => (
  <Pin {...props} pointing="down">
    <ArrowCounterclockwise />
  </Pin>
);

/** Marks where the frame being pointed at is. @see docs/thumbnail-panels.md § "Pins on the progress bar" */
export const HoveredFramePin: React.FC<TimelinePinProps> = (props) => (
  <Pin {...props} pointing="down" className="hovered-frame-pin">
    <Film />
  </Pin>
);
