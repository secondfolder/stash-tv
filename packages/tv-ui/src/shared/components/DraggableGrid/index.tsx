import React, { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, useDragControls, useReducedMotion } from "framer-motion";
import cx from "classnames";
import "./DraggableGrid.css";

/** How long a touch has to be held on an item before it's dragged: until then, moving scrolls */
const TOUCH_HOLD_DELAY = 300;
/** How far a touch can move while it's held, and still be held */
const TOUCH_HOLD_SLOP = 8;

type RenderItemProps = {
  index: number;
  /** Whether it's being dragged */
  dragging: boolean;
  /** Whether this is the ghost of the item dragged, where it goes if it's let go */
  ghost: boolean;
};

/** Elements in an item that are pressed rather than dragged: pressing one doesn't start a drag */
const NOT_DRAGGED = "[data-no-drag]";

/**
 * A grid of items reordered by dragging any of them, as `DraggableList` reorders a list: built the same way, on
 * framer-motion's drag (its `Reorder`, which `DraggableList` uses, only goes in one direction). The item follows the
 * pointer, lifted, a faded ghost of it shows where it'll go, the others slide aside for it, and let go, it slides into
 * its place.
 *
 * The grid's layout is up to its CSS (a CSS grid, across its rows or down its columns): where an item goes is worked
 * out from where the items are laid out, not where they're seen while sliding, so the place doesn't change under a
 * pointer held still. A touch drags an item once it's held for a moment, so the grid can still be scrolled by touch.
 *
 * @see docs/settings-panel.md § "Draggable grid"
 */
export default function DraggableGrid<Item>({
  className,
  items,
  getItemKey,
  onItemsOrderChange,
  renderItem,
  getItemProps,
  disabled = false,
  style,
  "aria-label": ariaLabel,
}: {
  className?: string;
  style?: React.CSSProperties;
  items: Item[];
  getItemKey: (item: Item) => string;
  onItemsOrderChange: (newOrder: Item[]) => void;
  renderItem: (item: Item, props: RenderItemProps) => ReactNode;
  /** An item's own class and attributes */
  getItemProps?: (
    item: Item,
  ) => { className?: string } & Record<`data-${string}` | `aria-${string}`, string | undefined>;
  /** Not reordered, e.g. while there's only one item */
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const gridRef = useRef<HTMLOListElement>(null);
  // The item dragged, from when it's picked up until it's slid into its place
  const [dragged, setDragged] = useState<string>();
  const [ghostBox, setGhostBox] = useState<{ left: number; top: number; width: number; height: number }>();
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const reduceMotion = useReducedMotion();

  // The ghost goes where the dragged item's laid out (it's seen under the pointer)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the items being reordered moves where that is
  useLayoutEffect(() => {
    if (dragged === undefined) {
      setGhostBox(undefined);
      return;
    }
    const element = itemElements(gridRef.current).find((element) => element.dataset.gridKey === dragged);
    if (!element) return;
    const box = {
      left: element.offsetLeft,
      top: element.offsetTop,
      width: element.offsetWidth,
      height: element.offsetHeight,
    };
    setGhostBox((current) =>
      current && Object.entries(box).every(([key, value]) => current[key as keyof typeof box] === value)
        ? current
        : box,
    );
  }, [dragged, items]);

  // A touch held, then dragging an item, mustn't scroll the drawer as well
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const onTouchMove = (event: TouchEvent) => {
      if (draggingRef.current) event.preventDefault();
    };
    grid.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => grid.removeEventListener("touchmove", onTouchMove);
  }, []);
  const draggingRef = useRef(false);

  function onDrag(key: string, event: MouseEvent | TouchEvent | PointerEvent) {
    const point = "clientX" in event ? event : event.touches[0];
    if (!point) return;
    const current = itemsRef.current;
    const from = current.findIndex((item) => getItemKey(item) === key);
    const to = slotAt(gridRef.current, point.clientX, point.clientY);
    if (from < 0 || to === undefined || to === from) return;
    const reordered = [...current];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    onItemsOrderChange(reordered);
  }

  const draggedIndex = items.findIndex((item) => getItemKey(item) === dragged);
  return (
    <ol
      className={cx("DraggableGrid", className, { "is-dragging": dragged !== undefined })}
      ref={gridRef}
      style={style}
      aria-label={ariaLabel}
    >
      {items.map((item, index) => {
        const key = getItemKey(item);
        return (
          <GridItem
            key={key}
            itemKey={key}
            disabled={disabled}
            itemProps={getItemProps?.(item)}
            dragging={dragged === key}
            onDragStart={() => {
              draggingRef.current = true;
              setDragged(key);
            }}
            onDrag={(event) => onDrag(key, event)}
            onDragEnd={() => {
              draggingRef.current = false;
            }}
            onSettled={() => setDragged((current) => (current === key ? undefined : current))}
          >
            {renderItem(item, { index, dragging: dragged === key, ghost: false })}
          </GridItem>
        );
      })}
      {ghostBox && draggedIndex >= 0 && (
        <motion.li
          className="grid-ghost"
          aria-hidden
          // @ts-expect-error -- React 18's types don't know `inert` yet
          inert=""
          // Where it is when it appears, then sliding along with the items moving aside for it
          initial={false}
          animate={ghostBox}
          transition={reduceMotion ? { duration: 0 } : undefined}
        >
          {renderItem(items[draggedIndex], { index: draggedIndex, dragging: false, ghost: true })}
        </motion.li>
      )}
    </ol>
  );
}

function GridItem({
  itemKey,
  disabled,
  itemProps,
  dragging,
  onDragStart,
  onDrag,
  onDragEnd,
  onSettled,
  children,
}: {
  itemKey: string;
  disabled: boolean;
  itemProps?: { className?: string } & Record<string, string | undefined>;
  dragging: boolean;
  onDragStart: () => void;
  onDrag: (event: MouseEvent | TouchEvent | PointerEvent) => void;
  onDragEnd: () => void;
  onSettled: () => void;
  children: ReactNode;
}) {
  const controls = useDragControls();
  const reduceMotion = useReducedMotion();
  // Whether the click ending a press was a drag, so it doesn't press what it was let go over
  const dragged = useRef(false);
  // A touch being held before it drags
  const cancelHold = useRef<() => void>();
  useEffect(() => () => cancelHold.current?.(), []);

  function onPointerDown(event: React.PointerEvent) {
    dragged.current = false;
    if (disabled || event.button !== 0 || (event.target as Element).closest(NOT_DRAGGED)) return;
    const nativeEvent = event.nativeEvent;
    if (event.pointerType !== "touch") {
      controls.start(nativeEvent);
      return;
    }
    // Held still for a moment, a touch drags the item: moved sooner, it scrolls
    const { clientX, clientY, pointerId } = nativeEvent;
    const cancel = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cancel);
      window.removeEventListener("pointercancel", cancel);
      cancelHold.current = undefined;
    };
    const onMove = (move: PointerEvent) => {
      if (move.pointerId === pointerId && Math.hypot(move.clientX - clientX, move.clientY - clientY) > TOUCH_HOLD_SLOP)
        cancel();
    };
    const timer = setTimeout(() => {
      cancel();
      controls.start(nativeEvent);
    }, TOUCH_HOLD_DELAY);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cancel);
    window.addEventListener("pointercancel", cancel);
    cancelHold.current = cancel;
  }

  const { className, ...attributes } = itemProps ?? {};
  return (
    <motion.li
      {...attributes}
      className={cx("grid-item", className, { dragging, draggable: !disabled })}
      data-grid-key={itemKey}
      layout="position"
      transition={reduceMotion ? { duration: 0 } : undefined}
      drag={!disabled}
      dragListener={false}
      dragControls={controls}
      dragSnapToOrigin
      dragMomentum={false}
      whileDrag={{ scale: 1.06, rotate: reduceMotion ? 0 : 2 }}
      onPointerDown={onPointerDown}
      onDragStart={() => {
        dragged.current = true;
        onDragStart();
      }}
      onDrag={(event) => onDrag(event)}
      onDragEnd={onDragEnd}
      onDragTransitionEnd={onSettled}
      onClickCapture={(event) => {
        if (!dragged.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      // A long press is a drag, not the browser's menu
      onContextMenu={(event) => {
        if (!disabled && event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === "touch")
          event.preventDefault();
      }}
    >
      {children}
    </motion.li>
  );
}

/** The grid's items, without the ghost */
function itemElements(grid: HTMLElement | null) {
  return grid
    ? [...grid.children].filter(
        (child): child is HTMLElement => child instanceof HTMLElement && !!child.dataset.gridKey,
      )
    : [];
}

/**
 * The place in the grid a pointer's over: the item whose box it's in, with half the gaps around it, or the nearest
 * one, from where the items are laid out (`offsetLeft`/`offsetTop`, without the transforms they slide with), so it
 * doesn't change under a pointer held still as items slide past. However the grid's laid out (across its rows, or down
 * its columns). Nothing when it's well above or below the grid.
 */
function slotAt(grid: HTMLElement | null, clientX: number, clientY: number): number | undefined {
  const elements = itemElements(grid);
  if (!grid || !elements.length) return undefined;
  const style = getComputedStyle(grid);
  const columnGap = parseFloat(style.columnGap) || 0;
  const rowGap = parseFloat(style.rowGap) || 0;
  const gridBox = grid.getBoundingClientRect();
  const x = clientX - gridBox.left;
  const y = clientY - gridBox.top;
  const boxes = elements.map((element) => ({
    left: element.offsetLeft - columnGap / 2,
    right: element.offsetLeft + element.offsetWidth + columnGap / 2,
    top: element.offsetTop - rowGap / 2,
    bottom: element.offsetTop + element.offsetHeight + rowGap / 2,
  }));
  const top = Math.min(...boxes.map((box) => box.top));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  const margin = (elements[0].offsetHeight + rowGap) / 2;
  if (y < top - margin || y > bottom + margin) return undefined;
  let nearest = 0;
  let nearestDistance = Infinity;
  boxes.forEach((box, index) => {
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    const distance = Math.hypot(dx, dy);
    if (distance < nearestDistance) {
      nearest = index;
      nearestDistance = distance;
    }
  });
  return nearest;
}
