import React from "react";
import { Button } from "react-bootstrap";
import { MarkdownPage } from "stash-ui/dist/src/components/Shared/MarkdownPage";
import { useShortcutBindings } from "../../hooks/useKeyboardShortcuts";
import { useGlobalState } from "../../store/globalState";
import { shortcutHelpMarkdown } from "./help-text";
import "./KeyboardShortcutsList.css";

/**
 * Every keyboard shortcut, with the user's own keys, and a button to change them: the guide's Shortcuts page.
 *
 * @see docs/keyboard-shortcuts.md § "Help text"
 */
export function KeyboardShortcutsList({ onEdit }: { onEdit: () => void }) {
  const bindings = useShortcutBindings();
  const ratingSystem = useGlobalState(state => state.ratingSystem);
  // MarkdownPage only takes a URL to fetch, so hand it the text as a data URL
  const pageUrl = `data:text/markdown;charset=utf-8,${encodeURIComponent(shortcutHelpMarkdown(bindings, ratingSystem))}`;

  return <section className="KeyboardShortcutsList" aria-label="Keyboard Shortcuts">
    <div className="list">
      {/* MarkdownPage only fetches once, so remount it if the content changes */}
      <MarkdownPage key={pageUrl} page={pageUrl} />
    </div>
    <Button variant="secondary" onClick={onEdit}>Edit shortcuts</Button>
  </section>;
}
