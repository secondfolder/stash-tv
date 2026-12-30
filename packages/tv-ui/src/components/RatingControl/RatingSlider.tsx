import React, { useEffect, useRef, useState } from "react";
import { Button } from "react-bootstrap";
import { useLatest } from "react-use";
import Slider from "../controls/slider";
import "./RatingSlider.css";

/** A rating as text: out of 10, to 1 decimal place without rounding */
const formatDraft = (rating: number | null) => (rating === null ? "" : String(Math.floor(rating) / 10));

/**
 * A rating out of 10, typed or set with a slider. What's typed is saved once the box is left, or as this closes with it
 * unsaved.
 */
export function RatingSlider({
  value,
  onSetRating,
  disabled,
}: {
  /** Out of 100 */
  value: number | null;
  onSetRating?: (value: number | null) => void;
  disabled?: boolean;
}) {
  const [draftRating, setDraftRating] = useState<number | null>(value);
  useEffect(() => setDraftRating(value), [value]);

  const handleTextRatingChange = ({ target: input }: React.ChangeEvent<HTMLInputElement>) => {
    if (input.value) {
      let typed = Number(input.value);
      if (typed < 0 || (typed > 10 && typed < 11)) return;
      // Another digit typed after one replaces it
      if (typed >= 11) typed = Math.floor(typed) % 10;
      setDraftRating(Math.floor(typed * 10));
    } else if (input.validity.valid) {
      setDraftRating(null);
    }
  };

  const latest = useLatest({ draftRating, value, onSetRating });
  const saveOnUnmount = useRef(() => {
    const { draftRating, value, onSetRating } = latest.current;
    if (draftRating !== value) onSetRating?.(draftRating);
  });
  useEffect(() => saveOnUnmount.current, []);

  return (
    <div className="RatingSlider">
      <div className="text-rating">
        <span>
          <input
            className="text-input form-control"
            name="ratingnumber"
            type="number"
            onChange={handleTextRatingChange}
            onBlur={() => onSetRating?.(draftRating)}
            value={formatDraft(draftRating)}
            min="0.0"
            step="0.1"
            max="10"
            placeholder="0.0"
            disabled={disabled}
          />
          <span className="out-of">of 10</span>
        </span>
        {(value !== null || draftRating !== null) && (
          <Button variant="secondary" className="clear-rating" onClick={() => onSetRating?.(null)}>
            Clear
          </Button>
        )}
      </div>
      <div>
        <Slider
          min={0}
          max={100}
          step={1}
          value={[draftRating ?? 0]}
          onValueChange={([rating]) => setDraftRating(rating)}
          onValueCommit={([rating]) => onSetRating?.(rating)}
          disabled={disabled}
        />
      </div>
    </div>
  );
}
