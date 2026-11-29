import React, { useRef } from "react";
import { CloseButton } from "react-bootstrap";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import Slider from "../controls/slider";
import "./ThumbnailPanelHeader.scss";

export type ThumbnailPanelHeaderProps = {
  /** What's shown: the channel, or the video */
  title: React.ReactNode
  /** Where in it: the position, or the time */
  info: React.ReactNode
  size: number
  sizeRange: readonly [number, number]
  onSizeChange: (size: number) => void
  sizeLabel: string
  onClose: () => void
  closeLabel: string
  /** Called with its height as it changes, for the panel to leave room for it (it wraps when it's narrow) */
  onHeightChange?: (height: number) => void
}

/**
 * A thumbnail panel's header: the title on the left, and on the right where in it, the thumbnails' size and ×,
 * wrapping onto more lines when there isn't room.
 *
 * @see docs/thumbnail-panels.md § "The panel"
 */
const ThumbnailPanelHeader: React.FC<ThumbnailPanelHeaderProps> = ({ title, info, size, sizeRange, onSizeChange, sizeLabel, onClose, closeLabel, onHeightChange }) => {
  const ref = useRef<HTMLDivElement>(null);
  useResizeObserver(() => ref.current, () => { if (ref.current?.offsetHeight) onHeightChange?.(ref.current.offsetHeight) });
  return (
    <div className="ThumbnailPanelHeader" ref={ref}>
      <span className="panel-title">{title}</span>
      <div className="panel-controls">
        <span className="panel-info">{info}</span>
        {/* Its own: dragging the slider's knob mustn't resize the panel */}
        <div className="thumbnail-size" onPointerDown={(event) => event.stopPropagation()}>
          <span className="size-icon small" aria-hidden />
          <Slider
            min={sizeRange[0]}
            max={sizeRange[1]}
            step={0.01}
            value={[size]}
            onValueChange={([value]) => onSizeChange(value)}
            thumbLabel={sizeLabel}
          />
          <span className="size-icon large" aria-hidden />
        </div>
        <CloseButton aria-label={closeLabel} onClick={onClose} />
      </div>
    </div>
  );
};

export default ThumbnailPanelHeader;
