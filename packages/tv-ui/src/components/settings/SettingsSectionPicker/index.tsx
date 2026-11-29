import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "react-bootstrap-icons";
import cx from "classnames";
import { useGlobalState } from "../../../store/globalState";
import type { SettingsSection } from "../sections";
import "./SettingsSectionPicker.scss";

/**
 * The settings panel's header: the open section's title, which expands a list of every section over the settings to
 * choose another.
 *
 * @see docs/settings-panel.md
 */
export function SettingsSectionPicker({
  sections,
  activeSection,
  onSelect,
  titleId,
}: {
  sections: readonly { id: SettingsSection, title: string }[];
  activeSection: SettingsSection;
  onSelect: (section: SettingsSection) => void;
  /** For the open section's title, which names the section shown */
  titleId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const { showSettings } = useGlobalState();
  const activeTitle = sections.find(section => section.id === activeSection)?.title;

  // Collapsed again when the panel closes
  useEffect(() => setExpanded(false), [showSettings]);

  // Focusing the open section's item, once the list's expanded from the keyboard
  const focusItemFrameRef = useRef<number>();

  const collapse = ({ refocus = false } = {}) => {
    setExpanded(false);
    if (focusItemFrameRef.current !== undefined) cancelAnimationFrame(focusItemFrameRef.current);
    // Focus on an item would be lost as the list's hidden
    if (refocus || listRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
  };

  // While expanded, collapsed by Escape (or its backdrop being pressed, below)
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") collapse({ refocus: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  const items = () => [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];

  // Expanded from the keyboard, focus goes to the open section's item, from which the arrow keys move between them
  const expand = (event: React.MouseEvent) => {
    setExpanded(true);
    if (event.detail === 0) {
      // Once it's no longer hidden. Cancelled if it's collapsed again first, or it'd focus an item being hidden
      focusItemFrameRef.current = requestAnimationFrame(() => {
        focusItemFrameRef.current = undefined;
        items().find(item => item.getAttribute("aria-current") === "true")?.focus();
      });
    }
  };

  // The arrow keys, Home and End only move focus between the items: choosing one is Enter or Space
  const onListKeyDown = (event: React.KeyboardEvent) => {
    const all = items();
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

  return <div className={cx("SettingsSectionPicker", { expanded })}>
    {/* Dims the settings below the list, collapsing it when pressed */}
    <div className="section-picker-backdrop" onClick={() => collapse()} />
    {/* Above the backdrop: the title, and the list over the settings below it */}
    <div className="section-picker-bar">
      <button
        type="button"
        className="section-picker-toggle h3"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={expanded ? () => collapse() : expand}
        ref={toggleRef}
      >
        <span className="section-picker-title" id={titleId}>{activeTitle}</span>
        <ChevronDown className="section-picker-chevron" aria-hidden />
        <span className="sr-only">Choose a section</span>
      </button>
      {/* Collapsed by its grid row shrinking to nothing, so it can animate open to the height of what's in it */}
      <div className="section-picker-list" id={listId}>
        <ul aria-label="Settings sections" ref={listRef} onKeyDown={onListKeyDown}>
          {sections.map(section => <li key={section.id}>
            <button
              type="button"
              className={cx("section-picker-item", { active: section.id === activeSection })}
              aria-current={section.id === activeSection ? "true" : undefined}
              onClick={() => {
                onSelect(section.id);
                collapse();
              }}
            >
              {section.title}
            </button>
          </li>)}
        </ul>
      </div>
    </div>
  </div>
}
