import React from "react";
import { useIntl } from "react-intl";
import {
  type DuplicatedCriterion,
  type DuplicationFieldId,
  DUPLICATION_FIELD_IDS,
  DUPLICATION_FIELD_MESSAGE_IDS,
} from "stash-ui/dist/src/models/list-filter/criteria/phash";
import { YesNo } from "./YesNo";
import { ClearButton } from "./ClearButton";

type Props = {
  criterion: DuplicatedCriterion;
  setCriterion: (criterion: DuplicatedCriterion) => void;
};

/**
 * Whether a scene's duplicated, by each of what it can be duplicated by (phash, title…): a line each, with a choice of
 * yes or no (`YesNo`) and, once chosen, a button clearing it, in as many columns as fit. In place of Stash's checkboxes cycling through three states.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function DuplicatedEditor({ criterion, setCriterion }: Props) {
  const intl = useIntl();
  function set(fieldId: DuplicationFieldId, value: boolean | undefined) {
    const changed = criterion.clone();
    if (value === undefined) delete changed.value[fieldId];
    else changed.value[fieldId] = value;
    setCriterion(changed);
  }
  return (
    <div className="DuplicatedEditor">
      {DUPLICATION_FIELD_IDS.map((fieldId) => {
        const label = intl.formatMessage({ id: DUPLICATION_FIELD_MESSAGE_IDS[fieldId] });
        return (
          <div key={fieldId} className="duplicated-option">
            <span className="duplicated-option-label">{label}</span>
            <YesNo label={label} value={criterion.value[fieldId]} onChange={(value) => set(fieldId, value)} />
            {criterion.value[fieldId] !== undefined && (
              <ClearButton label={label} clear={() => set(fieldId, undefined)} />
            )}
          </div>
        );
      })}
    </div>
  );
}
