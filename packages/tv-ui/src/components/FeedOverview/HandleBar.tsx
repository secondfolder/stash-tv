import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, GripHorizontal } from "react-bootstrap-icons";
import EdgeTab from "../EdgeTab";

/** How wide the bar is, and how far its middle swells out to with the pointer over it */
const BAR_WIDTH = 8
const SWELL_WIDTH = 22
/** How long the swell is, at most (all of a shorter bar): room for a grip above the chevron */
const SWELL_LENGTH = 80
/** How long it takes to swell out, or back */
const SWELL_DURATION = 160

/**
 * The feed overview's handle as it's drawn while the panel's closed: a bar on the screen's edge whose middle swells out
 * with the pointer over it, revealing a grip, to show it can be dragged, above a chevron pointing into the screen, to
 * show it opens something.
 *
 * @see docs/thumbnail-panels.md § "The handle"
 */
const HandleBar: React.FC<{ height: number, edge: "left" | "right", swollen: boolean }> = ({ height, edge, swollen }) => {
  const [amount, setAmount] = useState(0);
  const amountRef = useRef(0);
  amountRef.current = amount;
  useEffect(() => {
    const target = swollen ? 1 : 0;
    const from = amountRef.current;
    if (from === target) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setAmount(target);
      return;
    }
    const start = performance.now();
    const duration = SWELL_DURATION * Math.abs(target - from);
    let frame: number;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setAmount(from + (target - from) * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [swollen]);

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
