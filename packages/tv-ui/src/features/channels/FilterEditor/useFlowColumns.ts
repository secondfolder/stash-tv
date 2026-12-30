import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "../../../shared/helpers/reduced-motion";

/** The rows laid out in columns: the fields, and their groups' headings */
export const FLOW_ROWS = ".field-group-title, .filter-field";
/** A row kept in the same column as the rows after it (a group's heading, with its first fields) */
const KEEP_WITH_NEXT = ".field-group-title";
/** How many rows after one of those are kept in the same column as it (or as many as its group has, if fewer) */
const KEPT_WITH = 2;
/** The groups the rows are in, each heading and its fields */
const GROUP = ".field-group";
/**
 * Where a group carries on into another column, what's put at the top of that column saying so (the group's heading,
 * "continued"). Each group has a few, as it may carry on into more than one; they're placed here, and hidden while
 * not needed (shown with `data-shown`; hidden, not taken out of the layout, so they can be measured), rather than rendered
 * as needed, as where they go is only known as the rows are laid out.
 */
export const CONTINUED = ".field-group-continued";
/** Longest a change of columns is followed, should the width it follows never settle */
const MAX_FLOW_MS = 5000;

type Placement = { column: number; top: number };

type Rows = {
  heights: number[];
  /** How many of the rows after each are kept in the same column as it */
  keepWithNext: number[];
  /** How much space above each row goes at the top of a column (the space setting it apart from the row above) */
  collapse: number[];
  /** The group each row's in (its index), or -1 for a row in none */
  groups: number[];
  /** The height of what says a group's continued at the top of a column (see `CONTINUED`) */
  continuedHeight: number;
};

/**
 * The rows down a column until the next doesn't fit in `height`, then on into the next column, as text flows. A
 * heading goes to the next column with its first fields if they don't all fit (so a heading never ends a column), and a
 * column starting part way through a group starts by saying it's that group continued (`continued`).
 */
function flow({ heights, keepWithNext, collapse, groups, continuedHeight }: Rows, height: number) {
  const placements: Placement[] = [];
  const continued: (Placement & { group: number })[] = [];
  let column = 0;
  let top = 0;
  heights.forEach((rowHeight, index) => {
    let needed = rowHeight;
    for (let next = index + 1; next <= index + keepWithNext[index] && next < heights.length; next++)
      needed += heights[next];
    // ⚠️ Not less the space it loses at a column's top (`collapse`): here, part way down, it has it. Taking it off let a
    // heading fit at a column's foot with its first field not, leaving the heading there alone
    if (top > 0 && top + needed > height) {
      column += 1;
      top = 0;
    }
    if (top === 0) {
      const group = groups[index];
      if (index > 0 && group >= 0 && groups[index - 1] === group) {
        continued.push({ column, top: 0, group });
        top = continuedHeight;
      } else {
        // At the top of a column, the space above it's taken off by drawing it that much higher
        top = -collapse[index];
      }
    }
    placements.push({ column, top });
    top += rowHeight;
  });
  return { placements, continued, columns: column + 1, lastColumnHeight: top };
}

/** The shortest column height the rows fit in, in `columns` columns: the columns as even as they can be */
function balancedHeight(rows: Rows, columns: number) {
  const { heights } = rows;
  const total = heights.reduce((sum, height) => sum + height, 0);
  // Never so short a heading at a column's top can't have its first fields below it: placed there whatever its height
  // (as every row at a column's top is), its fields would go on into the next column, leaving it alone (seen with only a
  // couple of fields shown, by "Only show set", in columns kept from before)
  const keptTogether = heights.map((height, index) => {
    let together = height - rows.collapse[index];
    for (let next = index + 1; next <= index + rows.keepWithNext[index] && next < heights.length; next++)
      together += heights[next];
    return together;
  });
  let low = Math.max(0, Math.ceil(total / columns) - Math.max(0, ...rows.collapse) * columns, ...keptTogether);
  let high = Math.max(low, total);
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (flow(rows, middle).columns <= columns) high = middle;
    else low = middle + 1;
  }
  return low;
}

/**
 * The column height for `shown` columns, maybe a fraction of one more part way through a change: the last column, only
 * that fraction of it in sight, filled only that fraction of the way down. As `shown` goes from one whole number to the
 * next, the height eases from what fits in one to what fits in the other, the rows flowing on into the next column.
 */
function shownHeight(rows: Rows, shown: number) {
  const whole = Math.floor(shown);
  const part = shown - whole;
  if (part < 0.001 || whole < 1) return balancedHeight(rows, Math.max(1, Math.round(shown)));
  let low = balancedHeight(rows, whole + 1);
  let high = balancedHeight(rows, whole);
  const fits = (height: number) => {
    const { columns, lastColumnHeight } = flow(rows, height);
    return columns <= whole || (columns === whole + 1 && lastColumnHeight <= part * height);
  };
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Whether `element`, or what it's in, is changing (e.g. the drawer's width transitioning) */
function isAnimating(element: HTMLElement) {
  return element.ownerDocument.getAnimations().some((animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return target instanceof Element && target.contains(element) && animation.playState === "running";
  });
}

type Options = {
  columns: number;
  /**
   * Which side of the container the columns are against while their number changes: the side the drawer they're in is
   * against the screen's edge, so the columns already there don't move as it widens or narrows
   */
  anchor: "start" | "end";
  /**
   * The element whose width changes with the number of columns, followed as it changes (the drawer's scroller): the
   * columns from its edge that moves, as many as are in sight
   */
  getWidthSource: () => HTMLElement | null | undefined;
};

/**
 * The container's rows (see `FLOW_ROWS`) in columns, laid out here rather than with CSS columns, so a change in their
 * number can be animated as the rows flowing from one column into the next. While `getWidthSource()` changes width
 * (until whatever animates it ends), the rows are laid out afresh every frame in as many columns as are in sight from
 * its moving edge, the column only partly in sight faded and filled only as far down as it's in sight (see
 * `shownHeight()`), so rows flow on into it, or back out of it, a few at a time. Laid out the same way at either end,
 * nothing jumps as the change starts or ends.
 *
 * The container's width is its final width throughout (the columns' total), each column an equal part of it.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function useFlowColumns(containerRef: RefObject<HTMLElement>, { columns, anchor, getWidthSource }: Options) {
  const previousColumns = useRef(columns);
  const animating = useRef(false);
  const optionsRef = useRef({ anchor, getWidthSource });
  optionsRef.current = { anchor, getWidthSource };

  function measure() {
    const container = containerRef.current;
    if (!container) return undefined;
    const rows = [...container.querySelectorAll<HTMLElement>(FLOW_ROWS)];
    const groupElements = [...container.querySelectorAll<HTMLElement>(GROUP)];
    const continuedElements = groupElements.map((group) => [...group.querySelectorAll<HTMLElement>(CONTINUED)]);
    const columnWidth = container.clientWidth / columns;
    for (const row of [...rows, ...continuedElements.flat()]) row.style.width = `${columnWidth}px`;
    const groups = rows.map((row) => {
      const group = row.closest<HTMLElement>(GROUP);
      return group ? groupElements.indexOf(group) : -1;
    });
    // How many rows after each are kept with it: a heading's first fields, as many as there are in its group
    const keepWithNext = rows.map((row, index) => {
      if (!row.matches(KEEP_WITH_NEXT)) return 0;
      let kept = 0;
      while (kept < KEPT_WITH && groups[index + kept + 1] === groups[index]) kept++;
      return kept;
    });
    return {
      container,
      rows,
      continuedElements,
      columnWidth,
      layout: {
        heights: rows.map((row) => row.offsetHeight),
        keepWithNext,
        collapse: rows.map(
          (row) => parseFloat(getComputedStyle(row).getPropertyValue("--collapse-at-column-top")) || 0,
        ),
        groups,
        continuedHeight: continuedElements.flat()[0]?.offsetHeight ?? 0,
      },
    };
  }

  /**
   * Put the rows in `shownColumns` columns (maybe a fraction of one more, part way through a change), the first against
   * the side away from the anchored one, and the last, only partly in sight, faded in as much as it's in sight
   */
  function place(
    { container, rows, continuedElements, columnWidth, layout }: NonNullable<ReturnType<typeof measure>>,
    shownColumns: number,
  ) {
    const height = shownHeight(layout, shownColumns);
    const { placements, continued } = flow(layout, height);
    const offset = optionsRef.current.anchor === "end" ? container.clientWidth - shownColumns * columnWidth : 0;
    const partColumn = Math.floor(shownColumns);
    const part = shownColumns - partColumn;
    const position = (element: HTMLElement, { column, top }: Placement) => {
      element.style.transform = `translate(${offset + column * columnWidth}px, ${top}px)`;
      element.style.opacity = column === partColumn && part > 0.001 ? String(part) : "";
    };
    rows.forEach((row, index) => {
      position(row, placements[index]);
      // A heading at the top of a column has nothing above it to set it apart from
      row.toggleAttribute("data-column-top", index === 0 || placements[index - 1].column !== placements[index].column);
    });
    // Each group's "continued" where it carries on into another column, the rest hidden
    const used = continuedElements.map(() => 0);
    for (const placement of continued) {
      const element = continuedElements[placement.group]?.[used[placement.group]++];
      if (!element) continue;
      position(element, placement);
      element.toggleAttribute("data-shown", true);
    }
    continuedElements.forEach((elements, group) =>
      elements.slice(used[group]).forEach((element) => {
        element.toggleAttribute("data-shown", false);
      }),
    );
    container.style.height = `${height}px`;
  }

  function layOut() {
    if (animating.current) return;
    const measured = measure();
    if (!measured) return;
    place(measured, columns);
  }

  const layOutRef = useRef(layOut);
  layOutRef.current = layOut;

  // After every render, as rows come and go (found by name, "Set only") or change (a field's editor opened)
  useLayoutEffect(() => {
    if (previousColumns.current === columns) layOut();
  });

  // And as a row changes size on its own (e.g. Stash's editor in it loads what it lists)
  const observer = useRef<ResizeObserver>();
  useEffect(() => {
    // The latest layOut(), not this render's, which has the number of columns there were then
    const resizeObserver = new ResizeObserver(() => layOutRef.current());
    observer.current = resizeObserver;
    return () => resizeObserver.disconnect();
  }, []);
  useLayoutEffect(() => {
    for (const row of containerRef.current?.querySelectorAll<HTMLElement>(FLOW_ROWS) ?? [])
      observer.current?.observe(row);
  });

  // A change in the number of columns flows the rows from the old columns into the new, as many columns at each moment
  // as are in sight from the edge of the width source that moves
  // biome-ignore lint/correctness/useExhaustiveDependencies: only their number changing flows them, from the measurements this render makes
  useLayoutEffect(() => {
    const from = previousColumns.current;
    previousColumns.current = columns;
    if (from === columns) return;
    const measured = measure();
    if (!measured) return;
    const source = optionsRef.current.getWidthSource();
    if (!source || prefersReducedMotion()) {
      place(measured, columns);
      return;
    }
    const { container, columnWidth } = measured;
    const shownColumns = () => {
      const sourceRect = source.getBoundingClientRect();
      const sourceLeft = sourceRect.left + source.clientLeft;
      const containerRect = container.getBoundingClientRect();
      const inSight =
        optionsRef.current.anchor === "end"
          ? containerRect.right - sourceLeft
          : sourceLeft + source.clientWidth - containerRect.left;
      return Math.min(Math.max(from, columns), Math.max(Math.min(from, columns), inSight / columnWidth));
    };
    const start = performance.now();
    animating.current = true;
    let frame = 0;
    let frames = 0;
    const step = () => {
      frames += 1;
      // Once whatever's changing its width has finished (given a frame for it to start)
      if ((frames > 2 && !isAnimating(source)) || performance.now() - start > MAX_FLOW_MS) {
        animating.current = false;
        place(measured, columns);
        return;
      }
      place(measured, shownColumns());
      frame = requestAnimationFrame(step);
    };
    place(measured, from);
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      animating.current = false;
    };
  }, [columns]);
}
