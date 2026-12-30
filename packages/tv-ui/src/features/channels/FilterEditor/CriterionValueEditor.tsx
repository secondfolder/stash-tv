import React from "react";
import { CriterionModifier } from "stash-ui/dist/src/core/generated-graphql";
import {
  BooleanCriterion,
  type Criterion,
  type CriterionValue,
  DateCriterion,
  DurationCriterion,
  IHierarchicalLabeledIdCriterion,
  ILabeledIdCriterion,
  ModifierCriterion,
  NumberCriterion,
  StringBooleanCriterion,
  TimestampCriterion,
} from "stash-ui/dist/src/models/list-filter/criteria/criterion";
import {
  criterionIsDateValue,
  criterionIsHierarchicalLabelValue,
  criterionIsNumberValue,
  criterionIsStashIDValue,
  criterionIsTimestampValue,
} from "stash-ui/dist/src/models/list-filter/types";
import { CountryCriterion } from "stash-ui/dist/src/models/list-filter/criteria/country";
import { StashIDCriterion } from "stash-ui/dist/src/models/list-filter/criteria/stash-ids";
import { RatingCriterion } from "stash-ui/dist/src/models/list-filter/criteria/rating";
import { PerformersCriterion } from "stash-ui/dist/src/models/list-filter/criteria/performers";
import { StudiosCriterion } from "stash-ui/dist/src/models/list-filter/criteria/studios";
import { TagsCriterion } from "stash-ui/dist/src/models/list-filter/criteria/tags";
import { DuplicatedCriterion, PhashCriterion } from "stash-ui/dist/src/models/list-filter/criteria/phash";
import { PathCriterion } from "stash-ui/dist/src/models/list-filter/criteria/path";
import { CustomFieldsCriterion } from "stash-ui/dist/src/models/list-filter/criteria/custom-fields";
import { CustomFieldsEditor } from "./CustomFieldsEditor";
import { FolderCriterion, ParentFolderCriterion } from "stash-ui/dist/src/models/list-filter/criteria/folder";
import {
  AverageResolutionCriterion,
  ResolutionCriterion,
} from "stash-ui/dist/src/models/list-filter/criteria/resolution";
import { OptionSelect } from "./OptionSelect";
import { YesNo } from "./YesNo";
import { DuplicatedEditor } from "./DuplicatedEditor";
import { ResolutionSlider } from "./ResolutionSlider";
import { TagsEditor } from "./TagsEditor";
import {
  CountrySelect,
  DateFilter,
  DurationFilter,
  FolderFilter,
  HierarchicalLabelValueFilter,
  InputFilter,
  LabeledIdFilter,
  NumberFilter,
  OptionListFilter,
  PathFilter,
  PerformersFilter,
  PhashFilter,
  RatingFilter,
  StashIDFilter,
  StudiosFilter,
  TimestampFilter,
} from "stash-ui/wrappers/components/CriterionEditors";

/*
 * Which of Stash's editors a criterion's value gets, as Stash's `CriterionEditor` picks them, but for a resolution (a
 * slider), a choice of one of a list (a dropdown), which Stash shows as radio buttons, yes or no ("Yes | No", for
 * each of Duplicated's options too), and tags (`TagsEditor`). That component isn't
 * reused because it shows the modifiers as a row of buttons, where the filter editor has a dropdown on the field's line.
 * Keep these in step with it when updating Stash.
 */

/**
 * Whether Stash's editor for the criterion picks the modifier itself, as it does for performers, studios and folders
 * (Stash's own dialog hides the modifiers for those). Tags did too, among the tags ("(Any)", "(Only)"…), but have an
 * editor of our own (`TagsEditor`), so their modifier's in the field's dropdown, as any other field's is.
 */
function picksOwnModifier(criterion: Criterion) {
  return (
    criterion instanceof PerformersCriterion ||
    criterion instanceof StudiosCriterion ||
    criterion instanceof FolderCriterion ||
    criterion instanceof ParentFolderCriterion
  );
}

/**
 * Whether the criterion picks entities (e.g. tags, groups) by searching for them. Stash's editors for those are tall,
 * or search Stash as soon as they're shown, so the filter editor shows what's picked and opens the editor on use.
 */
export function isEntityCriterion(criterion: Criterion) {
  return (
    picksOwnModifier(criterion) ||
    criterion instanceof ILabeledIdCriterion ||
    criterion instanceof IHierarchicalLabeledIdCriterion
  );
}

/**
 * Fields picking entities whose editor's shown on their line, always: Stash's editors for these are just a box picking
 * them. Every other entity field's opens in a popover.
 */
const INLINE_ENTITY_TYPES = new Set(["galleries", "groups", "scenes"]);

/**
 * Whether the criterion picks entities with an editor too big to show on its line (e.g. tags, with their sub-tags and
 * excluded tags), so it's opened in a popover
 */
export function editsInPopover(criterion: Criterion) {
  return isEntityCriterion(criterion) && !INLINE_ENTITY_TYPES.has(criterion.criterionOption.type);
}

/** Whether the criterion has a value to edit with its modifier: not one only saying whether something's set */
export function hasValue(criterion: Criterion) {
  if (picksOwnModifier(criterion) || !(criterion instanceof ModifierCriterion)) return true;
  return criterion.modifier !== CriterionModifier.IsNull && criterion.modifier !== CriterionModifier.NotNull;
}

/**
 * Whether the criterion's own editor is all there is to it, with no modifier (e.g. yes or no). Its editor's shown in
 * place of the dropdown of modifiers.
 */
export function hasOwnEditorOnly(criterion: Criterion) {
  return (
    criterion instanceof BooleanCriterion ||
    criterion instanceof DuplicatedCriterion ||
    criterion instanceof CustomFieldsCriterion ||
    !(criterion instanceof ModifierCriterion)
  );
}

/** The modifiers to pick from in the criterion's dropdown, if it has a choice of them */
export function getModifierOptions(criterion: Criterion): CriterionModifier[] | undefined {
  if (hasOwnEditorOnly(criterion) || picksOwnModifier(criterion)) return undefined;
  const { modifierOptions } = (criterion as ModifierCriterion<CriterionValue>).modifierCriterionOption();
  return modifierOptions && modifierOptions.length > 1 ? modifierOptions : undefined;
}

/** Whether the criterion's true or false (e.g. organised, has markers), chosen with `YesNo` */
export function isYesNoCriterion(criterion: Criterion): criterion is BooleanCriterion | StringBooleanCriterion {
  return criterion instanceof BooleanCriterion || criterion instanceof StringBooleanCriterion;
}

type Props = {
  criterion: Criterion;
  setCriterion: (criterion: Criterion) => void;
  /** The field's name, for an editor needing one of its own (e.g. a group of buttons, for screen readers) */
  label: string;
};

/** Stash's editor for the criterion's value, without its modifier (see `getModifierOptions`) */
export function CriterionValueEditor({ criterion, setCriterion, label }: Props) {
  if (isYesNoCriterion(criterion)) {
    return (
      <YesNo
        label={label}
        value={criterion.value === "true" ? true : criterion.value === "false" ? false : undefined}
        onChange={(value) => {
          const changed = criterion.clone();
          changed.value = String(value);
          setCriterion(changed);
        }}
      />
    );
  }
  if (criterion instanceof DuplicatedCriterion) {
    return <DuplicatedEditor criterion={criterion} setCriterion={setCriterion} />;
  }
  if (criterion instanceof CustomFieldsCriterion) {
    return <CustomFieldsEditor criterion={criterion} setCriterion={setCriterion} />;
  }
  if (!(criterion instanceof ModifierCriterion)) return null;

  const modifierCriterion = criterion as ModifierCriterion<CriterionValue>;
  function onValueChanged(value: CriterionValue) {
    const changed = modifierCriterion.clone();
    changed.value = value;
    setCriterion(changed);
  }

  if (criterion instanceof StashIDCriterion) {
    return <StashIDFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof PerformersCriterion) {
    return <PerformersFilter criterion={criterion} setCriterion={setCriterion} />;
  }
  if (criterion instanceof StudiosCriterion) {
    return <StudiosFilter criterion={criterion} setCriterion={setCriterion} />;
  }
  if (criterion instanceof FolderCriterion || criterion instanceof ParentFolderCriterion) {
    return <FolderFilter criterion={criterion} setCriterion={setCriterion} />;
  }
  // Whether something's set or not has no value
  if (criterion.modifier === CriterionModifier.IsNull || criterion.modifier === CriterionModifier.NotNull) return null;

  if (criterion instanceof TagsCriterion) {
    return <TagsEditor criterion={criterion} setCriterion={setCriterion} />;
  }

  if (criterion instanceof ILabeledIdCriterion) {
    return <LabeledIdFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof IHierarchicalLabeledIdCriterion) {
    return <HierarchicalLabelValueFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof ResolutionCriterion || criterion instanceof AverageResolutionCriterion) {
    return <ResolutionSlider criterion={modifierCriterion} onValueChanged={onValueChanged} />;
  }
  const { options } = modifierCriterion.modifierCriterionOption();
  const { value } = modifierCriterion;
  if (
    options &&
    !criterionIsHierarchicalLabelValue(value) &&
    !criterionIsNumberValue(value) &&
    !criterionIsStashIDValue(value) &&
    !criterionIsDateValue(value) &&
    !criterionIsTimestampValue(value)
  ) {
    return Array.isArray(value) ? (
      <OptionListFilter criterion={modifierCriterion} setCriterion={setCriterion} />
    ) : (
      // One of a list: a dropdown, not Stash's radio buttons (a line for each of them)
      <OptionSelect criterion={modifierCriterion} onValueChanged={onValueChanged} />
    );
  }
  if (criterion instanceof PathCriterion) return <PathFilter criterion={criterion} onValueChanged={onValueChanged} />;
  if (criterion instanceof DurationCriterion) {
    return <DurationFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof DateCriterion) return <DateFilter criterion={criterion} onValueChanged={onValueChanged} />;
  if (criterion instanceof TimestampCriterion) {
    return <TimestampFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof NumberCriterion) {
    return <NumberFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof RatingCriterion) {
    return <RatingFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (criterion instanceof PhashCriterion) {
    return <PhashFilter criterion={criterion} onValueChanged={onValueChanged} />;
  }
  if (
    criterion instanceof CountryCriterion &&
    (criterion.modifier === CriterionModifier.Equals || criterion.modifier === CriterionModifier.NotEquals)
  ) {
    return <CountrySelect value={criterion.value} onChange={onValueChanged} menuPortalTarget={document.body} />;
  }
  return <InputFilter criterion={modifierCriterion} onValueChanged={onValueChanged} />;
}
