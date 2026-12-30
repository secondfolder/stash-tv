import React from "react";
import { useIntl } from "react-intl";
import { Form } from "react-bootstrap";
import { CriterionModifier } from "stash-ui/dist/src/core/generated-graphql";
import { ModifierCriterion } from "stash-ui/dist/src/models/list-filter/criteria/criterion";

/**
 * Modifiers named for what they do with a particular field, where Stash's names for them (shared by every field) leave
 * it unclear, by criterion type
 */
/** A tag field's: which of the tags picked a scene has to have */
const TAG_MODIFIER_LABELS: Partial<Record<CriterionModifier, string>> = {
  [CriterionModifier.IncludesAll]: "includes all of",
  [CriterionModifier.Includes]: "includes any of",
  // Those tags and no others, so none can be excluded
  [CriterionModifier.Equals]: "includes exactly",
  [CriterionModifier.IsNull]: "is null",
  [CriterionModifier.NotNull]: "is not null",
};

const MODIFIER_LABELS: Record<string, Partial<Record<CriterionModifier, string>>> = {
  tags: TAG_MODIFIER_LABELS,
  scene_tags: TAG_MODIFIER_LABELS,
  performer_tags: TAG_MODIFIER_LABELS,
  galleries: {
    [CriterionModifier.Includes]: "includes any",
    // Stash finds only those with a gallery, none of them those given
    [CriterionModifier.Excludes]: "is not null and excludes any",
  },
};

type Props = {
  /** The criterion's type (e.g. "galleries"), for names of its own (see `MODIFIER_LABELS`) */
  criterionType: string;
  options: CriterionModifier[];
  value: CriterionModifier;
  onChanged: (modifier: CriterionModifier) => void;
};

/**
 * A field's modifiers as a dropdown, as Stash's `ModifierSelect` (whose class it has, so it's styled the same), but
 * named for the field where Stash's names would leave it unclear
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function ModifierDropdown({ criterionType, options, value, onChanged }: Props) {
  const intl = useIntl();
  const labels = MODIFIER_LABELS[criterionType] ?? {};
  return (
    <Form.Control
      as="select"
      className="btn-secondary modifier-selector"
      value={value}
      onChange={(event) => onChanged(event.target.value as CriterionModifier)}
    >
      {options.map((modifier) => (
        <option key={modifier} value={modifier}>
          {labels[modifier] ?? ModifierCriterion.getModifierLabel(intl, modifier)}
        </option>
      ))}
    </Form.Control>
  );
}
