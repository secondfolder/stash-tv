import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import cx from "classnames";
import { useIntl } from "react-intl";
import { Form } from "react-bootstrap";
import type { SortDirectionEnum } from "stash-ui/dist/src/core/generated-graphql";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import type { Criterion, CriterionOption } from "stash-ui/dist/src/models/list-filter/criteria/criterion";
import type { ListFilterModel } from "stash-ui/dist/src/models/list-filter/filter";
import type { TemporaryFilter } from "../channel-config";
import { useFlowColumns } from "./useFlowColumns";
import { filterFromModel, getChangedCriteria, isSameFilter, makeFilterModel } from "../channel-drafts";
import { groupFields } from "./field-groups";
import { sortDirections } from "./sort-directions";
import { ChangedDot, FilterField } from "./FilterField";
import { ClearButton } from "./ClearButton";
import { SearchInput } from "../../../shared/components/SearchInput";
import "./FilterEditor.scss";
import { useStableCallback } from "../../../shared/hooks/useStableCallback";

/**
 * How many columns a group can carry on into, each starting by saying it's the group continued: as many as there can be
 * columns, bar the one it starts in
 */
const MAX_CONTINUED = 4;

/** How long after the last key typed in a field the filter's shown, so typing doesn't reload the feed every key */
const TYPING_DELAY_MS = 400;

/** Input types typed in, rather than picked from (as a checkbox or a range is) */
const TYPED_INPUT_TYPES = new Set(["text", "search", "number", "email", "url", "tel", "password", ""]);

/** Whether an `input` event's from typing in a box: a textarea, or a text-like input (not a checkbox, a range...) */
function isTyping(target: EventTarget) {
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && TYPED_INPUT_TYPES.has(target.getAttribute("type") ?? "");
}

type Props = {
  filter: TemporaryFilter;
  /** The filter as it's saved, to mark the fields that differ from it */
  baseline?: TemporaryFilter;
  onChange: (filter: TemporaryFilter) => void;
  className?: string;
  /** How many columns the fields are laid out in (see `useFlowColumns()`); 1 if not given */
  columns?: number;
  /** Which side the columns are against while their number changes (see `useFlowColumns()`) */
  columnsAnchor?: "start" | "end";
  /** The element whose width changes with the number of columns, which their change follows (see `useFlowColumns()`) */
  getColumnsWidthSource?: () => HTMLElement | null | undefined;
  /**
   * Where to put the box finding a field and the "Only show set" switch (e.g. a header that stays put as the fields
   * scroll), rather than above the fields; null while it isn't there yet
   */
  findBarContainer?: HTMLElement | null;
  /** Only what it's sorted by, not the fields filtering it (e.g. for an "All scenes" channel, which keeps only its order) */
  orderOnly?: boolean;
  /**
   * Fields not to show, by criterion type, or "sort" and "search" for what it's sorted by and its search term (e.g. for a
   * scene filter finding the scenes to show markers from, which has no search term or order of its own, and only finds
   * scenes with markers)
   */
  hiddenFields?: readonly string[];
  /**
   * Fields of the caller's own, each in a group (by its title) among the filter's fields, in its place alphabetically:
   * e.g. a marker channel's scene filter, which is the channel's rather than the filter's. Not shown with `orderOnly`.
   */
  extraFields?: readonly ExtraField[];
};

/** A field of the caller's own (see `extraFields`), which renders it, e.g. as a `PlainField` */
export type ExtraField = { key: string; label: string; group: string; isSet: boolean; render: () => React.ReactNode };

const waitingChangeFlushers = new Set<() => void>();

/**
 * Pass on any change still waiting in an open `FilterEditor` (changes wait for a pause in editing), so what's saved
 * straight after is the filter as it's been edited. Saving a moment after a change (e.g. just after renaming it, which
 * isn't held back) left the change out.
 */
export function passOnWaitingChanges() {
  for (const flush of waitingChangeFlushers) flush();
}

/**
 * Every field of a filter, grouped (in each, alphabetically), each on a line with its modifier as a dropdown and Stash's
 * editor for its value, so they're set without first adding them (as Stash's "Edit Filter" dialog needs). What it's
 * sorted by is above them all, as it orders what the filter finds rather than filtering it. A box finds a field by
 * name, and "Only show set" shows only those in the filter.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function FilterEditor({
  filter,
  baseline,
  onChange,
  className,
  columns = 1,
  columnsAnchor = "start",
  getColumnsWidthSource = () => null,
  findBarContainer,
  orderOnly = false,
  hiddenFields = [],
  extraFields = [],
}: Props) {
  const groupsRef = useRef<HTMLDivElement>(null);
  useFlowColumns(groupsRef, { columns, anchor: columnsAnchor, getWidthSource: getColumnsWidthSource });
  const intl = useIntl();
  const { configuration } = useConfigurationContext();
  const sfwContentMode = !!configuration?.interface.sfwContentMode;

  const [edited, setEdited] = useState(filter);
  // Criteria being set that aren't complete yet (e.g. a modifier picked, but no value), so aren't in the filter
  const [incomplete, setIncomplete] = useState<Record<string, Criterion>>({});
  const [query, setQuery] = useState("");
  const [setOnly, setSetOnly] = useState(false);
  const setOnlyId = useId();

  // Changes typed are passed on after a pause, any other at once (`latest` is what's being edited, `passedOn` the last
  // passed on). Stash's editors only give the changed criterion, so typing's told by the event it came from: an `input`
  // event from a box typed in, seen on its way down (`typing`, for the rest of that event). A filter
  // given that isn't the last passed on (e.g. reverted) replaces what's being edited, unless it's only been renamed
  // (e.g. in the editor's header), when the change waiting to be passed on is kept, under the new name.
  const latest = useRef(filter);
  const passedOn = useRef(filter);
  const pendingChange = useRef<ReturnType<typeof setTimeout>>();
  const typing = useRef(false);
  function noteInput(event: React.FormEvent) {
    if (!isTyping(event.target)) return;
    typing.current = true;
    setTimeout(() => {
      typing.current = false;
    });
  }
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (isSameFilter(filter, passedOn.current)) return;
    const renamedOnly = isSameFilter({ ...filter, name: "" }, { ...passedOn.current, name: "" });
    passedOn.current = filter;
    if (renamedOnly) {
      latest.current = { ...latest.current, name: filter.name };
      setEdited(latest.current);
      return;
    }
    clearTimeout(pendingChange.current);
    pendingChange.current = undefined;
    latest.current = filter;
    setEdited(filter);
    setIncomplete({});
  }, [filter]);
  const passOn = useStableCallback(() => {
    clearTimeout(pendingChange.current);
    pendingChange.current = undefined;
    passedOn.current = latest.current;
    onChangeRef.current(latest.current);
  });
  // A change still waiting when closed is passed on rather than lost
  useEffect(
    () => () => {
      if (pendingChange.current !== undefined) passOn();
    },
    [],
  );
  // And when what's edited is saved (see `passOnWaitingChanges()`)
  useEffect(() => {
    const flush = () => {
      if (pendingChange.current !== undefined) passOn();
    };
    waitingChangeFlushers.add(flush);
    return () => {
      waitingChangeFlushers.delete(flush);
    };
  }, []);

  function change(model: ListFilterModel) {
    latest.current = filterFromModel(model, latest.current.name);
    setEdited(latest.current);
    clearTimeout(pendingChange.current);
    if (typing.current) pendingChange.current = setTimeout(passOn, TYPING_DELAY_MS);
    else passOn();
  }

  const model = useMemo(() => makeFilterModel(edited, configuration), [edited, configuration]);

  const options = useMemo(() => model.options.criterionOptions.filter((option) => !option.hidden), [model.options]);
  const labelOf = (option: CriterionOption) =>
    intl.formatMessage({ id: sfwContentMode ? (option.sfwMessageID ?? option.messageID) : option.messageID });

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new filter's criteria are new objects, so unset ones are made afresh only when the mode changes
  const unsetCriteria = useMemo(
    () => new Map<string, Criterion>(options.map((option) => [option.type, model.makeCriterion(option.type)])),
    [model.mode, options],
  );
  const setCriteria = new Map(model.criteria.map((criterion) => [criterion.criterionOption.type as string, criterion]));
  const changedCriteria = baseline ? getChangedCriteria(edited, baseline) : new Set<string>();

  function setCriterion(criterion: Criterion) {
    const type = criterion.criterionOption.type;
    const next = model.clone();
    const others = next.criteria.filter((c) => c.criterionOption.type !== type);
    // As Stash's own dialog: a criterion is in the filter once it's complete
    next.criteria = criterion.isValid() ? [...others, criterion] : others;
    setIncomplete(({ [type]: _previous, ...rest }) => (criterion.isValid() ? rest : { ...rest, [type]: criterion }));
    change(next);
  }

  function clearCriterion(type: string) {
    const next = model.clone();
    next.criteria = next.criteria.filter((c) => c.criterionOption.type !== type);
    setIncomplete(({ [type]: _cleared, ...rest }) => rest);
    change(next);
  }

  // The filter as it's saved, as a model, to put a field back as it was
  const baselineModel = useMemo(() => baseline && makeFilterModel(baseline, configuration), [baseline, configuration]);

  /** Put the criterion back as it's saved: as it was, or unset if it wasn't set */
  function revertCriterion(type: string) {
    const saved = baselineModel?.criteria.find((c) => c.criterionOption.type === type);
    const next = model.clone();
    next.criteria = [
      ...next.criteria.filter((c) => c.criterionOption.type !== type),
      ...(saved ? [saved.clone()] : []),
    ];
    setIncomplete(({ [type]: _reverted, ...rest }) => rest);
    change(next);
  }

  const normalizedQuery = query.trim().toLowerCase();
  const isShown = (type: string, label: string) =>
    !hiddenFields.includes(type) &&
    (!setOnly ||
      setCriteria.has(type) ||
      type in incomplete ||
      extraFields.some((field) => field.key === type && field.isSet)) &&
    (!normalizedQuery || label.toLowerCase().includes(normalizedQuery));

  const groups = groupFields(
    model.mode,
    options.map((option) => option.type),
  );
  for (const field of extraFields) {
    if (!groups.some((group) => group.title === field.group)) groups.push({ title: field.group, types: [] });
  }
  const optionsByType = new Map(options.map((option) => [option.type as string, option]));

  const findFilter = edited.find_filter ?? {};
  const baselineFindFilter = baseline?.find_filter ?? {};
  const searchLabel = "Search term";
  const sortLabel = "Sort by";
  const sortDirectionOptions = sortDirections(model.sortBy ?? model.options.defaultSortBy, {
    ascending: intl.formatMessage({ id: "ascending" }),
    descending: intl.formatMessage({ id: "descending" }),
  });
  const searchRow: PlainRow = {
    key: "search",
    label: searchLabel,
    isSet: !!model.searchTerm,
    changed: !!baseline && (findFilter.q || "") !== (baselineFindFilter.q || ""),
    control: (
      <Form.Control
        className="btn-secondary"
        aria-label={searchLabel}
        value={model.searchTerm}
        onChange={(event) => {
          const next = model.clone();
          next.searchTerm = event.target.value;
          change(next);
        }}
      />
    ),
    clear: () => {
      const next = model.clone();
      next.searchTerm = "";
      change(next);
    },
    revert: () => {
      const next = model.clone();
      next.searchTerm = baselineModel?.searchTerm ?? "";
      change(next);
    },
  };
  const sortRow: PlainRow = {
    key: "sort",
    label: sortLabel,
    // Always set: it isn't marked as a field that's been set
    isSet: false,
    clear: undefined,
    revert: () => {
      if (!baselineModel) return;
      const next = model.clone();
      next.sortBy = baselineModel.sortBy;
      next.sortDirection = baselineModel.sortDirection;
      next.randomSeed = baselineModel.randomSeed;
      change(next);
    },
    changed:
      !!baseline &&
      (findFilter.sort !== baselineFindFilter.sort || findFilter.direction !== baselineFindFilter.direction),
    // In the terms of what it's sorted by ("A → Z", "Newest first"…), and not there when it makes no difference
    modifier: sortDirectionOptions.length > 0 && (
      <Form.Control
        as="select"
        className="btn-secondary modifier-selector"
        value={model.sortDirection}
        aria-label="Sort direction"
        onChange={(event) => {
          const next = model.clone();
          next.sortDirection = event.target.value as SortDirectionEnum;
          change(next);
        }}
      >
        {sortDirectionOptions.map(({ direction, label }) => (
          <option key={direction} value={direction}>
            {label}
          </option>
        ))}
      </Form.Control>
    ),
    control: (
      <Form.Control
        as="select"
        className="btn-secondary"
        aria-label={sortLabel}
        value={model.sortBy ?? model.options.defaultSortBy}
        onChange={(event) => {
          const next = model.clone();
          next.sortBy = event.target.value;
          change(next);
        }}
      >
        {model.options.sortByOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {intl.formatMessage({ id: option.messageID })}
          </option>
        ))}
      </Form.Control>
    ),
  };

  const findBar = (
    <div className="FilterEditorFind">
      <SearchInput placeholder="Find a field…" aria-label="Find a field" value={query} onChange={setQuery} />
      <Form.Check
        type="switch"
        id={setOnlyId}
        className="set-only"
        label="Only show set"
        checked={setOnly}
        onChange={(event) => setSetOnly(event.target.checked)}
      />
    </div>
  );

  return (
    <div
      className={cx("FilterEditor", className, { narrowed: setOnly || !!normalizedQuery })}
      onInputCapture={noteInput}
    >
      {!orderOnly &&
        (findBarContainer === undefined ? findBar : findBarContainer && createPortal(findBar, findBarContainer))}
      <div className="filter-editor-groups" ref={groupsRef}>
        {isShown(sortRow.key, sortRow.label) && <PlainField row={sortRow} />}
        {!orderOnly &&
          groups.map((group, index) => {
            const fields: { key: string; label: string; render: () => React.ReactNode }[] = group.types
              .map((type) => ({ type, label: labelOf(optionsByType.get(type)!) }))
              .map(({ type, label }) => ({
                key: type,
                label,
                render: () => (
                  <FilterField
                    key={type}
                    label={label}
                    criterion={incomplete[type] ?? setCriteria.get(type) ?? unsetCriteria.get(type)!}
                    isSet={setCriteria.has(type)}
                    changed={changedCriteria.has(type)}
                    setCriterion={setCriterion}
                    clear={() => clearCriterion(type)}
                    revert={() => revertCriterion(type)}
                  />
                ),
              }));
            fields.push(
              ...extraFields
                .filter((field) => field.group === group.title)
                .map((field) => ({ key: field.key, label: field.label, render: field.render })),
            );
            // The search term searches what the first group's about (e.g. the scene's title and details)
            if (index === 0)
              fields.push({
                key: searchRow.key,
                label: searchRow.label,
                render: () => <PlainField key={searchRow.key} row={searchRow} />,
              });
            const shown = fields
              .filter((field) => isShown(field.key, field.label))
              .sort((a, b) => a.label.localeCompare(b.label));
            if (!shown.length) return null;
            return (
              <section key={group.title} className="field-group">
                <h3 className="field-group-title">{group.title}</h3>
                {shown.map((field) => field.render())}
                {/* Where it carries on into another column (placed by useFlowColumns()) */}
                {Array.from({ length: MAX_CONTINUED }, (_, index) => (
                  <div key={`continued-${index}`} className="field-group-continued" aria-hidden>
                    {group.title} <span className="continued-note">(continued)</span>
                  </div>
                ))}
              </section>
            );
          })}
      </div>
    </div>
  );
}

/** A line for something other than a criterion (the search term, the sort), with its control */
export type PlainRow = {
  key: string;
  label: string;
  isSet: boolean;
  changed: boolean;
  /** Shown in place of a criterion's modifier */
  modifier?: React.ReactNode;
  control: React.ReactNode;
  clear?: () => void;
  revert: () => void;
};

/** A field on a line of its own, as the filter's are, for what isn't a criterion (e.g. the search term, the order) */
export function PlainField({ row }: { row: PlainRow }) {
  return (
    <div className={cx("filter-field", { "is-set": row.isSet, changed: row.changed })} data-field={row.key}>
      <span className="field-label">
        {row.changed && <ChangedDot label={row.label} revert={row.revert} />}
        {row.label}
      </span>
      {row.modifier && <span className="field-modifier">{row.modifier}</span>}
      <span className="field-value">{row.control}</span>
      {row.isSet && row.clear && <ClearButton clear={row.clear} />}
    </div>
  );
}
