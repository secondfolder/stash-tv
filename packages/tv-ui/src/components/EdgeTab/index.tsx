import React from "react";
import cx from "classnames";
import "./EdgeTab.scss";

/** The rounding of the strip's ends */
const CORNER_RADIUS = 4

export type EdgeTabShape = {
  /** How long it is, along the edge */
  length: number
  /** How wide the strip along the whole edge is: 0 for none, the swell alone */
  baseWidth: number
  /** How far the swell comes out from the edge */
  swellWidth: number
  /** How long the swell is along the edge, its curved sides included, centred */
  swellLength: number
  /**
   * How long each of the swell's sides takes to curve out, along the edge. As long as the swell comes out, by default
   * (its full width out of the strip), so every swell's curves have the same shape however far it comes out
   */
  curveLength?: number
}

/** Where the swell starts and ends along the edge, and how long its curved sides are */
function swellBounds({ length, baseWidth, swellWidth, swellLength, curveLength }: EdgeTabShape) {
  const radius = baseWidth > 0 ? Math.min(CORNER_RADIUS, baseWidth, length / 2) : 0;
  const swell = Math.max(0, Math.min(swellLength, length - 2 * radius));
  const top = (length - swell) / 2;
  const curve = curveLength ?? Math.max(0, swellWidth - baseWidth);
  return { radius, top, bottom: top + swell, blend: Math.min(curve, swell / 2) };
}

/**
 * A strip along an edge, `length` long, whose middle swells out, in px from the edge (x, outwards) and its start (y).
 * The swell's sides are S-curves out of the strip (or the edge), so the swell grows out of it rather than sitting on
 * it. With `outline`, only the part away from the edge, open, for a stroke.
 */
export function edgeTabPath(shape: EdgeTabShape, outline = false) {
  const { length, baseWidth, swellWidth } = shape;
  const out = Math.max(baseWidth, swellWidth);
  const { radius, top, bottom, blend } = swellBounds(shape);
  const side = [
    `V ${top}`,
    `C ${baseWidth} ${top + blend / 2} ${out} ${top + blend / 2} ${out} ${top + blend}`,
    `V ${bottom - blend}`,
    `C ${out} ${bottom - blend / 2} ${baseWidth} ${bottom - blend / 2} ${baseWidth} ${bottom}`,
    `V ${length - radius}`,
  ];
  if (outline) return [`M ${baseWidth} ${radius}`, ...side].join(" ");
  return [
    `M 0 0`,
    `H ${baseWidth - radius}`,
    `Q ${baseWidth} 0 ${baseWidth} ${radius}`,
    ...side,
    `Q ${baseWidth} ${length} ${baseWidth - radius} ${length}`,
    `H 0`,
    `Z`,
  ].join(" ");
}

export type EdgeTabProps = EdgeTabShape & Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> & {
  /** Which side of it the edge is on: it swells away from it */
  edge: "left" | "right"
  /** Draw a line along its outer side (not along the edge) */
  outlined?: boolean
  /** Shown over the swell, centred on it */
  children?: React.ReactNode
}

/**
 * The shape of the feed overview's handle and the tab on its panel: a swell out of an edge, its sides curving out of
 * it. Its fill and outline are styled by whoever uses it (`.edge-tab-fill`, `.edge-tab-outline`).
 *
 * @see docs/thumbnail-panels.md § "The handle"
 */
const EdgeTab: React.FC<EdgeTabProps> = ({ edge, outlined = false, className, style, children, length, baseWidth, swellWidth, swellLength, curveLength, ...props }) => {
  const shape = { length, baseWidth, swellWidth, swellLength, curveLength };
  const width = Math.max(shape.baseWidth, shape.swellWidth);
  // Over the swell's straight middle, between its curved sides
  const { top, bottom, blend } = swellBounds(shape);
  return (
    <span className={cx("EdgeTab", `edge-${edge}`, className)} style={{ width, height: shape.length, ...style }} {...props}>
      <svg
        className="edge-tab-shape"
        width={width}
        height={shape.length}
        viewBox={`0 0 ${width} ${shape.length}`}
        // Drawn out from the left: flipped to come out from an edge on the right
        style={edge === "right" ? { transform: "scaleX(-1)" } : undefined}
        aria-hidden
      >
        <path className="edge-tab-fill" d={edgeTabPath(shape)} />
        {outlined && <path className="edge-tab-outline" d={edgeTabPath(shape, true)} />}
      </svg>
      {children && (
        <span className="edge-tab-content" style={{ width, top: top + blend, height: Math.max(0, bottom - top - 2 * blend) }}>
          {children}
        </span>
      )}
    </span>
  );
};

export default EdgeTab;
