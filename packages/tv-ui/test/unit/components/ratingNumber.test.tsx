import { describe, expect, it, vi } from "vitest";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { RatingNumber } from "stash-ui/wrappers/components/shared/RatingNumber";

/** Typing a rating out of 10 into Stash's decimal rating control, as the rating button's panel shows it */
describe("RatingNumber", () => {
  it.each([
    ["7.5", 75],
    ["10", 100],
    // A digit typed after another replaces it, as neither 11 nor 85 is a rating
    ["11", 10],
    ["85", 50],
  ])("takes %s typed as %i%%", (typed, rating) => {
    const onSetRating = vi.fn();
    render(<RatingNumber value={null} onSetRating={onSetRating} />);
    const input = screen.getByPlaceholderText("0.0");

    fireEvent.change(input, { target: { value: typed } });
    fireEvent.blur(input);

    expect(onSetRating).toHaveBeenCalledWith(rating);
  });
});
