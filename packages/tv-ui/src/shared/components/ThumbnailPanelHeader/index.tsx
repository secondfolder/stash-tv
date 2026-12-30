import React, { useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import Slider from "../controls/slider";
import "./ThumbnailPanelHeader.scss";

export type ThumbnailPanelHeaderSliderProps = {
  value: number;
  range: readonly [number, number];
  step?: number;
  onChange: (value: number) => void;
  label: string;
  /** Shown either side of it: what its left end and its right end mean */
  startIcon: React.ReactNode;
  endIcon: React.ReactNode;
  className?: string;
};

/**
 * A slider in a thumbnail panel's header, between icons for what its ends mean, at most 160px wide.
 *
 * @see docs/thumbnail-panels.md § "The panel"
 */
export const ThumbnailPanelHeaderSlider: React.FC<ThumbnailPanelHeaderSliderProps> = ({
  value,
  range,
  step = 0.01,
  onChange,
  label,
  startIcon,
  endIcon,
  className,
}) => (
  // Its own: dragging the slider's knob mustn't resize the panel
  <div className={cx("header-slider", className)} onPointerDown={(event) => event.stopPropagation()}>
    {startIcon}
    <Slider
      min={range[0]}
      max={range[1]}
      step={step}
      value={[value]}
      onValueChange={([changed]) => onChange(changed)}
      thumbLabel={label}
    />
    {endIcon}
  </div>
);

export type ThumbnailPanelHeaderProps = {
  /** What's shown: the channel, or the video */
  title: React.ReactNode;
  /** Where in it: the position, or the time */
  info: React.ReactNode;
  size: number;
  sizeRange: readonly [number, number];
  /** How far a step of the size slider moves it (by default 0.01, for a fraction of the screen) */
  sizeStep?: number;
  onSizeChange: (size: number) => void;
  sizeLabel: string;
  /** More controls, on the right before the size (`ThumbnailPanelHeaderSlider`s) */
  controls?: React.ReactNode;
  /** Called with its height as it changes, for the panel to leave room for it (it wraps when it's narrow) */
  onHeightChange?: (height: number) => void;
  /**
   * How wide a gap to leave in the middle of its line, for the panel's tab hanging there (the timeline's grid), the
   * heading on one side and the controls on the other, each wrapping onto more lines if it must. Only if they fit,
   * each of their parts on a line of its own at least: called with whether they do, for the panel to leave room above
   * it for the tab when they don't
   */
  centreGap?: number;
  onCentreGapFitsChange?: (fits: boolean) => void;
};

/**
 * Whether the heading and the controls fit either side of a `gap` px gap, wrapping if they must: each of the heading's
 * parts at its full width (the title not cut short), and each of the controls at its narrowest, on a line of its own
 */
function fitsAroundGap(header: HTMLElement, gap: number) {
  const heading = header.querySelector<HTMLElement>(".panel-heading");
  const controls = header.querySelector<HTMLElement>(".panel-controls");
  if (!heading || !controls) return false;
  const px = (value: string) => parseFloat(value) || 0;
  const headerStyle = getComputedStyle(header);
  const side =
    (header.clientWidth - px(headerStyle.paddingLeft) - px(headerStyle.paddingRight) - gap) / 2 -
    px(headerStyle.columnGap);
  // The heading's parts at their full width (the title's `scrollWidth`, as it may be cut short)
  const headingFits = ([...heading.children] as HTMLElement[]).every((part) => part.scrollWidth <= side);
  // The controls (sliders) as narrow as they go
  const controlsFit = ([...controls.children] as HTMLElement[]).every(
    (part) => (px(getComputedStyle(part).minWidth) || part.offsetWidth) <= side,
  );
  return headingFits && controlsFit;
}

/**
 * A thumbnail panel's header: the title and where in it on the left, and the thumbnails' size (and any other
 * controls) on the right, wrapping onto more lines when there isn't room.
 *
 * @see docs/thumbnail-panels.md § "The panel"
 */
const ThumbnailPanelHeader: React.FC<ThumbnailPanelHeaderProps> = ({
  title,
  info,
  size,
  sizeRange,
  sizeStep,
  onSizeChange,
  sizeLabel,
  controls,
  onHeightChange,
  centreGap,
  onCentreGapFitsChange,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  // Whether there's room for the gap, measured before it's painted, so it doesn't show laid out the other way first
  const [gapFits, setGapFits] = useState(false);
  const measureGap = () => {
    const fits = centreGap !== undefined && !!ref.current && fitsAroundGap(ref.current, centreGap);
    setGapFits(fits);
    onCentreGapFitsChange?.(fits);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again as what's on either side of the gap changes
  useLayoutEffect(measureGap, [centreGap, title, info]);
  useResizeObserver(
    () => ref.current,
    () => {
      if (ref.current?.offsetHeight) onHeightChange?.(ref.current.offsetHeight);
      measureGap();
    },
  );
  return (
    <div
      className={cx("ThumbnailPanelHeader", { "centre-gap": gapFits })}
      ref={ref}
      style={gapFits ? ({ "--centre-gap": `${centreGap}px` } as React.CSSProperties) : undefined}
    >
      <div className="panel-heading">
        <span className="panel-title">{title}</span>
        <span className="panel-info">{info}</span>
      </div>
      <div className="panel-controls">
        {controls}
        <ThumbnailPanelHeaderSlider
          className="thumbnail-size"
          value={size}
          range={sizeRange}
          step={sizeStep}
          onChange={onSizeChange}
          label={sizeLabel}
          startIcon={<span className="size-icon small" aria-hidden />}
          endIcon={<span className="size-icon large" aria-hidden />}
        />
      </div>
    </div>
  );
};

export default ThumbnailPanelHeader;
