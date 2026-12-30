import React, { useState } from "react";
import cx from "classnames";
import { useIntl } from "react-intl";
import { ArrowCounterclockwise } from "react-bootstrap-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPenToSquare } from "@fortawesome/free-solid-svg-icons";
import type {
  Criterion,
  CriterionValue,
  ModifierCriterion,
} from "stash-ui/dist/src/models/list-filter/criteria/criterion";
import type { ILabeledId } from "stash-ui/dist/src/models/list-filter/types";
import { ModifierDropdown } from "./ModifierDropdown";
import { ClearButton } from "./ClearButton";
import {
  CriterionValueEditor,
  editsInPopover,
  getModifierOptions,
  hasValue,
  isEntityCriterion,
} from "./CriterionValueEditor";
import { PopoverPanel } from "../../../shared/components/PopoverPanel";

type Props = {
  label: string;
  criterion: Criterion;
  /** Whether the criterion's part of the filter (rather than shown unset, ready to be set) */
  isSet: boolean;
  /** Whether it's different to the filter as it's saved */
  changed: boolean;
  setCriterion: (criterion: Criterion) => void;
  clear: () => void;
  /** Put it back as it's saved (see `ChangedDot`) */
  revert: () => void;
};

/**
 * One of a filter's fields: its name, then the dropdown of modifiers and Stash's editor for its value on the same line,
 * wrapping onto the next where there isn't room, then, once set, a button clearing it. A field picking entities with a
 * big editor (e.g. tags: see `editsInPopover`) shows what's picked, with an edit button opening Stash's editor for it
 * in a popover.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function FilterField({ label, criterion, isSet, changed, setCriterion, clear, revert }: Props) {
  const modifierOptions = getModifierOptions(criterion);
  const inPopover = editsInPopover(criterion);
  const [placement, setPlacement] = useState<"top" | "bottom">("bottom");
  // Stash's picker for galleries, groups or scenes: on a line of its own below the name, as it's wide
  const valueBelow = isEntityCriterion(criterion) && !inPopover && hasValue(criterion);

  function setModifier(modifier: ModifierCriterion<CriterionValue>["modifier"]) {
    const changedCriterion = (criterion as ModifierCriterion<CriterionValue>).clone();
    changedCriterion.modifier = modifier;
    setCriterion(changedCriterion);
  }

  return (
    <div
      className={cx("filter-field", { "is-set": isSet, changed, "value-below": valueBelow })}
      data-criterion={criterion.criterionOption.type}
    >
      {/* The dot's in the name, so it's level with the name's line, however tall the field */}
      <span className="field-label">
        {changed && <ChangedDot label={label} revert={revert} />}
        {label}
      </span>
      {modifierOptions && (
        <span className="field-modifier">
          <ModifierDropdown
            criterionType={criterion.criterionOption.type}
            options={modifierOptions}
            value={(criterion as ModifierCriterion<CriterionValue>).modifier}
            onChanged={setModifier}
          />
        </span>
      )}
      {!hasValue(criterion) ? (
        // Nothing more to it than its modifier (e.g. "is null"), but taking the room a value would, so its clear
        // button stays put
        <span className="field-value" />
      ) : inPopover ? (
        // What's picked and the edit button, one button: tapping either opens the editor
        <PopoverPanel
          className="FilterFieldPopover outlined"
          // Below the field, or above it nearer the screen's foot, as an editor opened from it, rather than over the
          // fields beside it
          placement={placement}
          content={<CriterionValueEditor criterion={criterion} setCriterion={setCriterion} label={label} />}
        >
          {({ onClick, ref }) => (
            <button
              type="button"
              className="field-value entity-summary"
              aria-label={`Edit ${label}`}
              title="Edit"
              onClick={(event) => {
                // Whichever side has more room
                const { top, bottom } = event.currentTarget.getBoundingClientRect();
                setPlacement(top > window.innerHeight - bottom ? "top" : "bottom");
                onClick(event);
              }}
            >
              <EntitySummary
                criterion={criterion}
                trailing={
                  // The same as the channels' edit buttons. What the popover's placed by, so its arrow points at it
                  <span ref={ref} className="entity-edit btn btn-link" aria-hidden>
                    <FontAwesomeIcon icon={faPenToSquare} />
                  </span>
                }
              />
            </button>
          )}
        </PopoverPanel>
      ) : (
        <span className="field-value">
          <CriterionValueEditor criterion={criterion} setCriterion={setCriterion} label={label} />
        </span>
      )}
      {isSet && <ClearButton clear={clear} />}
    </div>
  );
}

/**
 * The mark of a field changed since it was saved, in the margin: a dot, turning on hover (or focus) into a button putting
 * the field back as it's saved
 */
export function ChangedDot({ label, revert }: { label: string; revert: () => void }) {
  return (
    <button
      type="button"
      className="changed-dot"
      title="Changed since it was saved: revert it"
      aria-label={`Revert ${label}`}
      onClick={revert}
    >
      <ArrowCounterclockwise className="revert-icon" aria-hidden />
    </button>
  );
}

/**
 * What an entity criterion has picked, as chips: those excluded struck through. Nothing while it's unset. Then
 * `trailing`, kept on the same line as the last thing shown (`.entity-last`), so it never wraps onto a line alone.
 */
function EntitySummary({ criterion, trailing }: { criterion: Criterion; trailing: React.ReactNode }) {
  const intl = useIntl();
  const raw = (criterion as ModifierCriterion<CriterionValue>).value as
    | ILabeledId[]
    | { items?: ILabeledId[]; excluded?: ILabeledId[]; depth?: number }
    | undefined;
  // Groups, galleries and the like are a list of what's picked; tags and the like have what's excluded too
  const value = Array.isArray(raw) ? { items: raw } : raw;
  const items = value?.items ?? [];
  const excluded = value?.excluded ?? [];
  const shown =
    !items.length && !excluded.length
      ? criterion.isValid()
        ? [
            <span key="label" className="entity-summary-text">
              {criterion.getLabel(intl)}
            </span>,
          ]
        : []
      : [
          ...items.map((item) => (
            <span key={item.id} className="tag-item badge badge-secondary">
              {item.label}
            </span>
          )),
          ...excluded.map((item) => (
            <span key={`excluded-${item.id}`} className="tag-item badge badge-secondary excluded">
              {item.label}
            </span>
          )),
          ...(!!value && "depth" in value && !!value.depth
            ? [
                <span key="depth" className="entity-summary-text text-muted">
                  + sub-tags
                </span>,
              ]
            : []),
        ];
  return (
    <span className="entity-chips">
      {shown.slice(0, -1)}
      <span className="entity-last">
        {shown.at(-1)}
        {trailing}
      </span>
    </span>
  );
}
