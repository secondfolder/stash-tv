import React from "react";
import { useIntl } from "react-intl";
import { Form } from "react-bootstrap";
import type { CriterionValue, ModifierCriterion } from "stash-ui/dist/src/models/list-filter/criteria/criterion";

type Props = {
  criterion: ModifierCriterion<CriterionValue>;
  onValueChanged: (value: string) => void;
};

/**
 * A field with one of a list of values (e.g. captions' language, what's missing) as a dropdown, in place of Stash's
 * column of radio buttons, which takes a line for every value. Its first choice, "any", leaves it unset.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function OptionSelect({ criterion, onValueChanged }: Props) {
  const intl = useIntl();
  const { options = [] } = criterion.modifierCriterionOption();
  // Stash shows them as they're saved (e.g. "production_date"): named as Stash names them elsewhere, where it does
  const labelOf = (option: string) => (intl.messages[option] ? intl.formatMessage({ id: option }) : option);
  return (
    <Form.Control
      as="select"
      className="btn-secondary option-select"
      aria-label={intl.formatMessage({ id: "criterion.value" })}
      value={criterion.value ? String(criterion.value) : ""}
      onChange={(event) => onValueChanged(event.target.value)}
    >
      <option value="">any</option>
      {options.map((option) => {
        const value = option.toString();
        return (
          <option key={value} value={value}>
            {labelOf(value)}
          </option>
        );
      })}
    </Form.Control>
  );
}
