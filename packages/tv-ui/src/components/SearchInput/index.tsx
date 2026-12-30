import React, { useRef } from "react";
import cx from "classnames";
import { useIntl } from "react-intl";
import { Button, Form } from "react-bootstrap";
import { Search, XLg } from "react-bootstrap-icons";
import "./SearchInput.scss";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "size"> & {
  value: string;
  onChange: (value: string) => void;
};

/**
 * A box to type a search in: a search icon at its start and, once something's typed, a button clearing it at its end
 * (as Escape does). Other props go to the input.
 */
export function SearchInput({ value, onChange, className, onKeyDown, ...inputProps }: Props) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  function clear() {
    onChange("");
    inputRef.current?.focus();
  }
  return (
    <div className={cx("SearchInput", className)}>
      <Search className="search-icon" aria-hidden />
      <Form.Control
        {...inputProps}
        ref={inputRef}
        type="search"
        className="btn-secondary"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            // Only clearing it, not also closing whatever it's in
            event.stopPropagation();
            clear();
          }
          onKeyDown?.(event);
        }}
      />
      {value && (
        <Button
          variant="link"
          className="search-clear"
          title={intl.formatMessage({ id: "actions.clear" })}
          aria-label={intl.formatMessage({ id: "actions.clear" })}
          onClick={clear}
        >
          <XLg aria-hidden />
        </Button>
      )}
    </div>
  );
}
