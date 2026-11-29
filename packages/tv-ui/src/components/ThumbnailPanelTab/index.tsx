import React from "react";
import cx from "classnames";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "react-bootstrap-icons";
import EdgeTab from "../EdgeTab";
import type { ThumbnailPanelEdge } from "../ThumbnailPanel";
import "./ThumbnailPanelTab.scss";

/**
 * How far the tab comes out of the panel, and how long it is for some buttons: 44px each, and 14px either side. Its
 * sides curve out over longer than that, so its corners are gentle. The buttons share all of it, curves and all
 */
export const TAB_WIDTH = 28
const TAB_BUTTON_LENGTH = 44
const TAB_CURVE_LENGTH = 22
const tabLength = (buttons: number) => buttons * TAB_BUTTON_LENGTH + 2 * 14

/** A tab button's own props: its label, test id and the feature's pointer handlers (it pulls the panel when dragged) */
export type ThumbnailPanelTabButton = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type"> & { "data-testid"?: string }

export type ThumbnailPanelTabProps = {
  /** The edge the panel comes out of */
  edge: ThumbnailPanelEdge
  /** The panel fills the screen: the tab's inside it, against the screen's other edge, with only the half closing it */
  inside: boolean
  /** Opens the panel right out to the grid */
  expand: ThumbnailPanelTabButton
  /** Closes it */
  collapse: ThumbnailPanelTabButton
  className?: string
  style?: React.CSSProperties
  "data-testid"?: string
}

/** The edge on the far side of the screen from `edge` */
const opposite = { left: "right", right: "left", bottom: "top" } as const

/** A chevron pointing into the screen from `edge`, or back out to it */
const chevrons = {
  right: { in: ChevronLeft, out: ChevronRight },
  left: { in: ChevronRight, out: ChevronLeft },
  bottom: { in: ChevronUp, out: ChevronDown },
}

/**
 * The tab on a thumbnail panel's inner edge, in the middle, sticking out of it in the shape of the feed overview
 * handle's swell: one half opening the panel right out to the grid, the other closing it. Each feature gives its
 * halves their handlers, so dragging either pulls the panel too. `ThumbnailPanel` places it.
 *
 * @see docs/thumbnail-panels.md § "The tab"
 */
const ThumbnailPanelTab: React.FC<ThumbnailPanelTabProps> = ({ edge, inside, expand, collapse, className, style, ...props }) => {
  const length = tabLength(inside ? 1 : 2);
  const { in: ChevronIn, out: ChevronOut } = chevrons[edge];
  return (
    <EdgeTab
      className={cx("ThumbnailPanelTab", className, { inside })}
      // The shape of the handle's swell, out of the panel's edge, or inside the grid, the screen's other edge
      edge={inside ? opposite[edge] : edge}
      length={length}
      baseWidth={0}
      swellWidth={TAB_WIDTH}
      swellLength={length}
      curveLength={TAB_CURVE_LENGTH}
      // Its buttons share all of it, curved ends included, so a button's hover fills its half of the shape
      contentLength={length}
      outlined
      style={{ ...style, "--tab-curve": `${TAB_CURVE_LENGTH}px` } as React.CSSProperties}
      {...props}
    >
      {!inside && (
        <button type="button" className="tab-expand" aria-label="Show the grid" {...expand}>
          <ChevronIn aria-hidden />
        </button>
      )}
      <button type="button" className="tab-collapse" aria-label="Close" {...collapse}>
        <ChevronOut aria-hidden />
      </button>
    </EdgeTab>
  );
};

export default ThumbnailPanelTab;
