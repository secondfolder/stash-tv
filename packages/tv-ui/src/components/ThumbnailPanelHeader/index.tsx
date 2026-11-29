import React, { useRef } from "react";
import cx from "classnames";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import Slider from "../controls/slider";
import "./ThumbnailPanelHeader.scss";

export type ThumbnailPanelHeaderSliderProps = {
  value: number
  range: readonly [number, number]
  step?: number
  onChange: (value: number) => void
  label: string
  /** Shown either side of it: what its left end and its right end mean */
  startIcon: React.ReactNode
  endIcon: React.ReactNode
  className?: string
}

/**
 * A slider in a thumbnail panel's header, between icons for what its ends mean, at most 160px wide.
 *
 * @see docs/thumbnail-panels.md § "The panel"
 */
export const ThumbnailPanelHeaderSlider: React.FC<ThumbnailPanelHeaderSliderProps> = ({ value, range, step = 0.01, onChange, label, startIcon, endIcon, className }) => (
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
  title: React.ReactNode
  /** Where in it: the position, or the time */
  info: React.ReactNode
  size: number
  sizeRange: readonly [number, number]
  /** How far a step of the size slider moves it (by default 0.01, for a fraction of the screen) */
  sizeStep?: number
  onSizeChange: (size: number) => void
  sizeLabel: string
  /** More controls, on the right before the size (`ThumbnailPanelHeaderSlider`s) */
  controls?: React.ReactNode
  /** Called with its height as it changes, for the panel to leave room for it (it wraps when it's narrow) */
  onHeightChange?: (height: number) => void
}

/**
 * A thumbnail panel's header: the title and where in it on the left, and the thumbnails' size (and any other
 * controls) on the right, wrapping onto more lines when there isn't room.
 *
 * @see docs/thumbnail-panels.md § "The panel"
 */
const ThumbnailPanelHeader: React.FC<ThumbnailPanelHeaderProps> = ({ title, info, size, sizeRange, sizeStep, onSizeChange, sizeLabel, controls, onHeightChange }) => {
  const ref = useRef<HTMLDivElement>(null);
  useResizeObserver(() => ref.current, () => { if (ref.current?.offsetHeight) onHeightChange?.(ref.current.offsetHeight) });
  return (
    <div className="ThumbnailPanelHeader" ref={ref}>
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
