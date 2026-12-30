import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "react-bootstrap-icons";
import cx from "classnames";
import "./TitlePicker.scss";
import { useStableCallback } from "../../hooks/useStableCallback";

export type TitlePickerItem<Id extends string> = { id: Id; title: React.ReactNode };

/**
 * A title that's also a menu: the chosen item's title with a chevron, which expands a list of every item below it,
 * over what's beside it, to choose another. Used for the settings' sections and the feed overview's channels. Where
 * its backdrop and list go, and their colours, are up to whoever uses it.
 *
 * @see docs/settings-panel.md § "Section picker"
 */
export function TitlePicker<Id extends string>({
  items,
  activeId,
  onSelect,
  title,
  titleId,
  toggleLabel,
  listLabel,
  collapseKey,
  className,
  toggleClassName,
}: {
  items: readonly TitlePickerItem<Id>[];
  activeId: Id | undefined;
  onSelect: (id: Id) => void;
  /** What the title shows: by default the chosen item's title */
  title?: React.ReactNode;
  /** For the title, to name what it's the title of */
  titleId?: string;
  /** What pressing the title does, for assistive tech (e.g. "Choose a section") */
  toggleLabel: string;
  listLabel: string;
  /** Collapsed again whenever this changes (e.g. the panel it's in closing) */
  collapseKey?: unknown;
  className?: string;
  toggleClassName?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const shownTitle = title ?? items.find((item) => item.id === activeId)?.title;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `collapseKey` changing is what collapses it
  useEffect(() => setExpanded(false), [collapseKey]);

  // Focusing the chosen item, once the list's expanded from the keyboard
  const focusItemFrameRef = useRef<number>();

  const collapse = useStableCallback(({ refocus = false } = {}) => {
    setExpanded(false);
    if (focusItemFrameRef.current !== undefined) cancelAnimationFrame(focusItemFrameRef.current);
    // Focus on an item would be lost as the list's hidden
    if (refocus || listRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
  });

  // While expanded, collapsed by Escape (or its backdrop being pressed, below)
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") collapse({ refocus: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  const buttons = () => [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];

  // Expanded from the keyboard, focus goes to the chosen item, from which the arrow keys move between them
  const expand = (event: React.MouseEvent) => {
    setExpanded(true);
    if (event.detail === 0) {
      // Once it's no longer hidden. Cancelled if it's collapsed again first, or it'd focus an item being hidden
      focusItemFrameRef.current = requestAnimationFrame(() => {
        focusItemFrameRef.current = undefined;
        buttons()
          .find((item) => item.getAttribute("aria-current") === "true")
          ?.focus();
      });
    }
  };

  // The arrow keys, Home and End only move focus between the items: choosing one is Enter or Space
  const onListKeyDown = (event: React.KeyboardEvent) => {
    const all = buttons();
    const index = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: (index + 1) % all.length,
      ArrowUp: (index - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    all[next]?.focus();
  };

  return (
    <div className={cx("TitlePicker", className, { expanded })}>
      {/* Dims what's below the list, collapsing it when pressed */}
      <div className="title-picker-backdrop" onClick={() => collapse()} />
      {/* Above the backdrop: the title, and the list below it */}
      <div className="title-picker-bar">
        <button
          type="button"
          className={cx("title-picker-toggle", toggleClassName)}
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={expanded ? () => collapse() : expand}
          ref={toggleRef}
        >
          <span className="title-picker-title" id={titleId}>
            {shownTitle}
          </span>
          <ChevronDown className="title-picker-chevron" aria-hidden />
          <span className="sr-only">{toggleLabel}</span>
        </button>
        {/* Uncovered from the top down by its clip-path, so it can animate open without anything in it moving */}
        <div className="title-picker-list" id={listId}>
          <ul aria-label={listLabel} ref={listRef} onKeyDown={onListKeyDown}>
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={cx("title-picker-item", { active: item.id === activeId })}
                  aria-current={item.id === activeId ? "true" : undefined}
                  onClick={() => {
                    onSelect(item.id);
                    collapse();
                  }}
                >
                  {item.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default TitlePicker;
