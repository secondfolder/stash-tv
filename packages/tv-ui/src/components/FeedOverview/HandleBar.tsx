import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "react-bootstrap-icons";

/** How wide the bar is, and how far its middle swells out to with the pointer over it */
const BAR_WIDTH = 8
const SWELL_WIDTH = 22
/** How long the swell is, at most (all of a shorter bar), and how long its sides take to curve out from the bar */
const SWELL_LENGTH = 56
const SWELL_BLEND = 14
const CORNER_RADIUS = 4
/** How long it takes to swell out, or back */
const SWELL_DURATION = 160

/**
 * The outline of the bar, `height` long, with its middle swollen out by `amount` (0 to 1). In px from the screen's
 * edge (x, inwards) and the bar's top (y). The swell's sides are S-curves out of the bar, so it grows out of it.
 */
function barPath(height: number, amount: number) {
  const out = BAR_WIDTH + (SWELL_WIDTH - BAR_WIDTH) * amount;
  const radius = Math.min(CORNER_RADIUS, height / 2);
  const swell = Math.min(SWELL_LENGTH, height - 2 * radius);
  const top = (height - swell) / 2;
  const bottom = top + swell;
  const blend = Math.min(SWELL_BLEND, swell / 2);
  return [
    `M 0 0`,
    `H ${BAR_WIDTH - radius}`,
    `Q ${BAR_WIDTH} 0 ${BAR_WIDTH} ${radius}`,
    `V ${top}`,
    `C ${BAR_WIDTH} ${top + blend / 2} ${out} ${top + blend / 2} ${out} ${top + blend}`,
    `V ${bottom - blend}`,
    `C ${out} ${bottom - blend / 2} ${BAR_WIDTH} ${bottom - blend / 2} ${BAR_WIDTH} ${bottom}`,
    `V ${height - radius}`,
    `Q ${BAR_WIDTH} ${height} ${BAR_WIDTH - radius} ${height}`,
    `H 0`,
    `Z`,
  ].join(" ");
}

/**
 * The feed overview's handle as it's drawn while the panel's closed: a bar on the screen's edge whose middle swells out
 * with the pointer over it, revealing a chevron pointing into the screen, to show it opens something.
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
    <span className="handle-bar-shape" data-swell={amount.toFixed(2)} aria-hidden>
      <svg className="handle-bar-outline" width={SWELL_WIDTH} height={height} viewBox={`0 0 ${SWELL_WIDTH} ${height}`} style={edge === "right" ? { transform: "scaleX(-1)" } : undefined}>
        <path d={barPath(height, amount)} style={{ "--swell": amount } as React.CSSProperties} />
      </svg>
      <Chevron className="handle-chevron" style={{ opacity: amount, [edge]: (BAR_WIDTH + (SWELL_WIDTH - BAR_WIDTH) * amount) / 2 - 7 }} />
    </span>
  );
};

export default HandleBar;
