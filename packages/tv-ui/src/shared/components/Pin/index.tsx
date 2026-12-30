import React from "react";
import cx from "classnames";
import "./Pin.scss";

export type PinProps = {
  /** Which way its point is: towards the bar it marks a place on */
  pointing: "left" | "right" | "down";
  /** Whether it's shown. Hidden, it fades out where it is and takes no presses */
  shown?: boolean;
  /** What pressing it does. Without it, it only points: it takes no presses, and isn't read out */
  onClick?: () => void;
  /** What pressing it does, said by its tooltip */
  title?: string;
  "aria-label"?: string;
  /** The icon in its head, upright whichever way it points */
  children?: React.ReactNode;
  className?: string;
  /**
   * Its place: its point's, along the bar (`top` pointing sideways, `left` pointing down), and that of the side its
   * point's on, across it (`left`, `right` or `bottom`)
   */
  style?: React.CSSProperties;
  "data-testid"?: string;
};

/**
 * A map pin marking a place on a bar (a scroll bar, the progress bar): a round head holding an icon, tapering to a point
 * on the bar. Not to be confused with a scene's markers.
 *
 * @see docs/thumbnail-panels.md § "Pins"
 */
const Pin: React.FC<PinProps> = ({ pointing, shown = true, onClick, title, children, className, style, ...props }) => {
  const contents = (
    <>
      <svg className="pin-shape" viewBox="0 0 24 36" aria-hidden>
        <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24C24 5.4 18.6 0 12 0z" />
      </svg>
      <span className="pin-icon" aria-hidden>
        {children}
      </span>
    </>
  );
  const classes = cx("Pin", `pointing-${pointing}`, { shown }, className);
  if (!onClick) {
    return (
      <span className={classes} style={style} data-testid={props["data-testid"]} aria-hidden>
        {contents}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      style={style}
      title={title}
      aria-hidden={!shown}
      tabIndex={shown ? undefined : -1}
      onClick={onClick}
      {...props}
    >
      {contents}
    </button>
  );
};

export default Pin;
