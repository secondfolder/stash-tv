import React from "react";
import cx from "classnames";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripHorizontal, GripVertical } from "react-bootstrap-icons";
import EdgeTab from "../EdgeTab";
import { useEasedValue } from "../../hooks/useEasedValue";
import { TAB_FADE_OUT_DURATION } from "../../helpers/thumbnail-panel";
import type { ThumbnailPanelEdge } from "../ThumbnailPanel";
import "./ThumbnailPanelTab.scss";

/**
 * How far the tab comes out of the panel, and how long it is for some buttons: 44px each, the grip between two of them,
 * and 14px either side. Its sides curve out over longer than that, so its corners are gentle. The buttons share all of
 * it, curves and all, but the grip's
 */
export const TAB_WIDTH = 28;
const TAB_BUTTON_LENGTH = 44;
const TAB_GRIP_LENGTH = 24;
const TAB_CURVE_LENGTH = 22;
/** How long its sides take to turn in, or back out, as it's detached from the panel or comes back to it */
const DETACH_DURATION = 160;
/** How see-through it is detached: it goes when it's let go */
const DETACHED_OPACITY = 0.5;
const tabLength = (buttons: number) => buttons * TAB_BUTTON_LENGTH + (buttons > 1 ? TAB_GRIP_LENGTH : 0) + 2 * 14;
/** How long the tab is inside the panel, with only the half closing it */
export const INSIDE_TAB_LENGTH = tabLength(1);

/** A tab button's own props: its label, test id and the feature's pointer handlers (it pulls the panel when dragged) */
export type ThumbnailPanelTabButton = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type"> & {
  "data-testid"?: string;
};
/** The grip's: the feature's pointer handlers (it pulls the panel when dragged, and does nothing tapped) */
export type ThumbnailPanelTabGrip = Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> & {
  "data-testid"?: string;
};

export type ThumbnailPanelTabProps = {
  /** The edge the panel comes out of */
  edge: ThumbnailPanelEdge;
  /** The panel fills the screen: the tab's inside it, against the screen's other edge, with only the half closing it */
  inside: boolean;
  /** Opens the panel right out to the grid */
  expand: ThumbnailPanelTabButton;
  /** Closes it */
  collapse: ThumbnailPanelTabButton;
  /** Between the halves, a grip, to show the tab can be dragged */
  grip?: ThumbnailPanelTabGrip;
  /**
   * The panel's closed under it while it's dragged: there's no panel for it to come out of, so its sides turn in to
   * the edge as they do to its outer side, a shape of its own, and it's see-through, as it goes when it's let go
   */
  detached?: boolean;
  /**
   * The panel comes out of the screen's own edge (the feed overview's, with no safe area there): detached, the tab's
   * against it, looking as if it comes out of the screen, so it keeps its shape, only see-through
   */
  atScreenEdge?: boolean;
  /** Let go detached: it fades out the rest of the way, quickly, and takes no presses */
  fadingOut?: boolean;
  className?: string;
  style?: React.CSSProperties;
  "data-testid"?: string;
};

/** The edge on the far side of the screen from `edge` */
const opposite = { left: "right", right: "left", bottom: "top" } as const;

/** A chevron pointing into the screen from `edge`, or back out to it */
const chevrons = {
  right: { in: ChevronLeft, out: ChevronRight },
  left: { in: ChevronRight, out: ChevronLeft },
  bottom: { in: ChevronUp, out: ChevronDown },
};

/**
 * The tab on a thumbnail panel's inner edge, in the middle, sticking out of it in the shape of the feed overview
 * handle's swell: one half opening the panel right out to the grid, the other closing it, with a grip between them, to
 * show it can be dragged. Each feature gives its halves and grip their handlers, so dragging any of them pulls the panel
 * too. `ThumbnailPanel` places it.
 *
 * @see docs/thumbnail-panels.md § "The tab"
 */
const ThumbnailPanelTab: React.FC<ThumbnailPanelTabProps> = ({
  edge,
  inside,
  expand,
  collapse,
  grip,
  detached = false,
  atScreenEdge = false,
  fadingOut = false,
  className,
  style,
  ...props
}) => {
  const length = tabLength(inside ? 1 : 2);
  const detachedAmount = useEasedValue(detached, DETACH_DURATION);
  const { in: ChevronIn, out: ChevronOut } = chevrons[edge];
  // Its dots along the tab: in columns, upright on a side edge, in rows, lying along the bottom
  const Grip = edge === "bottom" ? GripHorizontal : GripVertical;
  return (
    <EdgeTab
      className={cx("ThumbnailPanelTab", className, { inside, "fading-out": fadingOut })}
      // The shape of the handle's swell, out of the panel's edge, or inside the grid, the screen's other edge
      edge={inside ? opposite[edge] : edge}
      length={length}
      baseWidth={0}
      swellWidth={TAB_WIDTH}
      swellLength={length}
      curveLength={TAB_CURVE_LENGTH}
      // Its buttons share all of it, curved ends included, so a button's hover fills its half of the shape
      contentLength={length}
      detached={atScreenEdge ? 0 : detachedAmount}
      outlined
      data-detached={detached || undefined}
      style={{
        ...style,
        ...({ "--tab-curve": `${TAB_CURVE_LENGTH}px` } as React.CSSProperties),
        opacity: fadingOut ? 0 : 1 - (1 - DETACHED_OPACITY) * detachedAmount,
        transition: fadingOut ? `opacity ${TAB_FADE_OUT_DURATION}ms ease-out` : undefined,
      }}
      {...props}
    >
      {!inside && (
        <button type="button" className="tab-expand" aria-label="Show the grid" {...expand}>
          <ChevronIn aria-hidden />
        </button>
      )}
      {!inside && (
        <span className="tab-grip" {...grip}>
          <Grip aria-hidden />
        </span>
      )}
      <button type="button" className="tab-collapse" aria-label="Close" {...collapse}>
        <ChevronOut aria-hidden />
      </button>
    </EdgeTab>
  );
};

export default ThumbnailPanelTab;
