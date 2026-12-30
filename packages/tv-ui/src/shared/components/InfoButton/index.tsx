import React, { type ReactNode, useId } from "react";
import { Button, OverlayTrigger, Popover } from "react-bootstrap";
import { InfoCircle } from "react-bootstrap-icons";
import cx from "classnames";
import "./InfoButton.css";

/**
 * An ⓘ button, like the settings lists' other controls, that explains something when pressed: in a popover beside it,
 * which closes on a press anywhere else (or on the button again). For what isn't obvious, like a way of using something
 * that can't be seen. Pressed rather than hovered, so it works on touch screens.
 *
 * @see docs/action-buttons.md § "Button info"
 */
export function InfoButton({
  label,
  children,
  className,
}: {
  /** The button's name for screen readers, e.g. "About the zoom button" */
  label: string;
  /** The explanation */
  children: ReactNode;
  className?: string;
}) {
  const id = `info-${useId()}`;
  return (
    <OverlayTrigger
      trigger="click"
      rootClose
      placement="auto"
      overlay={
        <Popover id={id} className="InfoButton-popover">
          <Popover.Content>{children}</Popover.Content>
        </Popover>
      }
    >
      <Button variant="link" className={cx("InfoButton", "muted", className)} aria-label={label}>
        <InfoCircle />
      </Button>
    </OverlayTrigger>
  );
}
