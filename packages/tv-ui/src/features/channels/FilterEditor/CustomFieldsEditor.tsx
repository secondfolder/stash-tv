import React, { useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { Button, Form } from "react-bootstrap";
import { Check2, XLg } from "react-bootstrap-icons";
import { CriterionModifier, type CustomFieldCriterionInput } from "stash-ui/dist/src/core/generated-graphql";
import type { CustomFieldsCriterion } from "stash-ui/dist/src/models/list-filter/criteria/custom-fields";
import { ModifierSelect } from "stash-ui/wrappers/components/CriterionEditors";

type Props = {
  criterion: CustomFieldsCriterion;
  setCriterion: (criterion: CustomFieldsCriterion) => void;
};

const newRow = (): CustomFieldCriterionInput => ({ field: "", modifier: CriterionModifier.Equals, value: [] });

const hasNoValue = (modifier: CriterionModifier) =>
  modifier === CriterionModifier.IsNull || modifier === CriterionModifier.NotNull;
const hasTwoValues = (modifier: CriterionModifier) =>
  modifier === CriterionModifier.Between || modifier === CriterionModifier.NotBetween;

/** A line with its values as text, as they're typed */
const asTyped = (row: CustomFieldCriterionInput): CustomFieldCriterionInput => ({
  ...row,
  value: row.value?.map((value) => String(value)),
});

/** A value typed, as a number if it is one (so "greater than" compares numbers, as Stash's own editor does) */
function parseValue(text: string): string | number {
  const number = Number(text);
  return text.trim() !== "" && !Number.isNaN(number) ? number : text;
}

/**
 * The filter's custom fields, each on a line of its own that stays editable: the field's name, a dropdown of modifiers
 * (as every other field has) and its value. The line at the bottom adds another; once added, its tick becomes a button
 * removing it. Stash's own editor (`CustomFieldsFilter`) edits one at a time, turning each into a badge once added.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function CustomFieldsEditor({ criterion, setCriterion }: Props) {
  const intl = useIntl();
  // The lines as they're edited, values as typed (so "1." can be typed on the way to "1.5"): one whose name's been
  // cleared stays, though it's left out of the filter until it's named again
  const [rows, setRows] = useState(() => criterion.value.map(asTyped));
  const [adding, setAdding] = useState(newRow);
  const passedOn = useRef(JSON.stringify(criterion.value));
  // Changed from outside (e.g. reverted or cleared): shown as it is
  useEffect(() => {
    const value = JSON.stringify(criterion.value);
    if (value === passedOn.current) return;
    passedOn.current = value;
    setRows(criterion.value.map(asTyped));
  }, [criterion.value]);

  function commit(nextRows: CustomFieldCriterionInput[]) {
    setRows(nextRows);
    const next = criterion.clone() as CustomFieldsCriterion;
    next.value = nextRows
      .filter((row) => row.field !== "")
      .map((row) => ({ ...row, value: row.value?.map((value) => parseValue(String(value))) }));
    passedOn.current = JSON.stringify(next.value);
    setCriterion(next);
  }

  const fieldPlaceholder = intl.formatMessage({ id: "custom_fields.field" });
  const valuePlaceholder = intl.formatMessage({ id: "custom_fields.value" });

  function line(
    row: CustomFieldCriterionInput,
    onChange: (row: CustomFieldCriterionInput) => void,
    button: React.ReactNode,
    key: React.Key,
  ) {
    const values = row.value ?? [];
    const setValue = (index: number, text: string) => {
      const next = [...values];
      next[index] = text;
      onChange({ ...row, value: hasTwoValues(row.modifier) ? next.slice(0, 2) : next.slice(0, 1) });
    };
    return (
      <div className="custom-field-row" key={key}>
        <Form.Control
          className="btn-secondary custom-field-name"
          placeholder={fieldPlaceholder}
          aria-label={fieldPlaceholder}
          value={row.field}
          onChange={(event) => onChange({ ...row, field: event.target.value })}
        />
        <span className="field-modifier">
          <ModifierSelect
            value={row.modifier}
            onChanged={(modifier) =>
              onChange({ ...row, modifier, value: hasNoValue(modifier) ? undefined : row.value })
            }
          />
        </span>
        {!hasNoValue(row.modifier) && (
          <span className="custom-field-values">
            <Form.Control
              className="btn-secondary"
              placeholder={
                hasTwoValues(row.modifier) ? intl.formatMessage({ id: "criterion.greater_than" }) : valuePlaceholder
              }
              aria-label={valuePlaceholder}
              value={String(values[0] ?? "")}
              onChange={(event) => setValue(0, event.target.value)}
            />
            {hasTwoValues(row.modifier) && (
              <Form.Control
                className="btn-secondary"
                placeholder={intl.formatMessage({ id: "criterion.less_than" })}
                aria-label={intl.formatMessage({ id: "criterion.less_than" })}
                value={String(values[1] ?? "")}
                onChange={(event) => setValue(1, event.target.value)}
              />
            )}
          </span>
        )}
        {button}
      </div>
    );
  }

  return (
    <div className="CustomFieldsEditor">
      {rows.map((row, index) =>
        line(
          row,
          (changed) => commit(rows.map((other, otherIndex) => (otherIndex === index ? changed : other))),
          <Button
            variant="secondary"
            className="custom-field-button"
            title={intl.formatMessage({ id: "actions.remove" })}
            aria-label={intl.formatMessage({ id: "actions.remove" })}
            onClick={() => commit(rows.filter((_, otherIndex) => otherIndex !== index))}
          >
            <XLg />
          </Button>,
          index,
        ),
      )}
      {line(
        adding,
        setAdding,
        <Button
          variant="success"
          className="custom-field-button"
          title={intl.formatMessage({ id: "actions.add" })}
          aria-label={intl.formatMessage({ id: "actions.add" })}
          disabled={!adding.field}
          onClick={() => {
            commit([...rows, adding]);
            setAdding(newRow());
          }}
        >
          <Check2 />
        </Button>,
        "adding",
      )}
    </div>
  );
}
