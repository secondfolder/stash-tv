import React from "react";
import { useIntl } from "react-intl";
import { Button } from "react-bootstrap";
import { XCircle } from "react-bootstrap-icons";

type Props = {
  clear: () => void;
  /** What it clears, when that isn't the whole field (e.g. one of Duplicated's options), for screen readers */
  label?: string;
};

/**
 * Clearing a field (or part of one): only there once it's set, at the end of its line, or beside a yes or no (so it
 * only shrinks what's last on the line a little)
 */
export function ClearButton({ clear, label }: Props) {
  const intl = useIntl();
  const clearLabel = intl.formatMessage({ id: "actions.clear" });
  return (
    <Button
      variant="link"
      className="field-clear"
      onClick={clear}
      title={clearLabel}
      aria-label={label ? `${clearLabel} ${label}` : undefined}
    >
      <XCircle />
    </Button>
  );
}
