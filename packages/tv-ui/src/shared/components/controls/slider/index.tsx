import * as React from "react";
import * as RadixSlider from "@radix-ui/react-slider";
import cx from "classnames";
import "./Slider.css";

type props = RadixSlider.SliderProps & {
  marks?: boolean;
  onThumbMouseDown?: (event: React.PointerEvent<HTMLDivElement>) => void;
  onThumbMouseUp?: (event: React.PointerEvent<HTMLDivElement>) => void;
  /** What the thumb is for, for assistive tech */
  thumbLabel?: string;
  /** Whether it's unset (e.g. a filter's field that isn't): nothing filled, and its thumb faded */
  unset?: boolean;
};

const Slider = (props: props) => {
  const { marks, onThumbMouseDown, onThumbMouseUp, thumbLabel = "Volume", unset, ...sliderProps } = props;
  // Radix's defaults, for props that aren't given. `??` rather than `||`, so a max or min of 0 is kept.
  const { min = 0, max = 100, step = 1 } = sliderProps;
  // A step of 0 or less would never reach max, so treat the range as one step
  // (the tolerance stops floating point error dropping a mark, e.g. 0.3 / 0.1 is 2.9999999999999996)
  const numMarks = (step > 0 ? Math.floor((max - min) / step + 1e-9) : 1) + 1;
  return (
    <RadixSlider.Root {...sliderProps} className={cx("Slider", sliderProps.className, { unset })}>
      <div className="slider-body">
        <RadixSlider.Track className="track">
          <RadixSlider.Range className="range" />
          {marks && (
            <div className="marks">
              {new Array(numMarks).fill(0).map((_, i) => (
                // Guard the divisor: a single mark (min === max) has no span to
                // divide by, and would otherwise render at left: NaN%
                <div className="mark" key={i} style={{ left: `${(i / Math.max(numMarks - 1, 1)) * 100}%` }} />
              ))}
            </div>
          )}
        </RadixSlider.Track>
        <RadixSlider.Thumb
          className="thumb"
          aria-label={thumbLabel}
          onPointerDown={onThumbMouseDown}
          onPointerUp={onThumbMouseUp}
        />
      </div>
    </RadixSlider.Root>
  );
};

export default Slider;
