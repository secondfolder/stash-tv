/** The column count the editor last widened to, and how tall its fields were then */
export type Widened = { columns: number, contentHeight: number }

type Measured = {
  /** How many columns the fields are in now */
  columns: number
  /** The fields' height, all in one column */
  contentHeight: number
  /** The height they have to fit in, without scrolling */
  available: number
  /** As many as there's room for across the screen */
  maxColumns: number
  /** What it last widened to (see `Widened`), if it has since the window last changed size */
  widened?: Widened
}

/**
 * How many columns the filter editor's fields need to be seen without scrolling, up to `maxColumns`, with some room
 * spare, as columns are seldom evenly filled.
 *
 * ⚠️ Once widened, it narrows again only once the fields are shorter than they were then. The room they have depends
 * on the columns too (e.g. the footer's buttons wrap onto a second line in one column, but not in two), so the
 * fields can need two columns in one and one in two: narrowing as soon as they'd fit had it bounce between them.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function columnCount({ columns, contentHeight, available, maxColumns, widened }: Measured): number {
  const needed = available > 0 ? Math.ceil(contentHeight * 1.1 / available) : 1
  const next = Math.min(Math.max(needed, 1), maxColumns)
  const keepWidened = next < columns && !!widened && widened.columns === columns
    && contentHeight >= widened.contentHeight
    // Unless there's no longer room for them across the screen
    && columns <= maxColumns
  return keepWidened ? columns : next
}
