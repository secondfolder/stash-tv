import React, { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { XLg } from "react-bootstrap-icons";
import type { ButtonVariant } from "react-bootstrap/esm/types";
import cx from "classnames";
import { Modal } from "../containers/Modal";
import { useResizeObserver } from "../../hooks/useResizeObserver";
import "./CommandPalette.scss";

export type CommandPaletteItem = {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  /** Shown before its label, e.g. a thumbnail */
  icon?: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
};

export type CommandPaletteAction = {
  /** Its text, or with `icon`, its accessible name */
  label: string;
  /** Shown in place of its label */
  icon?: ReactNode;
  onClick: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  /** Whether the input is focused again after the action, to carry on typing (e.g. after clearing it) */
  focusInput?: boolean;
};

export type CommandPaletteProps = {
  show: boolean;
  /** Called on Escape or a click outside it */
  onClose: () => void;
  /** The palette's accessible name */
  label: string;
  /** Shown in the input while it's empty */
  placeholder: string;
  /** Text mode (when `inputContent` isn't given): the text field's value */
  query?: string;
  onQueryChange?: (query: string) => void;
  /**
   * Custom contents for the input in place of text (e.g. keys pressed), followed by a text field that only takes focus
   * and key presses: nothing's typed into it. Empty (null, false or an empty array) shows the placeholder
   */
  inputContent?: ReactNode;
  /** Fixed content always shown before `inputContent`, or before the placeholder while that's empty */
  inputContentBefore?: ReactNode;
  /** Fixed content shown after `inputContent` and the text cursor */
  inputContentAfter?: ReactNode;
  /** Every key pressed in the input, before the palette's own handling (moving through the items). Call `preventDefault()` to stop that */
  onInputKeyDown?: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** Every key let go of in the input */
  onInputKeyUp?: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** Read-only content before the input's own, e.g. an icon */
  inputPrefix?: ReactNode;
  /** Read-only content after the input's own */
  inputSuffix?: ReactNode;
  /**
   * Results under the input, already filtered by the caller. ↑ and ↓ move between them, Enter or a click picks one. The
   * first is highlighted to begin with, and again whenever what's typed changes
   */
  items?: CommandPaletteItem[];
  /** Shown above the results while there are any, saying what they are. It stays put as they scroll */
  itemsHeading?: ReactNode;
  /** A button at the end of `itemsHeading`, e.g. to clear what's listed */
  itemsHeadingAction?: CommandPaletteAction;
  /** Results that stay put above `items` whatever's found, so they're never covered by `loading` */
  pinnedItems?: CommandPaletteItem[];
  /**
   * Whether `items` may still change order, as more are to come: they're covered with a spinner, and clicks and taps on
   * them are ignored, as they could land on another by the time they do. The keyboard still works, as the highlight
   * stays on its item wherever it moves.
   */
  loading?: boolean;
  /** Shown when `items` is empty */
  emptyText?: ReactNode;
  /** Notes in the panel under the bar, after any results */
  status?: ReactNode;
  /** Buttons at the end of the bar */
  actions?: CommandPaletteAction[];
  /** Whether a backdrop fades in behind it, slightly blurring and darkening the page. A click outside closes it either way */
  backdrop?: boolean;
  className?: string;
};

/**
 * Keeps the end of a transition inside the palette (e.g. its input's focus ring fading as a click outside blurs it)
 * from reaching the modal around it. react-bootstrap removes the modal, backdrop and all, once its own transition ends,
 * and the palette has none, so it waits on a timer that any `transitionend` bubbling up cancels: one arriving as it
 * closed left it on screen, unseen but blocking every click, behind a backdrop that stayed blurring the page. A native
 * listener, as React's own (on the portal's container) only sees the event once it's passed the modal.
 */
function stopTransitionEndsLeaving(element: HTMLElement | null) {
  element?.addEventListener("transitionend", (event) => event.stopPropagation());
}

/** How fast the panel's height changes, in px a second */
const RESIZE_SPEED = 4000;

/** The height an element has laid out, to the fraction of a pixel, or undefined while it isn't displayed */
const layoutHeight = (element: HTMLElement) => parseFloat(getComputedStyle(element).height) || undefined;

/**
 * Animates the panel to the height of its content whenever that changes, at a constant speed. So if it changes again on
 * the way (e.g. more results arriving) the panel carries on from where it is to the new height, at the same speed,
 * rather than slowing down and starting again. It has its first height at once.
 */
function useAnimatedHeight(
  panelRef: React.RefObject<HTMLElement>,
  contentRef: React.RefObject<HTMLElement>,
  shown: boolean,
) {
  useResizeObserver(
    () => contentRef.current,
    () => {
      const panel = panelRef.current;
      const target = contentRef.current && layoutHeight(contentRef.current);
      if (!panel || !target) return;
      // Part way through a change, how far it's got
      const current = panel.style.height ? (layoutHeight(panel) ?? target) : target;
      panel.style.transitionDuration = `${Math.abs(target - current) / RESIZE_SPEED}s`;
      panel.style.height = `${target}px`;
    },
    { enabled: shown },
  );
}

const isEmpty = (content: ReactNode) =>
  content === null ||
  content === undefined ||
  content === false ||
  content === "" ||
  (Array.isArray(content) && content.length === 0);

/**
 * A token in a palette's custom input (e.g. a key typed). Given `onRemove`, it's removed by clicking it: hovering over
 * it darkens it and shows an ×. Clicking it leaves focus in the input, to carry on typing, and Tab skips it. Without
 * `onRemove` it's fixed: just an outline, with nothing on hover, so it's clear it can't be changed.
 */
export function CommandPaletteToken({
  children,
  removeLabel,
  onRemove,
  className,
}: {
  children: ReactNode;
  className?: string;
} & (
  | {
      /** The accessible name of clicking it, e.g. "Remove g" */
      removeLabel: string;
      onRemove: () => void;
    }
  | { removeLabel?: undefined; onRemove?: undefined }
)) {
  if (!onRemove) {
    return (
      <span className={cx("command-palette-token", "fixed", "badge", className)}>
        <span className="command-palette-token-label">{children}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cx("command-palette-token", "badge", "badge-secondary", "tag-item", className)}
      aria-label={removeLabel}
      tabIndex={-1}
      // Focus stays in the input
      onMouseDown={(event) => event.preventDefault()}
      onClick={onRemove}
    >
      <span className="command-palette-token-label">{children}</span>
      <span className="command-palette-token-remove" aria-hidden>
        <XLg />
      </span>
    </button>
  );
}

/**
 * A command palette: a bar dropping down from the top of the screen, holding an input and buttons, with optional
 * results to pick from and notes in a panel under it. Its input is a text field by default, or any content the caller
 * renders (e.g. keys recorded, as `CommandPaletteToken`s), whose key presses the caller handles.
 *
 * @see docs/keyboard-shortcuts.md § "The command palette"
 */
export function CommandPalette({
  show,
  onClose,
  label,
  placeholder,
  query = "",
  onQueryChange,
  inputContent,
  inputContentBefore,
  inputContentAfter,
  onInputKeyDown,
  onInputKeyUp,
  inputPrefix,
  inputSuffix,
  items,
  itemsHeading,
  itemsHeadingAction,
  pinnedItems = [],
  loading = false,
  emptyText,
  status,
  actions,
  backdrop = true,
  className,
}: CommandPaletteProps) {
  const id = `CommandPalette-${useId()}`;
  const inputRef = useRef<HTMLInputElement & HTMLDivElement>(null);
  const [highlightedId, setHighlightedId] = useState<string>();
  const customInput = inputContent !== undefined;
  const selectable = [...pinnedItems, ...(items ?? [])].filter((item) => !item.disabled);
  // The first result, unless another's been moved to. Results changing keep the one highlighted while it's still there,
  // so results arriving late (e.g. from a server) don't move the highlight off the one the user moved to
  const highlightedItem = selectable.find((item) => item.id === highlightedId) ?? selectable[0];

  // What's typed changing starts again from the first result
  // biome-ignore lint/correctness/useExhaustiveDependencies: what's typed changing is what starts it again
  useEffect(() => setHighlightedId(undefined), [query]);

  const optionId = (item: CommandPaletteItem) => `${id}-option-${item.id}`;

  // Keeps the highlighted result in view when the arrow keys move past the end of what the list shows
  const highlightedOptionId = highlightedItem && optionId(highlightedItem);
  useEffect(() => {
    if (highlightedOptionId) document.getElementById(highlightedOptionId)?.scrollIntoView?.({ block: "nearest" });
  }, [highlightedOptionId]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    onInputKeyDown?.(event);
    if (event.defaultPrevented || !selectable.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const index = highlightedItem ? selectable.indexOf(highlightedItem) : 0;
      setHighlightedId(selectable[(index + step + selectable.length) % selectable.length].id);
    } else if (event.key === "Enter" && highlightedItem) {
      event.preventDefault();
      highlightedItem.onSelect();
    }
  };

  const hasResults = pinnedItems.length > 0 || !!items?.length || loading;
  // Only shown with something in it, so the palette is just its bar otherwise
  const showPanel = !isEmpty(status) || (items !== undefined && (hasResults || !isEmpty(emptyText)));

  const panelRef = useRef<HTMLDivElement>(null);
  const panelContentRef = useRef<HTMLDivElement>(null);
  useAnimatedHeight(panelRef, panelContentRef, showPanel);

  /**
   * Keeps Tab within the palette, going round from its last control to its first (and the other way with Shift), so
   * it never reaches the page behind. (react-bootstrap's `enforceFocus` only brings focus back once it's left.)
   */
  const trapFocus = (event: React.KeyboardEvent<HTMLElement>) => {
    const focusable = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("input, button, textarea, select, [tabindex]"),
    ].filter((element) => element.tabIndex >= 0 && !element.matches(":disabled"));
    if (!focusable.length) return;
    const index = focusable.findIndex((element) => element === document.activeElement);
    // Within the palette, Tab moves as usual until it would leave it
    if (index !== -1 && index !== (event.shiftKey ? 0 : focusable.length - 1)) return;
    event.preventDefault();
    focusable[event.shiftKey ? focusable.length - 1 : 0].focus();
  };

  const renderItem = (item: CommandPaletteItem, covered = false) => {
    const clickable = !item.disabled && !covered;
    return (
      <li
        key={item.id}
        id={optionId(item)}
        role="option"
        aria-selected={item === highlightedItem}
        aria-disabled={item.disabled || undefined}
        className={cx("command-palette-item", { highlighted: item === highlightedItem, disabled: item.disabled })}
        onMouseMove={() => clickable && setHighlightedId(item.id)}
        onClick={() => clickable && item.onSelect()}
      >
        {item.icon && <span className="command-palette-item-icon">{item.icon}</span>}
        <span className="command-palette-item-label">{item.label}</span>
        {item.description && <span className="command-palette-item-description text-muted">{item.description}</span>}
      </li>
    );
  };

  const renderAction = (action: CommandPaletteAction) => (
    <Button
      key={action.label}
      className={cx("command-palette-action", { "icon-only": action.icon })}
      size="sm"
      variant={action.variant ?? "secondary"}
      disabled={action.disabled}
      aria-label={action.icon ? action.label : undefined}
      title={action.icon ? action.label : undefined}
      onClick={() => {
        action.onClick();
        if (action.focusInput) inputRef.current?.focus();
      }}
    >
      {action.icon ?? action.label}
    </Button>
  );

  const inputProps = {
    ref: inputRef,
    "aria-label": label,
    "aria-controls": items ? `${id}-listbox` : undefined,
    "aria-activedescendant": highlightedItem ? optionId(highlightedItem) : undefined,
    onKeyDown: handleKeyDown,
    onKeyUp: onInputKeyUp,
  };

  return (
    <Modal
      show={show}
      onHide={onClose}
      // As soon as the modal's displayed, while still handling the tap or key that opened it: iOS may not bring up its
      // on-screen keyboard for a field focused any later (as `onEntered` is). `autoFocus` is too early, as react-bootstrap
      // hides the modal (`display: none`) until now
      onEnter={() => inputRef.current?.focus()}
      aria-label={label}
      className={cx("CommandPalette", className)}
      // Without its backdrop it still has one, but unseen, as that's what closes it on a click outside
      backdropClassName={cx("CommandPalette-backdrop", { unseen: !backdrop })}
      // Escape is handled below, by its `key`: react-bootstrap only knows it by the legacy `keyCode`
      keyboard={false}
    >
      <div
        ref={stopTransitionEndsLeaving}
        className="command-palette"
        onKeyDown={(event) => {
          if (event.defaultPrevented) return;
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "Tab") {
            trapFocus(event);
          }
        }}
      >
        <div className="command-palette-bar form-control">
          {!isEmpty(inputPrefix) && <span className="command-palette-input-prefix">{inputPrefix}</span>}
          {customInput ? (
            <div
              id={`${id}-content`}
              className="command-palette-input-field"
              // A click anywhere in it focuses its text field, as it would in one
              onMouseDown={(event) => {
                if (event.target === inputRef.current) return;
                event.preventDefault();
                inputRef.current?.focus();
              }}
            >
              {inputContentBefore}
              {inputContent}
              <span className={cx("command-palette-key-input", { empty: isEmpty(inputContent) })}>
                {/* Not the field's own placeholder, as that can't wrap */}
                {isEmpty(inputContent) && <span className="command-palette-placeholder">{placeholder}</span>}
                <input
                  {...inputProps}
                  type="text"
                  aria-describedby={`${id}-content`}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  // Always empty: what's typed is up to the caller, from its key presses
                  value=""
                  onChange={() => {}}
                />
              </span>
              {inputContentAfter}
            </div>
          ) : (
            <input
              {...inputProps}
              className="command-palette-input-field"
              type="text"
              role={items ? "combobox" : undefined}
              aria-expanded={items ? true : undefined}
              placeholder={placeholder}
              value={query}
              onChange={(event) => onQueryChange?.(event.target.value)}
            />
          )}
          {!isEmpty(inputSuffix) && <span className="command-palette-input-suffix">{inputSuffix}</span>}
          {actions?.map(renderAction)}
        </div>
        {showPanel && (
          <div ref={panelRef} className="command-palette-panel">
            <div ref={panelContentRef} className="command-palette-panel-content">
              {!isEmpty(itemsHeading) && !!items?.length && (
                <div className="command-palette-heading">
                  <span className="text-muted">{itemsHeading}</span>
                  {itemsHeadingAction && renderAction(itemsHeadingAction)}
                </div>
              )}
              {items &&
                (hasResults ? (
                  <ul
                    className="command-palette-items"
                    role="listbox"
                    id={`${id}-listbox`}
                    aria-label={label}
                    aria-busy={loading}
                  >
                    {pinnedItems.map((item) => renderItem(item))}
                    <li role="presentation" className={cx("command-palette-ranked-items", { loading })}>
                      <ul role="presentation">{items.map((item) => renderItem(item, loading))}</ul>
                      {loading && (
                        <div
                          className="command-palette-loading"
                          aria-hidden
                          // Clicking it leaves focus in the input
                          onMouseDown={(event) => event.preventDefault()}
                        >
                          <Spinner animation="border" />
                        </div>
                      )}
                    </li>
                  </ul>
                ) : (
                  !isEmpty(emptyText) && <div className="command-palette-empty text-muted">{emptyText}</div>
                ))}
              {loading && (
                <div className="sr-only" role="status">
                  Searching…
                </div>
              )}
              {!isEmpty(status) && (
                <div className="command-palette-status" role="status">
                  {status}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
