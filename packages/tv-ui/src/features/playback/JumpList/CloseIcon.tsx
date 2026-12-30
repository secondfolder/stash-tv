import React from "react";
import "./CloseIcon.scss";

/** The X in a circle that closes a list left open over the video. It's bolder in a `selected` row, or hovered over */
export const CloseIcon = () => (
  <svg className="CloseIcon" width="38" height="38" viewBox="-23 -23 46 46" role="img" aria-label="Close">
    <circle r="22" />
    <path d="M-7 -7l14 14M7 -7l-14 14" />
  </svg>
);
