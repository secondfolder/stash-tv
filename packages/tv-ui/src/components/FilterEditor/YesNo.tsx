import React, { useId } from "react";
import cx from "classnames";
import { ToggleButton, ToggleButtonGroup } from "react-bootstrap";

type Choice = "yes" | "no";

type Props = {
  /** Yes, no, or undefined for neither chosen (not filtering on it) */
  value: boolean | undefined;
  onChange: (value: boolean) => void;
  /** What's being chosen, for screen readers */
  label: string;
  className?: string;
};

/**
 * A choice of yes or no, as two segments, neither pressed while it's unset (a clear button beside it unsets it again).
 * Radio buttons underneath, so arrow keys move between them. Used for fields that are true or false (e.g. organised),
 * in place of Stash's radio buttons, which can't be put back to unset, and its checkboxes cycling through three states.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function YesNo({ value, onChange, label, className }: Props) {
  const name = useId();
  return (
    <ToggleButtonGroup
      type="radio"
      name={name}
      size="sm"
      role="radiogroup"
      aria-label={label}
      className={cx("YesNo", className)}
      value={value === undefined ? null : value ? "yes" : "no"}
      onChange={(next: Choice) => onChange(next === "yes")}
    >
      <ToggleButton variant="secondary" value="yes">
        Yes
      </ToggleButton>
      <ToggleButton variant="secondary" value="no">
        No
      </ToggleButton>
    </ToggleButtonGroup>
  );
}
