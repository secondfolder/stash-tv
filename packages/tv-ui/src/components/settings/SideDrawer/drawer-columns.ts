import { type DependencyList, type RefObject, useEffect, useRef } from "react";
import { useResizeObserver } from "../../../hooks/useResizeObserver";

/**
 * Widening the settings drawer into columns for an editor taking the place of its sections (a channel's filter, or a
 * list of scenes or markers), so what it shows can be seen without scrolling.
 *
 * @see docs/settings-panel.md § "Layout"
 */

/** The width of one of the drawer's columns: it widens by this for each more it has room for */
export const DRAWER_COLUMN_WIDTH = 400;

/** How many columns the drawer is, and the width of its body's scroll bar, which it needs room for as well */
export type DrawerLayout = { columns: number; scrollBarWidth: number };

/** The drawer's width for its columns */
export function drawerWidth({ columns, scrollBarWidth }: DrawerLayout) {
  return columns * DRAWER_COLUMN_WIDTH + scrollBarWidth;
}

/** The column count the editor last widened to, and how tall its content was then */
export type Widened = { columns: number; contentHeight: number };

type Measured = {
  /** How many columns the content is in now */
  columns: number;
  /** The content's height, all in one column */
  contentHeight: number;
  /**
   * How much of it goes in a column of its own wherever there's room for more than one, however short the rest (e.g.
   * the list editor's box adding to the list, beside the list), the rest in the others
   */
  besideHeight?: number;
  /** The height it has to fit in, without scrolling */
  available: number;
  /** As many as there's room for across the screen */
  maxColumns: number;
  /** What it last widened to (see `Widened`), if it has since the window last changed size */
  widened?: Widened;
};

/**
 * How many columns an editor's content needs to be seen without scrolling, up to `maxColumns`, with some room spare, as
 * columns are seldom evenly filled.
 *
 * ⚠️ Once widened, it narrows again only once the content is shorter than it was then. The room it has depends on the
 * columns too (e.g. the filter editor's footer buttons wrap onto a second line in one column, but not in two), so the
 * content can need two columns in one and one in two: narrowing as soon as it'd fit had it bounce between them.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function columnCount({
  columns,
  contentHeight,
  besideHeight,
  available,
  maxColumns,
  widened,
}: Measured): number {
  const columnsFor = (height: number) => (available > 0 ? Math.ceil((height * 1.1) / available) : 1);
  let needed = columnsFor(contentHeight);
  // Wherever there's room for more than one, whether or not the rest would fit in one
  if (besideHeight !== undefined && maxColumns > 1) needed = 1 + Math.max(1, columnsFor(contentHeight - besideHeight));
  const next = Math.min(Math.max(needed, 1), maxColumns);
  const keepWidened =
    next < columns &&
    !!widened &&
    widened.columns === columns &&
    contentHeight >= widened.contentHeight &&
    // Unless there's no longer room for them across the screen
    columns <= maxColumns;
  return keepWidened ? columns : next;
}

/**
 * Measures how many columns an editor in the drawer needs (see `columnCount()`), up to two thirds of the screen, as its
 * content and the drawer's scrolling body change size, and as the window does: widened, the drawer and the editor stay
 * the width they are, but there may be room for more columns.
 *
 * `measure` gives the content's height in one column (and how much of it goes in a column of its own wherever there's
 * room for more than one, if any) and the height it has to fit in, given the editor (`ref`) and the drawer's scrolling body, or
 * nothing to leave the columns as they are.
 */
export function useDrawerColumns({
  ref,
  columns,
  onLayoutChange,
  measure,
  maxColumns: ownMaxColumns = Infinity,
  deps = [],
}: {
  ref: RefObject<HTMLElement>;
  columns: number;
  onLayoutChange: (layout: DrawerLayout) => void;
  measure: (
    editor: HTMLElement,
    scroller: HTMLElement,
  ) => Pick<Measured, "contentHeight" | "besideHeight" | "available"> | undefined;
  /** The most columns the editor has a use for */
  maxColumns?: number;
  deps?: DependencyList;
}) {
  // What it last widened to, so it doesn't narrow again until the content is shorter (see columnCount())
  const widened = useRef<Widened>();
  const lastMaxColumns = useRef(ownMaxColumns);

  function update() {
    // A new limit, so as many as it needs now
    if (lastMaxColumns.current !== ownMaxColumns) {
      lastMaxColumns.current = ownMaxColumns;
      widened.current = undefined;
    }
    const editor = ref.current;
    const scroller = editor?.closest<HTMLElement>(".body");
    if (!editor || !scroller) return;
    const measured = measure(editor, scroller);
    if (!measured) return;
    const maxColumns = Math.max(
      1,
      Math.min(ownMaxColumns, Math.floor((window.innerWidth * 2) / 3 / DRAWER_COLUMN_WIDTH)),
    );
    const nextColumns = columnCount({ columns, ...measured, maxColumns, widened: widened.current });
    if (nextColumns > columns) widened.current = { columns: nextColumns, contentHeight: measured.contentHeight };
    onLayoutChange({ columns: nextColumns, scrollBarWidth: scroller.offsetWidth - scroller.clientWidth });
  }
  useResizeObserver(() => [ref.current, ref.current?.closest(".body")], update, { deps: [ownMaxColumns, ...deps] });
  const updateRef = useRef(update);
  updateRef.current = update;
  useEffect(() => {
    const onResize = () => {
      // The room there is has changed, so as many as it needs now, whatever it widened to before
      widened.current = undefined;
      updateRef.current();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
}
