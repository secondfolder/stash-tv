import { describe, it, expect, vi } from "vitest";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Pin from "../../../src/shared/components/Pin";

/** @see docs/thumbnail-panels.md § "Pins" */
describe("Pin", () => {
  it("is a button when pressing it does something", () => {
    const onClick = vi.fn();
    render(<Pin pointing="down" onClick={onClick} aria-label="Go back" />);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("can't be reached while it's hidden", () => {
    render(<Pin pointing="down" shown={false} onClick={() => {}} aria-label="Go back" data-testid="pin" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("pin")).toHaveAttribute("tabindex", "-1");
  });

  it("only points without anything to do", () => {
    render(<Pin pointing="left" data-testid="pin" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("pin")).toHaveAttribute("aria-hidden", "true");
  });
});
