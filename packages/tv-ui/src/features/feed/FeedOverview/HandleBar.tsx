import React from "react";
import { ChevronLeft, ChevronRight, GripHorizontal } from "react-bootstrap-icons";
import EdgeTab from "../../../shared/components/EdgeTab";
import { useEasedValue } from "../../../shared/hooks/useEasedValue";

/** How wide the bar is, and how far its middle swells out to with the pointer over it */
const BAR_WIDTH = 8;
const SWELL_WIDTH = 22;
/** How long the swell is, at most (all of a shorter bar): room for a grip above the chevron */
const SWELL_LENGTH = 80;
/** How long it takes to swell out, or back */
const SWELL_DURATION = 160;

/**
 * The feed overview's handle as it's drawn while the panel's closed: a bar on the screen's edge whose middle swells out
 * with the pointer over it, revealing a grip, to show it can be dragged, above a chevron pointing into the screen, to
 * show it opens something.
 *
 * @see docs/thumbnail-panels.md § "The handle"
 */
const HandleBar: React.FC<{ height: number; edge: "left" | "right"; swollen: boolean }> = ({
  height,
  edge,
  swollen,
}) => {
  const amount = useEasedValue(swollen, SWELL_DURATION);

  const Chevron = edge === "right" ? ChevronLeft : ChevronRight;
  return (
    <EdgeTab
      className="handle-bar-shape"
      data-swell={amount.toFixed(2)}
      edge={edge}
      length={height}
      baseWidth={BAR_WIDTH}
      swellWidth={BAR_WIDTH + (SWELL_WIDTH - BAR_WIDTH) * amount}
      swellLength={SWELL_LENGTH}
      style={{ "--swell": amount } as React.CSSProperties}
    >
      <span className="handle-swell-content" style={{ opacity: amount }}>
        <GripHorizontal className="handle-grip" />
        <Chevron className="handle-chevron" />
      </span>
    </EdgeTab>
  );
};

export default HandleBar;
