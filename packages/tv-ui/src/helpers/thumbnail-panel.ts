/**
 * Layout for the thumbnail panels that pull out of the feed's edge and the progress bar: how many columns fit, where
 * each tile goes, and which level a panel settles on when let go.
 *
 * @see docs/thumbnail-panels.md § "Layout"
 */

/** Space around the tiles and between them, in px */
export const PANEL_PADDING = 6
export const PANEL_GAP = 5

export type PanelLevel = "closed" | "strip" | "grid"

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

/** The panel's extent (width or height) that holds one strip of tiles `tileExtent` across */
export function stripExtentFor(tileExtent: number): number {
  return Math.round(tileExtent + 2 * PANEL_PADDING)
}

/**
 * The level a panel `extent` long settles on when let go: the nearest of closed, a strip `stripExtent` long and the
 * grid `fullExtent` long.
 */
export function snapLevel(extent: number, stripExtent: number, fullExtent: number): PanelLevel {
  if (extent < stripExtent / 2) return "closed"
  if (extent < (stripExtent + fullExtent) / 2) return "strip"
  return "grid"
}

export function levelExtent(level: PanelLevel, stripExtent: number, fullExtent: number): number {
  return level === "closed" ? 0 : level === "strip" ? stripExtent : fullExtent
}

/**
 * Where tiles go. Every layout scrolls along one axis: a grid (or the feed's one-column strip) down its rows, a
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
}

/** A grid of `count` tiles filling `across` px, `columns` wide, each `aspect` times as tall as it is wide */
export function gridLayout(count: number, across: number, columns: number, aspect: number, leadingSpace = PANEL_PADDING): TileLayout {
  const tileWidth = Math.max(1, (across - 2 * PANEL_PADDING - (columns - 1) * PANEL_GAP) / columns)
  return { axis: "vertical", columns, tileWidth, tileHeight: tileWidth * aspect, leadingSpace, count }
}

/** One row of `count` tiles, `tileWidth` wide, scrolling sideways */
export function stripLayout(count: number, tileWidth: number, aspect: number): TileLayout {
  return { axis: "horizontal", columns: count, tileWidth, tileHeight: tileWidth * aspect, leadingSpace: PANEL_PADDING, count }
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
    return { x: layout.leadingSpace + index * lineStep(layout), y: PANEL_PADDING }
  }
  const column = index % layout.columns
  const row = Math.floor(index / layout.columns)
  return {
    x: PANEL_PADDING + column * (layout.tileWidth + PANEL_GAP),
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
