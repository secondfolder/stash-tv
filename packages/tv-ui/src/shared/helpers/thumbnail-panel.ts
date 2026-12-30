/**
 * Layout for the thumbnail panels that pull out of the feed's edge and the progress bar: how many columns fit, where
 * each tile goes, and where a panel can settle.
 *
 * @see docs/thumbnail-panels.md § "Layout"
 */

/** Space around the tiles and between them, in px: the same, so they're evenly spaced */
export const PANEL_PADDING = 6;
export const PANEL_GAP = 6;

/**
 * How many lines of tiles a panel shows: none (closed), a number of them (the feed overview's columns, the timeline's
 * rows), or the grid filling the screen
 */
export type PanelLines = number | "grid";

/** Where a panel can settle: closed (always the first), each number of lines that fits, and the grid */
export type PanelStop = { lines: PanelLines; extent: number };

/** Which of `stops` `lines` is: the grid (the last) if that many no longer fit, as when the tiles grow */
export function stopIndexOf(stops: readonly PanelStop[], lines: PanelLines): number {
  if (lines === 0) return 0;
  const index = stops.findIndex((stop) => stop.lines === lines);
  return index === -1 ? stops.length - 1 : index;
}

/** The shortest the feed overview's handle gets, however many items there are: big enough for a finger */
export const HANDLE_MIN_LENGTH = 48;

/** How long a panel's tab takes to fade out, let go with the panel closed under it (see `usePanelPull()`) */
export const TAB_FADE_OUT_DURATION = 150;

/**
 * How long the feed overview's handle is on a track `trackLength` long, for a channel of `count` items: the whole track
 * for one, half for two, then shrinking towards `HANDLE_MIN_LENGTH` as the channel grows, on a log scale so it never
 * gets there.
 *
 * @see docs/thumbnail-panels.md § "The handle"
 */
export function handleLength(trackLength: number, count: number, minLength = HANDLE_MIN_LENGTH): number {
  if (count <= 1 || trackLength <= minLength) return trackLength;
  const half = trackLength / 2;
  if (half <= minLength) return Math.max(minLength, trackLength / count);
  return minLength + ((half - minLength) * 2) / (1 + Math.log2(count));
}

/** How many tiles about `size` wide fit across `across` px: a column is added whenever another fits */
export function columnsFor(across: number, size: number): number {
  return Math.max(1, Math.round((across - 2 * PANEL_PADDING + PANEL_GAP) / (size + PANEL_GAP)));
}

/**
 * How far `lines` lines of tiles `size` across take, with the padding around them and the gaps between: the feed
 * overview's columns' width, or the timeline's rows' height. `leadingSpace` is the room before the first (for a header)
 */
export function acrossFor(lines: number, size: number, leadingSpace = PANEL_PADDING): number {
  return leadingSpace + lines * size + (lines - 1) * PANEL_GAP + PANEL_PADDING;
}

/**
 * How far something dragged `offset` past where it rests moves: less and less the further it's dragged, never
 * reaching `limit`, as if held back by a rubber band.
 */
export function rubberBand(offset: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.sign(offset) * limit * (1 - Math.exp(-Math.abs(offset) / limit));
}

/** How far towards the next stop a rubber-banded drag gets before it gives way and settles on that stop instead */
const RUBBER_BAND_GIVE = 0.45;

/**
 * A drag at `value` held to the nearest of `stops` (sorted, ascending) by a rubber band: the stop it's nearest, and
 * where it's shown, moving less the further it's pulled from that stop, until it's nearer the next one. Then it goes
 * all the way to that one: while it's heading towards a stop (`direction`, the way it's moving, 1 or -1), it's shown
 * at it, and held back only once it's carried on past it.
 *
 * @see docs/thumbnail-panels.md § "Rubber banding"
 */
export function rubberBandBetween(
  stops: readonly number[],
  value: number,
  direction = 0,
): { index: number; shown: number } {
  if (!stops.length) return { index: -1, shown: value };
  let index = 0;
  for (let i = 1; i < stops.length; i++) {
    if (Math.abs(stops[i] - value) < Math.abs(stops[index] - value)) index = i;
  }
  const stop = stops[index];
  const offset = value - stop;
  if (direction && Math.sign(offset) === -Math.sign(direction)) return { index, shown: stop };
  const neighbour = offset >= 0 ? stops[index + 1] : stops[index - 1];
  // Past the first or last stop, it's held back as if there were another stop as far beyond it as the one before
  const other = offset >= 0 ? stops[index - 1] : stops[index + 1];
  const gap = Math.abs((neighbour ?? other ?? stop) - stop);
  return { index, shown: stop + rubberBand(offset, (gap / 2) * RUBBER_BAND_GIVE) };
}

/** `value` held to the nearest whole number by a rubber band, as `rubberBandBetween()` holds it to stops one apart */
export function rubberBandToWhole(value: number, direction = 0): number {
  const whole = Math.round(value);
  const offset = value - whole;
  if (direction && Math.sign(offset) === -Math.sign(direction)) return whole;
  return whole + rubberBand(offset, RUBBER_BAND_GIVE / 2);
}

/**
 * How far along the scroll axis the last row of a column of a horizontal layout is from its first, as a fraction of
 * the distance from one column to the next: each row leans a little further along, so the first in a column reads as
 * coming first. Less than one, so every tile is further along than the one before it
 */
export const COLUMN_LEAN = 1 / 3;

/**
 * Where tiles go. Every layout scrolls along one axis, in lines across it: a grid (or the feed's columns) down its rows,
 * a horizontal layout (the timeline's) along its columns, each running down its rows and then on to the top of the
 * next. Positions are in the scrolled content, from its start.
 */
export type TileLayout = {
  axis: "vertical" | "horizontal";
  /** How many tiles each line holds across the scroll axis: a vertical layout's columns, a horizontal one's rows */
  perLine: number;
  tileWidth: number;
  tileHeight: number;
  /** Space before the first line along the scroll axis (room for a header) */
  leadingSpace: number;
  /** How many tiles there are */
  count: number;
  /** How far the tiles are laid out across the scroll axis, with the padding and the room either side included */
  across: number;
  /** Room across the scroll axis before and after the tiles (a header, a scroll bar), kept as the tiles are spread */
  crossStart: number;
  crossEnd: number;
  /** The space across the scroll axis before the first tile in a line (after `crossStart`), and between them */
  sideSpace: number;
  crossGap: number;
  /** How much further along the scroll axis each tile in a line is than the one before it (see `COLUMN_LEAN`) */
  stagger: number;
};

/** A grid of `count` tiles filling `across` px, `columns` wide, each `aspect` times as tall as it is wide */
export function gridLayout(
  count: number,
  across: number,
  columns: number,
  aspect: number,
  leadingSpace = PANEL_PADDING,
): TileLayout {
  const tileWidth = Math.max(1, (across - 2 * PANEL_PADDING - (columns - 1) * PANEL_GAP) / columns);
  return {
    axis: "vertical",
    perLine: columns,
    tileWidth,
    tileHeight: tileWidth * aspect,
    leadingSpace,
    count,
    across,
    crossStart: 0,
    crossEnd: 0,
    sideSpace: PANEL_PADDING,
    crossGap: PANEL_GAP,
    stagger: 0,
  };
}

/**
 * How tall `rows` rows of tiles `tileHeight` tall are laid out in a horizontal layout, with `crossStart` and
 * `crossEnd` px of room above and below them
 */
export function rowsAcross(rows: number, tileHeight: number, crossStart = 0, crossEnd = 0): number {
  return crossStart + acrossFor(rows, tileHeight) + crossEnd;
}

/**
 * `count` tiles in `rows` rows filling `across` px (`crossStart` and `crossEnd` of it left for a header and a scroll
 * bar), each `aspect` times as tall as it is wide, scrolling sideways: down each column, then on to the top of the
 * next, each row leaning a little further along than the one above (`COLUMN_LEAN`)
 */
export function rowsLayout(
  count: number,
  across: number,
  rows: number,
  aspect: number,
  crossStart = 0,
  crossEnd = 0,
): TileLayout {
  const tileHeight = Math.max(1, (across - crossStart - crossEnd - 2 * PANEL_PADDING - (rows - 1) * PANEL_GAP) / rows);
  const tileWidth = tileHeight / aspect;
  // The lean's shared between the rows there are tiles in, not those there's room for: fewer tiles than rows lean as
  // far as they would with only as many rows
  const filledRows = Math.min(rows, count);
  return {
    axis: "horizontal",
    perLine: rows,
    tileWidth,
    tileHeight,
    leadingSpace: PANEL_PADDING,
    count,
    across,
    crossStart,
    crossEnd,
    sideSpace: PANEL_PADDING,
    crossGap: PANEL_GAP,
    stagger: filledRows > 1 ? ((tileWidth + PANEL_GAP) * COLUMN_LEAN) / (filledRows - 1) : 0,
  };
}

/**
 * `layout`'s lines across the scroll axis (the feed's columns, the timeline's rows) laid across `across` px. With more
 * room than the layout, they keep their size, spread evenly: the room more shared between the spaces either side and
 * between them. With less, they keep their spaces and their length along the scroll axis, and are squeezed across it
 * (the feed's narrower, the timeline's shorter), each tile cropping its picture more either side to fit. The room
 * kept for a header or a scroll bar stays as it is.
 *
 * @see docs/thumbnail-panels.md § "Layout"
 */
export function spreadAcross(layout: TileLayout, across: number): TileLayout {
  if (across === layout.across) return layout;
  if (across < layout.across) {
    const room =
      across - layout.crossStart - layout.crossEnd - 2 * layout.sideSpace - (layout.perLine - 1) * layout.crossGap;
    const tileAcross = Math.max(1, room / layout.perLine);
    return layout.axis === "vertical"
      ? { ...layout, across, tileWidth: tileAcross }
      : { ...layout, across, tileHeight: tileAcross };
  }
  const share = (across - layout.across) / (layout.perLine + 1);
  return { ...layout, across, sideSpace: layout.sideSpace + share, crossGap: layout.crossGap + share };
}

/** How far apart the lines (a grid's rows, a horizontal layout's columns) are along the scroll axis */
export function lineStep(layout: TileLayout): number {
  return (layout.axis === "vertical" ? layout.tileHeight : layout.tileWidth) + PANEL_GAP;
}

/** How many lines (a grid's rows, a horizontal layout's columns) the layout has along the scroll axis */
export function lineCount(layout: TileLayout): number {
  return Math.ceil(layout.count / layout.perLine);
}

/** The tile's top left corner in the scrolled content */
export function tilePosition(layout: TileLayout, index: number): { x: number; y: number } {
  const line = Math.floor(index / layout.perLine);
  const inLine = index % layout.perLine;
  const along = layout.leadingSpace + line * lineStep(layout) + inLine * layout.stagger;
  if (layout.axis === "horizontal") {
    // Fewer tiles than rows (the timeline's grid of a short video's frames) leave the rows below them empty: the
    // ones there are are centred in the room for them all
    const emptyRows = Math.max(0, layout.perLine - layout.count);
    const centring = (emptyRows * (layout.tileHeight + layout.crossGap)) / 2;
    return {
      x: along,
      y: layout.crossStart + layout.sideSpace + centring + inLine * (layout.tileHeight + layout.crossGap),
    };
  }
  return { x: layout.crossStart + layout.sideSpace + inLine * (layout.tileWidth + layout.crossGap), y: along };
}

/** The scrolled content's length along the scroll axis */
export function contentLength(layout: TileLayout): number {
  const lines = lineCount(layout);
  // The last tile in a line leans furthest along
  const lean = Math.max(0, Math.min(layout.count, layout.perLine) - 1) * layout.stagger;
  return layout.leadingSpace + Math.max(0, lines * lineStep(layout) - PANEL_GAP) + lean + PANEL_PADDING;
}

/**
 * `layout` centred along its scroll axis in a viewport `viewportLength` long, if it's all in view (there's nothing to
 * scroll): the room left over shared before and after it. Its lines keep their lean (`stagger`).
 *
 * @see docs/thumbnail-panels.md § "Layout"
 */
export function centredAlong(layout: TileLayout, viewportLength: number): TileLayout {
  const room = viewportLength - contentLength(layout);
  return room > 0 ? { ...layout, leadingSpace: layout.leadingSpace + room / 2 } : layout;
}

/**
 * The scroll offset that puts the middle of tile `index` `offsetInView` px from the start of a viewport
 * `viewportLength` long, kept within what the content can scroll to.
 */
export function scrollOffsetFor(
  layout: TileLayout,
  index: number,
  offsetInView: number,
  viewportLength: number,
): number {
  const { x, y } = tilePosition(layout, index);
  const middle = layout.axis === "vertical" ? y + layout.tileHeight / 2 : x + layout.tileWidth / 2;
  const max = Math.max(0, contentLength(layout) - viewportLength);
  return Math.min(max, Math.max(0, middle - offsetInView));
}

/** Whether two layouts put tiles in different places (rather than just being longer or shorter) */
export function layoutChanged(a: TileLayout, b: TileLayout): boolean {
  return a.axis !== b.axis || a.perLine !== b.perLine;
}
