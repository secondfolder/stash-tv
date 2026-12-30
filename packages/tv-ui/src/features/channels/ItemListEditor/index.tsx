import React, { useEffect, useId, useRef, useState } from "react";
import { Button, ButtonGroup, Form } from "react-bootstrap";
import { CheckLg, ChevronLeft, PlusLg, XLg } from "react-bootstrap-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faList, faTableCellsLarge } from "@fortawesome/free-solid-svg-icons";
import { useApolloClient } from "@apollo/client";
import cx from "classnames";
import TextUtils from "stash-ui/dist/src/utils/text";
import { useTvConfig } from "../../../config/tvConfig";
import { useDraftValue } from "../../../shared/hooks/useDraftValue";
import { useChannelFilterSaving } from "../useChannelFilterSaving";
import { useShownChannel } from "../shown-filter";
import { jumpToPosition, useCurrentFeedPosition } from "../../feed/feed-store";
import type { ChannelSourceEntityType, ItemListSource } from "../channel-config";
import { useChannel } from "../channel-lists";
import { addIds, updateItemList } from "../item-lists";
import { ConfigListItem } from "../../../shared/components/ConfigList";
import DraggableGrid from "../../../shared/components/DraggableGrid";
import { DRAWER_COLUMN_WIDTH, type DrawerLayout, useDrawerColumns } from "../../../shared/helpers/drawer-columns";
import { SearchInput } from "../../../shared/components/SearchInput";
import { useFeedback } from "../../../shared/components/FeedbackOverlay";
import { fetchListItems, type ListItemInfo, searchListItems } from "./item-list-queries";
import "./ItemListEditor.scss";
import { useChannelsState } from "../channelsState";

/**
 * Editing a list of scenes or markers (a channel with an `ItemListSource`), in the settings panel in place of its
 * sections, as a channel's filter is edited: a header with the way back to the channels, the list's name, and buttons
 * showing it as rows or a grid of thumbnails; the list, reordered by dragging, with a box finding more to add to it; and
 * for a temporary channel, a footer saving it. The feed previews the list beside it as it's edited. Changes are made
 * to the channel as they're made: a saved one's are saved.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

const typeNames = {
  scene: { one: "scene", many: "scenes", title: "Scene" },
  marker: { one: "marker", many: "markers", title: "Marker" },
} as const satisfies Record<ChannelSourceEntityType, { one: string; many: string; title: string }>;

function closeEditor() {
  useChannelsState.getState().set("channelFilterEditor", null);
}

/** The channel's list, if it shows one */
function useItemList(channelId: string) {
  const { channel, temporary } = useChannel(channelId);
  const source = channel?.sources[0];
  return { channel, temporary, list: source?.type === "item-list" ? source : undefined };
}

/** The list's ids, changed here at once and in the channel once they've been still for a moment (see `useDraftValue`) */
function useListIds(channelId: string, list: ItemListSource | undefined) {
  return useDraftValue<string[]>(list?.ids ?? [], (ids) => updateItemList(channelId, (source) => ({ ...source, ids })));
}

export function ItemListEditorHeader({ channelId }: { channelId: string }) {
  const { list } = useItemList(channelId);
  const [name, setName] = useDraftValue(list?.name ?? "", (name) =>
    updateItemList(channelId, (source) => ({ ...source, name })),
  );
  const view = useChannelsState((state) => state.itemListView);
  const nameId = useId();
  return (
    <div className="ItemListEditorHeader">
      <div className="header-top">
        <Button variant="link" className="back-to-channels" onClick={closeEditor}>
          <ChevronLeft aria-hidden /> Channels
        </Button>
      </div>
      {list && (
        <div className="list-name-and-view">
          <div className="list-name">
            <label htmlFor={nameId} className="list-name-prefix">
              {typeNames[list.entityType].title} list name:
            </label>
            <Form.Control
              id={nameId}
              className="btn-secondary"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          {/* As Stash's own lists choose how they're shown, with the same icons */}
          <ButtonGroup className="list-view" aria-label="Show as">
            {(
              [
                ["list", faList, "List"],
                ["grid", faTableCellsLarge, "Grid"],
              ] as const
            ).map(([option, icon, label]) => (
              <Button
                key={option}
                variant="secondary"
                active={view === option}
                aria-pressed={view === option}
                aria-label={label}
                title={label}
                onClick={() => useChannelsState.getState().set("itemListView", option)}
              >
                <FontAwesomeIcon icon={icon} />
              </Button>
            ))}
          </ButtonGroup>
        </div>
      )}
    </div>
  );
}

export function ItemListEditorBody({
  channelId,
  columns,
  onLayoutChange,
}: {
  channelId: string;
  /** How many of the drawer's columns wide it is */
  columns: number;
  /** Called with how many columns it needs (see `useDrawerColumns()`) */
  onLayoutChange: (layout: DrawerLayout) => void;
}) {
  const { list } = useItemList(channelId);
  const [ids, setIds] = useListIds(channelId, list);
  const view = useChannelsState((state) => state.itemListView);
  const ref = useRef<HTMLDivElement>(null);
  // As the filter editor does, the drawer widens into columns until the list's seen without scrolling, fitting more
  // rows, or thumbnails, on a line. Wherever there's room for more than one, the box adding to the list is in a column
  // of its own, the last, beside the list
  const besideList = columns > 1;
  const listColumns = besideList ? columns - 1 : 1;
  useDrawerColumns({
    ref,
    columns,
    onLayoutChange,
    deps: [view],
    measure: (editor, scroller) => {
      const listPart = editor.querySelector<HTMLElement>(".list-part");
      const items = editor.querySelector<HTMLElement>(".list-items");
      // Its heading and search box: what it finds is a list as long however wide it is
      const addBar = editor.querySelector<HTMLElement>(".add-items-bar");
      if (!listPart) return;
      const available = scroller.clientHeight - (editor.offsetTop - scroller.offsetTop);
      // In one column, the list's as wide as a column's content
      const style = getComputedStyle(scroller);
      const oneColumnWidth =
        DRAWER_COLUMN_WIDTH - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      let listHeight = listPart.offsetHeight;
      if (items) {
        const inOneColumn = view === "grid" ? gridHeightInWidth(items, oneColumnWidth) : rowsHeightInOneColumn(items);
        listHeight += inOneColumn - items.offsetHeight;
      }
      const addHeight = (addBar?.offsetHeight ?? 0) + ADD_ITEMS_SPACING;
      return { contentHeight: listHeight + addHeight, besideHeight: addHeight, available };
    },
  });
  const leftHandedUi = useTvConfig((state) => state.leftHandedUi);
  const client = useApolloClient();
  // What's known of each item, and those no longer in Stash
  const [info, setInfo] = useState<ReadonlyMap<string, ListItemInfo>>(new Map());
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const [loadError, setLoadError] = useState<string>();
  // Where the feed is in the list: it's previewed beside the editor
  const { channelId: shownChannelId } = useShownChannel();
  const currentPosition = useCurrentFeedPosition();
  const playing = shownChannelId === channelId ? ids[currentPosition ?? -1] : undefined;

  // Fetch what isn't known yet of what's listed
  const entityType = list?.entityType;
  // (As a string, so they're only fetched again when they change)
  const unknownIds = ids.filter((id) => !info.has(id) && !missing.has(id)).join(",");
  useEffect(() => {
    if (!entityType || !unknownIds) return;
    let cancelled = false;
    fetchListItems(client, entityType, unknownIds.split(","))
      .then(({ found, missing: notFound }) => {
        if (cancelled) return;
        setInfo((known) => new Map([...known, ...found]));
        if (notFound.size) setMissing((known) => new Set([...known, ...notFound]));
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [client, entityType, unknownIds]);

  if (!list) return null;
  const names = typeNames[list.entityType];

  const remove = (id: string) => setIds((current) => current.filter((other) => other !== id));
  // The feed's showing the list, so its items are where they are in it
  const show = (id: string) => {
    const index = ids.indexOf(id);
    if (index >= 0 && shownChannelId === channelId) jumpToPosition(index);
  };
  const itemProps = (id: string) => ({
    id,
    info: info.get(id),
    missing: missing.has(id),
    playing: id === playing,
    names,
    onShow: () => show(id),
    onRemove: () => remove(id),
  });

  return (
    <div
      className={cx("ItemListEditorBody", `anchor-${leftHandedUi ? "start" : "end"}`, { "add-beside": besideList })}
      ref={ref}
      style={
        {
          // In its final width (its columns'), as the filter editor's fields, against the drawer's outer edge, so nothing
          // in it rewraps while the drawer widens or narrows, and what's there stays put. One column fits a phone's narrower
          // drawer
          width: columns > 1 ? `calc(${columns * DRAWER_COLUMN_WIDTH}px - 2 * var(--content-padding))` : undefined,
          "--add-items-width": `calc(${DRAWER_COLUMN_WIDTH}px - 2 * var(--content-padding))`,
        } as React.CSSProperties
      }
    >
      <div className="list-part">
        <p className="list-count text-muted">{ids.length === 1 ? `1 ${names.one}` : `${ids.length} ${names.many}`}</p>
        {loadError && <Form.Text className="text-danger">Couldn't load the list: {loadError}</Form.Text>}
        {ids.length === 0 && (
          <p className="text-muted empty-list">
            No {names.many} in this list yet. Find some {besideList ? "beside it" : "below"} to add them.
          </p>
        )}
        {ids.length > 0 && view === "list" && (
          <ItemRows ids={ids} setIds={setIds} itemProps={itemProps} columns={listColumns} />
        )}
        {ids.length > 0 && view === "grid" && (
          <ItemGrid ids={ids} setIds={setIds} itemProps={itemProps} columns={listColumns} />
        )}
      </div>
      <AddItems
        entityType={list.entityType}
        ids={ids}
        onAdd={(item) => {
          setInfo((known) => new Map(known).set(item.id, item));
          setIds((current) => addIds(current, [item.id]));
        }}
      />
    </div>
  );
}

/** The space above the box adding to the list, below the list (`.add-items`'s margin) */
const ADD_ITEMS_SPACING = 24;

type ItemProps = {
  id: string;
  info?: ListItemInfo;
  missing: boolean;
  playing: boolean;
  names: (typeof typeNames)[ChannelSourceEntityType];
  onShow: () => void;
  onRemove: () => void;
};

/** What an item's called: its title, or that it's gone or still loading */
function itemTitle({ id, info, missing, names }: Pick<ItemProps, "id" | "info" | "missing" | "names">) {
  if (info) return info.title;
  return missing ? `Missing ${names.one} (${id}): no longer in Stash` : "Loading…";
}

function Thumbnail({ info, children }: { info?: ListItemInfo; children?: React.ReactNode }) {
  return (
    <div className="item-thumbnail">
      {info?.thumbnail && <img src={info.thumbnail} alt="" loading="lazy" draggable={false} />}
      {children}
    </div>
  );
}

function RemoveButton({ title, onRemove }: { title: string; onRemove: () => void }) {
  return (
    <Button
      variant="link"
      className="remove-item muted"
      data-no-drag
      aria-label={`Remove ${title}`}
      title="Remove from the list"
      onClick={onRemove}
    >
      <XLg className="bold-icon" />
    </Button>
  );
}

/** An item as a row of the list: dragged anywhere (its handle's only a cue), shown in the feed by clicking it */
function ItemRow({ draggable, ...props }: ItemProps & { draggable: boolean }) {
  const { info, missing, playing, onShow, onRemove } = props;
  const title = itemTitle(props);
  return (
    <ConfigListItem
      className={cx("list-item", { missing, playing })}
      dragHandleProps={draggable ? {} : undefined}
      title={
        <Button variant="link" className="show-item" onClick={onShow}>
          <Thumbnail info={info} />
          <span className="item-text">
            <span className="item-title">{title}</span>
            {info?.details && <span className="item-details text-muted">{info.details}</span>}
          </span>
          {info?.time !== undefined && (
            <span className="item-time text-muted">{TextUtils.secondsToTimestamp(info.time)}</span>
          )}
        </Button>
      }
      controls={<RemoveButton title={title} onRemove={onRemove} />}
    />
  );
}

type ListViewProps = {
  ids: string[];
  setIds: (ids: string[]) => void;
  itemProps: (id: string) => ItemProps;
  /** How many of the drawer's columns it's laid out in */
  columns: number;
};

/** Its items in a `DraggableGrid`, any of them dragged to a new place: the shared part of the rows and the grid */
function ListItems({
  ids,
  setIds,
  itemProps,
  columns,
  className,
  style,
  renderItem,
  getItemClassName,
}: ListViewProps & {
  className: string;
  style?: React.CSSProperties;
  renderItem: (props: ItemProps, index: number) => React.ReactNode;
  getItemClassName?: (index: number) => string | undefined;
}) {
  const indexes = new Map(ids.map((id, index) => [id, index]));
  return (
    <DraggableGrid<string>
      className={cx("list-items", className, { "several-columns": columns > 1 })}
      style={{ ...style, "--list-columns": columns } as React.CSSProperties}
      items={ids}
      getItemKey={(id) => id}
      onItemsOrderChange={setIds}
      disabled={ids.length < 2}
      getItemProps={(id) => {
        const { missing, playing } = itemProps(id);
        return {
          className: cx({ missing, playing }, getItemClassName?.(indexes.get(id) ?? 0)),
          "data-item-id": id,
          "aria-current": playing ? "true" : undefined,
        };
      }}
      renderItem={(id, { index }) => renderItem(itemProps(id), index)}
    />
  );
}

/** The list as rows, left to right across the columns, then on to the next line */
function ItemRows(props: ListViewProps) {
  return (
    <ListItems
      {...props}
      className="item-list-rows ConfigList"
      // Shaded as a checkerboard: every other one along a line, and the other way on the next, so no two side by side or
      // one above the other are alike (in one column, every other row, as a ConfigList is)
      getItemClassName={(index) =>
        (Math.floor(index / props.columns) + (index % props.columns)) % 2 === 0 ? "shaded" : undefined
      }
      renderItem={(item) => <ItemRow {...item} draggable={props.ids.length > 1} />}
    />
  );
}

/** The list as a grid of numbered thumbnails */
function ItemGrid(props: ListViewProps) {
  return (
    <ListItems
      {...props}
      className="item-grid"
      renderItem={(item, index) => {
        const title = itemTitle(item);
        return (
          <>
            <Button variant="link" className="show-item" onClick={item.onShow} title={title}>
              <Thumbnail info={item.info}>
                <span className="item-number">{index + 1}</span>
              </Thumbnail>
              <span className="item-title">{title}</span>
            </Button>
            <RemoveButton title={title} onRemove={item.onRemove} />
          </>
        );
      }}
    />
  );
}

/** How tall the grid would be laid out `width` wide, from how it's laid out now */
function gridHeightInWidth(grid: HTMLElement, width: number) {
  const items = [...grid.querySelectorAll<HTMLElement>(":scope > .grid-item")];
  const first = items[0];
  if (!first) return grid.offsetHeight;
  const style = getComputedStyle(grid);
  const columnGap = parseFloat(style.columnGap) || 0;
  const rowGap = parseFloat(style.rowGap) || 0;
  const minWidth = parseFloat(style.getPropertyValue("--grid-item-min-width")) || first.offsetWidth;
  const perRow = Math.max(1, Math.floor((width + columnGap) / (minWidth + columnGap)));
  const rows = Math.ceil(items.length / perRow);
  return rows * (first.offsetHeight + rowGap) - rowGap;
}

/** How tall the rows would be in one column: all of them, one after another */
function rowsHeightInOneColumn(rows: HTMLElement) {
  return [...rows.querySelectorAll<HTMLElement>(":scope > .grid-item")].reduce(
    (total, row) => total + row.offsetHeight,
    0,
  );
}

/** How long typing has to stop for before what's typed is looked for */
const SEARCH_DELAY = 300;

/** A box finding scenes or markers to add, each found added to the end of the list with its + */
function AddItems({
  entityType,
  ids,
  onAdd,
}: {
  entityType: ChannelSourceEntityType;
  ids: string[];
  onAdd: (item: ListItemInfo) => void;
}) {
  const client = useApolloClient();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<ListItemInfo[]>();
  const names = typeNames[entityType];

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setFound(undefined);
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(() => {
      searchListItems(client, entityType, trimmed)
        .then((items) => {
          if (!cancelled) setFound(items);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          useFeedback
            .getState()
            .setFeedback(
              `Couldn't find ${typeNames[entityType].many}: ${error instanceof Error ? error.message : String(error)}`,
              {
                displayDuration: 5000,
              },
            );
        });
    }, SEARCH_DELAY);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [client, query, entityType]);

  return (
    <div className="add-items">
      {/* Beside the list, it stays at the top as the list's scrolled */}
      <div className="add-items-bar">
        <h6 className="add-items-heading">Add {names.many}</h6>
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={`Find ${names.many} to add`}
          aria-label={`Find ${names.many} to add`}
        />
      </div>
      {found && found.length === 0 && <p className="text-muted no-matches">No {names.many} match</p>}
      {found && found.length > 0 && (
        <ul className="found-items" aria-label={`${names.title}s found`}>
          {found.map((item) => {
            const added = ids.includes(item.id);
            return (
              <li key={item.id} className={cx("found-item", { added })}>
                <Thumbnail info={item} />
                <span className="item-text">
                  <span className="item-title">{item.title}</span>
                  {item.details && <span className="item-details text-muted">{item.details}</span>}
                </span>
                <Button
                  variant="link"
                  className="add-item"
                  aria-label={added ? `${item.title} is in the list` : `Add ${item.title}`}
                  title={added ? "In the list" : "Add to the end of the list"}
                  disabled={added}
                  onClick={() => onAdd(item)}
                >
                  {added ? <CheckLg className="bold-icon" /> : <PlusLg className="bold-icon" />}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** For a temporary channel, saving it, as its + in the channel list does: nothing for a saved one, whose changes are saved as they're made */
export function ItemListEditorFooter({ channelId }: { channelId: string }) {
  const { channel, temporary } = useItemList(channelId);
  const { saveTemporaryChannel } = useChannelFilterSaving();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  if (!channel) return null;
  // Empty, but still there, keeping the close button in its corner
  if (!temporary) return <div className="ItemListEditorFooter" />;
  return (
    <div className="ItemListEditorFooter">
      {error && <Form.Text className="text-danger save-error">Couldn't save: {error}</Form.Text>}
      <span className="text-muted saved-note">
        A temporary channel: gone once Stash TV is closed, unless it's saved
      </span>
      <Button
        variant="primary"
        className="save-button"
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          setError(undefined);
          try {
            await saveTemporaryChannel(channel);
            closeEditor();
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
          } finally {
            setSaving(false);
          }
        }}
      >
        Save channel
      </Button>
    </div>
  );
}
