import React, { useEffect, useId, useMemo, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { CheckCircleFill, DashLg, PlusLg, XCircle, XCircleFill } from "react-bootstrap-icons";
import { CriterionModifier, useFindTagsForSelectQuery } from "stash-ui/dist/src/core/generated-graphql";
import type { TagsCriterion } from "stash-ui/dist/src/models/list-filter/criteria/tags";
import type { IHierarchicalLabelValue, ILabeledId } from "stash-ui/dist/src/models/list-filter/types";
import { sortByRelevance } from "stash-ui/dist/src/utils/query";
import { SearchInput } from "../../../shared/components/SearchInput";

type Props = {
  criterion: TagsCriterion;
  setCriterion: (criterion: TagsCriterion) => void;
};

/** How long typing has to pause before the tags are searched for, as Stash's picker waits */
const SEARCH_DELAY = 250;

/**
 * The tags a tag field (tags, performer tags, a marker's scene tags) picks, in place of Stash's `TagsFilter`: a search
 * for tags, those picked (included, or excluded unless it's "includes exactly") and then those found, in Stash's style,
 * and below them whether sub-tags count too, and how far down. Its modifier is the field's dropdown, so this has none of
 * the "(Any)", "(Only)" entries Stash's mixes in among the tags, nor its checkbox for sub-tags at the top.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function TagsEditor({ criterion, setCriterion }: Props) {
  const [typed, setTyped] = useState("");
  const query = useDelayedValue(typed, SEARCH_DELAY);
  const results = useTagSearch(query);

  const { items, excluded } = criterion.value;
  const canExclude = criterion.modifier !== CriterionModifier.Equals;
  const unpicked = useMemo(
    () =>
      results.filter(
        (tag) => !items.some((item) => item.id === tag.id) && !excluded.some((item) => item.id === tag.id),
      ),
    [results, items, excluded],
  );

  function change(changeValue: (value: IHierarchicalLabelValue) => Partial<IHierarchicalLabelValue>) {
    const changed = criterion.clone();
    changed.value = { ...changed.value, ...changeValue(changed.value) };
    setCriterion(changed);
  }
  function pick(tag: ILabeledId, exclude: boolean) {
    change((value) => (exclude ? { excluded: [...value.excluded, tag] } : { items: [...value.items, tag] }));
    setTyped("");
  }
  function unpick(tag: ILabeledId) {
    change((value) => ({
      items: value.items.filter((item) => item.id !== tag.id),
      excluded: value.excluded.filter((item) => item.id !== tag.id),
    }));
  }

  return (
    <div className="TagsEditor">
      <SearchInput
        value={typed}
        onChange={setTyped}
        placeholder="Search…"
        aria-label="Search for tags"
        onKeyDown={(event) => {
          // As in Stash's: the only one found is picked
          if (event.key === "Enter" && unpicked.length === 1) pick(unpicked[0], false);
        }}
      />
      <ul className="tags-editor-list">
        {byLabel(items).map((tag) => (
          <PickedTag key={tag.id} tag={tag} unpick={unpick} />
        ))}
        {byLabel(excluded).map((tag) => (
          <PickedTag key={tag.id} tag={tag} excluded unpick={unpick} />
        ))}
        {unpicked.map((tag) => (
          <li key={tag.id} className="unpicked-tag">
            <button type="button" className="tag-include" onClick={() => pick(tag, false)}>
              <PlusLg className="include-icon" aria-hidden />
              <span className="tag-label">{tag.label}</span>
            </button>
            {canExclude && (
              <Button
                variant="link"
                className="tag-exclude"
                aria-label={`Exclude ${tag.label}`}
                onClick={() => pick(tag, true)}
              >
                <span className="tag-exclude-text">exclude</span>
                <DashLg aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <SubTagsDepth depth={criterion.value.depth} setDepth={(depth) => change(() => ({ depth }))} />
    </div>
  );
}

/** A tag picked (included, or excluded), removed when it's clicked */
function PickedTag({
  tag,
  excluded = false,
  unpick,
}: {
  tag: ILabeledId;
  excluded?: boolean;
  unpick: (tag: ILabeledId) => void;
}) {
  return (
    <li className={excluded ? "excluded-tag" : "picked-tag"}>
      <button
        type="button"
        className="tag-include"
        aria-label={`Remove ${tag.label}`}
        title="Remove"
        onClick={() => unpick(tag)}
      >
        {excluded ? (
          <XCircleFill className="picked-icon exclude-icon" aria-hidden />
        ) : (
          <CheckCircleFill className="picked-icon include-icon" aria-hidden />
        )}
        <XCircle className="remove-icon" aria-hidden />
        <span className="tag-label">{tag.label}</span>
      </button>
    </li>
  );
}

/**
 * Each way sub-tags can match, by Stash's depth: 1 for a tag's own sub-tags, -1 for every sub-tag however far down,
 * otherwise how many steps down (0, none, is the switch turned off)
 */
type DepthChoice = "direct" | "all" | "some";

/**
 * Which way the depth is chosen, as the dropdown says: 1 is "direct" unless it was typed as a number of steps
 * (`someChosen`), which it can be too
 */
function depthChoice(depth: number, someChosen: boolean): DepthChoice {
  return depth < 0 ? "all" : depth === 1 && !someChosen ? "direct" : "some";
}

/** How many steps down a number's given for at first: one step is the tag's own sub-tags, an option of its own */
const DEFAULT_STEPS = 2;

/**
 * Whether a tag's sub-tags match as it does: a switch, and once it's on, below it, set in, how far down (a dropdown, and
 * a box for how many steps)
 */
function SubTagsDepth({ depth, setDepth }: { depth: number; setDepth: (depth: number) => void }) {
  const id = useId();
  // Whether "up to..." was chosen, so 1 typed in its box keeps it chosen rather than turning into "Direct sub-tags only"
  const [someChosen, setSomeChosen] = useState(false);
  const choice = depthChoice(depth, someChosen);
  // What's typed, kept while it's not a number of steps (e.g. emptied to type another)
  const [steps, setSteps] = useState(depth > 1 ? String(depth) : String(DEFAULT_STEPS));
  useEffect(() => {
    if (depth > 0 && choice === "some") setSteps((steps) => (Number(steps) === depth ? steps : String(depth)));
  }, [depth, choice]);
  // How far down they matched before the switch was turned off, to match as far again when it's turned back on: every
  // sub-tag at first, as Stash's checkbox does
  const [lastDepth, setLastDepth] = useState(depth !== 0 ? depth : -1);
  useEffect(() => {
    if (depth !== 0) setLastDepth(depth);
  }, [depth]);

  return (
    <div className="sub-tags-depth">
      <Form.Check
        type="switch"
        id={`${id}-switch`}
        label="Also match sub-tags"
        checked={depth !== 0}
        onChange={(event) => setDepth(event.target.checked ? lastDepth : 0)}
      />
      {depth !== 0 && (
        <Form.Control
          as="select"
          className="btn-secondary"
          aria-label="Which sub-tags"
          value={choice}
          onChange={(event) => {
            const chosen = event.target.value as DepthChoice;
            setSomeChosen(chosen === "some");
            setDepth(
              {
                direct: 1,
                all: -1,
                some: Math.max(1, Number(steps) || DEFAULT_STEPS),
              }[chosen],
            );
          }}
        >
          <option value="direct">Direct sub-tags only</option>
          <option value="all">Any descending sub-tags</option>
          <option value="some">Descending sub-tags up to...</option>
        </Form.Control>
      )}
      {depth !== 0 && choice === "some" && (
        <span className="sub-tags-steps">
          <Form.Control
            type="number"
            className="btn-secondary"
            min={1}
            aria-label="Steps down to match sub-tags"
            value={steps}
            onChange={(event) => {
              setSteps(event.target.value);
              const typed = parseInt(event.target.value, 10);
              if (typed >= 1) setDepth(typed);
            }}
          />
          steps down
        </span>
      )}
    </div>
  );
}

/** The tags matching what's searched for, by relevance as Stash's picker has them, kept while the next search loads */
function useTagSearch(query: string): ILabeledId[] {
  const { data, loading } = useFindTagsForSelectQuery({ variables: { filter: { q: query, per_page: 200 } } });
  const [results, setResults] = useState<ILabeledId[]>([]);
  useEffect(() => {
    if (loading) return;
    const found = sortByRelevance(
      query,
      data?.findTags.tags ?? [],
      (tag) => tag.name,
      (tag) => tag.aliases,
    );
    setResults(found.map((tag) => ({ id: tag.id, label: tag.name })));
  }, [data, loading, query]);
  return results;
}

/** The value, once it's stopped changing for `delay` ms */
function useDelayedValue<T>(value: T, delay: number) {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return delayed;
}

function byLabel(tags: ILabeledId[]) {
  return [...tags].sort((a, b) => a.label.localeCompare(b.label));
}
