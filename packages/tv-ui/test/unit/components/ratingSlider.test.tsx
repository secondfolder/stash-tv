import { describe, expect, it, vi } from "vitest";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { RatingSlider } from "../../../src/shared/components/RatingControl/RatingSlider";

/** Typing a rating out of 10 beside the slider used with Stash's decimal rating system */
describe("RatingSlider", () => {
  it.each([
    ["7.5", 75],
    ["10", 100],
    // A digit typed after another replaces it, as neither 11 nor 85 is a rating
    ["11", 10],
    ["85", 50],
  ])("takes %s typed as %i%%", (typed, rating) => {
    const onSetRating = vi.fn();
    render(<RatingSlider value={null} onSetRating={onSetRating} />);
    const input = screen.getByPlaceholderText("0.0");

    fireEvent.change(input, { target: { value: typed } });
    fireEvent.blur(input);

    expect(onSetRating).toHaveBeenCalledWith(rating);
  });
});
