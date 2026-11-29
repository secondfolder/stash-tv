/**
 * Layout for the thumbnail panels that pull out of the feed's edge and the progress bar: how many columns fit, where
 * each tile goes, and where a panel can settle.
 *
 * @see docs/thumbnail-panels.md § "Layout"
 */

/** Space around the tiles and between them, in px: the same, so they're evenly spaced */
export const PANEL_PADDING = 6
export const PANEL_GAP = 6

/**
 * How many lines of tiles a panel shows: none (closed), a number of them (the feed overview's columns, the timeline's
 * rows), or the grid filling the screen
 */
export type PanelLines = number | "grid"

/** Where a panel can settle: closed (always the first), each number of lines that fits, and the grid */
export type PanelStop = { lines: PanelLines, extent: number }

/** Which of `stops` `lines` is: the grid (the last) if that many no longer fit, as when the tiles grow */
export function stopIndexOf(stops: readonly PanelStop[], lines: PanelLines): number {
  if (lines === 0) return 0
  const index = stops.findIndex(stop => stop.lines === lines)
  return index === -1 ? stops.length - 1 : index
}

/** The shortest the feed overview's handle gets, however many items there are: big enough for a finger */
export const HANDLE_MIN_LENGTH = 48

/**
 * How long the feed overview's handle is on a track `trackLength` long, for a channel of `count` items: the whole track
 * for one, half for two, then shrinking towards `HANDLE_MIN_LENGTH` as the channel grows, on a log scale so it never
 * gets there.
 *
 * @see docs/thumbnail-panels.md § "The handle"
 */
export function handleLength(trackLength: number, count: number, minLength = HANDLE_MIN_LENGTH): number {
  if (count <= 1 || trackLength <= minLength) return trackLength
  const half = trackLength / 2
  if (half <= minLength) return Math.max(minLength, trackLength / count)
  return minLength + (half - minLength) * 2 / (1 + Math.log2(count))
}

/** How many tiles about `size` wide fit across `across` px: a column is added whenever another fits */
export function columnsFor(across: number, size: number): number {
  return Math.max(1, Math.round((across - 2 * PANEL_PADDING + PANEL_GAP) / (size + PANEL_GAP)))
}

/**
 * How far `lines` lines of tiles `size` across take, with the padding around them and the gaps between: the feed
 * overview's columns' width, or the timeline's rows' height. `leadingSpace` is the room before the first (for a header)
 */
export function acrossFor(lines: number, size: number, leadingSpace = PANEL_PADDING): number {
  return leadingSpace + lines * size + (lines - 1) * PANEL_GAP + PANEL_PADDING
}

/**
 * How far something dragged `offset` past where it rests moves: less and less the further it's dragged, never
 * reaching `limit`, as if held back by a rubber band.
 */
export function rubberBand(offset: number, limit: number): number {
  if (limit <= 0) return 0
  return Math.sign(offset) * limit * (1 - Math.exp(-Math.abs(offset) / limit))
}

/** How far towards the next stop a rubber-banded drag gets before it gives way and settles on that stop instead */
const RUBBER_BAND_GIVE = 0.45

/**
 * A drag at `value` held to the nearest of `stops` (sorted, ascending) by a rubber band: the stop it's nearest, and
 * where it's shown, moving less the further it's pulled from that stop, until it's nearer the next one. Then it goes
 * all the way to that one: while it's heading towards a stop (`direction`, the way it's moving, 1 or -1), it's shown
 * at it, and held back only once it's carried on past it.
 *
 * @see docs/thumbnail-panels.md § "Rubber banding"
 */
export function rubberBandBetween(stops: readonly number[], value: number, direction = 0): { index: number, shown: number } {
  if (!stops.length) return { index: -1, shown: value }
  let index = 0
  for (let i = 1; i < stops.length; i++) {
    if (Math.abs(stops[i] - value) < Math.abs(stops[index] - value)) index = i
  }
  const stop = stops[index]
  const offset = value - stop
  if (direction && Math.sign(offset) === -Math.sign(direction)) return { index, shown: stop }
  const neighbour = offset >= 0 ? stops[index + 1] : stops[index - 1]
  // Past the first or last stop, it's held back as if there were another stop as far beyond it as the one before
  const other = offset >= 0 ? stops[index - 1] : stops[index + 1]
  const gap = Math.abs((neighbour ?? other ?? stop) - stop)
  return { index, shown: stop + rubberBand(offset, (gap / 2) * RUBBER_BAND_GIVE) }
}

/** `value` held to the nearest whole number by a rubber band, as `rubberBandBetween()` holds it to stops one apart */
export function rubberBandToWhole(value: number, direction = 0): number {
  const whole = Math.round(value)
  const offset = value - whole
  if (direction && Math.sign(offset) === -Math.sign(direction)) return whole
  return whole + rubberBand(offset, RUBBER_BAND_GIVE / 2)
}

/**
 * Where tiles go. Every layout scrolls along one axis: a grid (or the feed's columns) down its rows, a
 * horizontal strip along its one row. Positions are in the scrolled content, from its start.
 */
export type TileLayout = {
  axis: "vertical" | "horizontal"
  columns: number
  tileWidth: number
  tileHeight: number
  /** Space before the first tile along the scroll axis (room for a header) */
  leadingSpace: number
  /** How many tiles there are */
  count: number
  /** How wide the tiles are laid out across the scroll axis, padding included */
  across: number
  /** The space before the first column, and between columns (a vertical layout's), or before its row (a strip's) */
  sideSpace: number
  columnGap: number
}

/** A grid of `count` tiles filling `across` px, `columns` wide, each `aspect` times as tall as it is wide */
export function gridLayout(count: number, across: number, columns: number, aspect: number, leadingSpace = PANEL_PADDING): TileLayout {
  const tileWidth = Math.max(1, (across - 2 * PANEL_PADDING - (columns - 1) * PANEL_GAP) / columns)
  return { axis: "vertical", columns, tileWidth, tileHeight: tileWidth * aspect, leadingSpace, count, across, sideSpace: PANEL_PADDING, columnGap: PANEL_GAP }
}

/**
 * `layout`'s columns, the same size, spread evenly across `across` px: the room it has more or less than the layout
 * shared between the spaces either side and between them. With too little room for any space they're centred, the
 * outer ones cut off equally.
 *
 * @see docs/thumbnail-panels.md § "Layout"
 */
export function spreadAcross(layout: TileLayout, across: number): TileLayout {
  if (across === layout.across) return layout
  // A strip's one row, centred in the room it has
  if (layout.axis === "horizontal") return { ...layout, across, sideSpace: layout.sideSpace + (across - layout.across) / 2 }
  const spaces = layout.columns + 1
  const share = (across - layout.across) / spaces
  if (layout.columnGap + share >= 0) {
    return { ...layout, across, sideSpace: layout.sideSpace + share, columnGap: layout.columnGap + share }
  }
  return { ...layout, across, sideSpace: (across - layout.columns * layout.tileWidth) / 2, columnGap: 0 }
}

/** One row of `count` tiles, `tileWidth` wide, scrolling sideways, below `headerSpace` px of room for a header */
export function stripLayout(count: number, tileWidth: number, aspect: number, headerSpace = PANEL_PADDING): TileLayout {
  const tileHeight = tileWidth * aspect
  return { axis: "horizontal", columns: count, tileWidth, tileHeight, leadingSpace: PANEL_PADDING, count, across: acrossFor(1, tileHeight, headerSpace), sideSpace: headerSpace, columnGap: PANEL_GAP }
}

/** How far apart the lines (rows, or a strip's tiles) are along the scroll axis */
export function lineStep(layout: TileLayout): number {
  return (layout.axis === "vertical" ? layout.tileHeight : layout.tileWidth) + PANEL_GAP
}

/** How many lines (rows, or a strip's tiles) the layout has along the scroll axis */
export function lineCount(layout: TileLayout): number {
  return layout.axis === "vertical" ? Math.ceil(layout.count / layout.columns) : layout.count
}

/** The tile's top left corner in the scrolled content */
export function tilePosition(layout: TileLayout, index: number): { x: number, y: number } {
  if (layout.axis === "horizontal") {
    return { x: layout.leadingSpace + index * lineStep(layout), y: layout.sideSpace }
  }
  const column = index % layout.columns
  const row = Math.floor(index / layout.columns)
  return {
    x: layout.sideSpace + column * (layout.tileWidth + layout.columnGap),
    y: layout.leadingSpace + row * lineStep(layout),
  }
}

/** The scrolled content's length along the scroll axis */
export function contentLength(layout: TileLayout): number {
  const lines = lineCount(layout)
  return layout.leadingSpace + Math.max(0, lines * lineStep(layout) - PANEL_GAP) + PANEL_PADDING
}

/**
 * The scroll offset that puts the middle of tile `index` `offsetInView` px from the start of a viewport
 * `viewportLength` long, kept within what the content can scroll to.
 */
export function scrollOffsetFor(layout: TileLayout, index: number, offsetInView: number, viewportLength: number): number {
  const { x, y } = tilePosition(layout, index)
  const middle = layout.axis === "vertical" ? y + layout.tileHeight / 2 : x + layout.tileWidth / 2
  const max = Math.max(0, contentLength(layout) - viewportLength)
  return Math.min(max, Math.max(0, middle - offsetInView))
}

/** Whether two layouts put tiles in different places (rather than just being longer or shorter) */
export function layoutChanged(a: TileLayout, b: TileLayout): boolean {
  return a.axis !== b.axis || a.columns !== b.columns
}
