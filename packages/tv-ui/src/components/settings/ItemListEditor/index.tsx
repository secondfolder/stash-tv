import React, { useEffect, useId, useRef, useState } from "react";
import { Button, ButtonGroup, Form } from "react-bootstrap";
import { CheckLg, ChevronLeft, PlusLg, XLg } from "react-bootstrap-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faList, faTableCellsLarge } from "@fortawesome/free-solid-svg-icons";
import { useApolloClient } from "@apollo/client";
import cx from "classnames";
import TextUtils from "stash-ui/dist/src/utils/text";
import { useGlobalState } from "../../../store/globalState";
import { useDraftValue } from "../../../hooks/useDraftValue";
import { useChannelFilterSaving } from "../../../hooks/useChannelFilterSaving";
import { useMediaItemFilters } from "../../../hooks/useMediaItemFilters";
import { jumpToPosition, useCurrentFeedPosition } from "../../../hooks/useMediaItems";
import { ChannelSourceEntityType, ItemListSource } from "../../channels/channel-config";
import { useChannel } from "../../channels/channel-lists";
import { addIds, moveId, updateItemList } from "../../channels/item-lists";
import { ConfigList, ConfigListItem } from "../ConfigList";
import DraggableGrid from "../../DraggableGrid";
import { DRAWER_COLUMN_WIDTH, DrawerLayout, useDrawerColumns } from "../SideDrawer/drawer-columns";
import { SearchInput } from "../../SearchInput";
import { useFeedback } from "../../FeedbackOverlay";
import { fetchListItems, ListItemInfo, searchListItems } from "./item-list-queries";
import "./ItemListEditor.scss";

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
} as const satisfies Record<ChannelSourceEntityType, { one: string, many: string, title: string }>

function closeEditor() {
  useGlobalState.getState().set("channelFilterEditor", null)
}

/** The channel's list, if it shows one */
function useItemList(channelId: string) {
  const { channel, temporary } = useChannel(channelId)
  const source = channel?.sources[0]
  return { channel, temporary, list: source?.type === "item-list" ? source : undefined }
}

/** The list's ids, changed here at once and in the channel once they've been still for a moment (see `useDraftValue`) */
function useListIds(channelId: string, list: ItemListSource | undefined) {
  return useDraftValue<string[]>(list?.ids ?? [], ids => updateItemList(channelId, source => ({ ...source, ids })))
}

export function ItemListEditorHeader({ channelId }: { channelId: string }) {
  const { list } = useItemList(channelId)
  const [name, setName] = useDraftValue(list?.name ?? "", name => updateItemList(channelId, source => ({ ...source, name })))
  const view = useGlobalState(state => state.itemListView)
  const nameId = useId()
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
            <label htmlFor={nameId} className="list-name-prefix">{typeNames[list.entityType].title} list name:</label>
            <Form.Control
              id={nameId}
              className="btn-secondary"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          {/* As Stash's own lists choose how they're shown, with the same icons */}
          <ButtonGroup className="list-view" aria-label="Show as">
            {([["list", faList, "List"], ["grid", faTableCellsLarge, "Grid"]] as const).map(([option, icon, label]) => (
              <Button
                key={option}
                variant="secondary"
                active={view === option}
                aria-pressed={view === option}
                aria-label={label}
                title={label}
                onClick={() => useGlobalState.getState().set("itemListView", option)}
              >
                <FontAwesomeIcon icon={icon} />
              </Button>
            ))}
          </ButtonGroup>
        </div>
      )}
    </div>
  )
}

export function ItemListEditorBody({ channelId, columns, onLayoutChange }: {
  channelId: string
  /** How many of the drawer's columns wide it is */
  columns: number
  /** Called with how many columns it needs (see `useDrawerColumns()`) */
  onLayoutChange: (layout: DrawerLayout) => void
}) {
  const { list } = useItemList(channelId)
  const [ids, setIds] = useListIds(channelId, list)
  const view = useGlobalState(state => state.itemListView)
  const ref = useRef<HTMLDivElement>(null)
  // As the filter editor does, the drawer widens into columns until the grid's seen without scrolling (as rows, the
  // list's no shorter for being wider, so it's one column)
  useDrawerColumns({
    ref,
    columns,
    onLayoutChange,
    maxColumns: view === "grid" ? Infinity : 1,
    measure: (editor, scroller) => {
      const grid = editor.querySelector<HTMLElement>(".item-grid")
      const addItems = editor.querySelector<HTMLElement>(".add-items")
      // Up to the box finding more to add: what it finds is a list as long however wide it is
      const found = addItems?.querySelector<HTMLElement>(".found-items, .no-matches")
      const height = editor.offsetHeight - (found?.offsetHeight ?? 0)
      const available = scroller.clientHeight - (editor.offsetTop - scroller.offsetTop)
      if (!grid) return { contentHeight: height, available }
      return { contentHeight: height - grid.offsetHeight + gridHeightInOneColumn(grid, columns), available }
    },
  })
  const client = useApolloClient()
  // What's known of each item, and those no longer in Stash
  const [info, setInfo] = useState<ReadonlyMap<string, ListItemInfo>>(new Map())
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set())
  const [loadError, setLoadError] = useState<string>()
  // Where the feed is in the list: it's previewed beside the editor
  const { shownChannelId } = useMediaItemFilters()
  const currentPosition = useCurrentFeedPosition()
  const playing = shownChannelId === channelId ? ids[currentPosition ?? -1] : undefined

  // Fetch what isn't known yet of what's listed
  const entityType = list?.entityType
  const unknown = ids.filter(id => !info.has(id) && !missing.has(id))
  const unknownKey = unknown.join(",")
  useEffect(() => {
    if (!entityType || unknown.length === 0) return
    let cancelled = false
    fetchListItems(client, entityType, unknown)
      .then(({ found, missing: notFound }) => {
        if (cancelled) return
        setInfo(known => new Map([...known, ...found]))
        if (notFound.size) setMissing(known => new Set([...known, ...notFound]))
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error))
      })
    return () => { cancelled = true }
  }, [entityType, unknownKey])

  if (!list) return null
  const names = typeNames[list.entityType]

  const remove = (id: string) => setIds(current => current.filter(other => other !== id))
  // The feed's showing the list, so its items are where they are in it
  const show = (id: string) => {
    const index = ids.indexOf(id)
    if (index >= 0 && shownChannelId === channelId) jumpToPosition(index)
  }
  const itemProps = (id: string) => ({
    id,
    info: info.get(id),
    missing: missing.has(id),
    playing: id === playing,
    names,
    onShow: () => show(id),
    onRemove: () => remove(id),
  })

  return (
    <div className="ItemListEditorBody" ref={ref}>
      <p className="list-count text-muted">
        {ids.length === 1 ? `1 ${names.one}` : `${ids.length} ${names.many}`}
      </p>
      {loadError && <Form.Text className="text-danger">Couldn't load the list: {loadError}</Form.Text>}
      {ids.length === 0 && (
        <p className="text-muted empty-list">No {names.many} in this list yet. Find some below to add them.</p>
      )}
      {ids.length > 0 && view === "list" && (
        <ConfigList<string>
          className="item-list-rows"
          items={ids}
          onItemsOrderChange={setIds}
          getItemKey={id => id}
          renderItem={({ item: id, items, getDragHandleProps }) => (
            <ItemRow
              {...itemProps(id)}
              dragHandleProps={items.length > 1 ? getDragHandleProps({ className: "drag-handle" }) : undefined}
            />
          )}
        />
      )}
      {ids.length > 0 && view === "grid" && (
        <ItemGrid ids={ids} setIds={setIds} itemProps={itemProps} />
      )}
      <AddItems entityType={list.entityType} ids={ids} onAdd={(item) => {
        setInfo(known => new Map(known).set(item.id, item))
        setIds(current => addIds(current, [item.id]))
      }} />
    </div>
  )
}

type ItemProps = {
  id: string
  info?: ListItemInfo
  missing: boolean
  playing: boolean
  names: typeof typeNames[ChannelSourceEntityType]
  onShow: () => void
  onRemove: () => void
}

/** What an item's called: its title, or that it's gone or still loading */
function itemTitle({ id, info, missing, names }: Pick<ItemProps, "id" | "info" | "missing" | "names">) {
  if (info) return info.title
  return missing ? `Missing ${names.one} (${id}): no longer in Stash` : "Loading…"
}

function Thumbnail({ info, children }: { info?: ListItemInfo, children?: React.ReactNode }) {
  return <div className="item-thumbnail">
    {info?.thumbnail && <img src={info.thumbnail} alt="" loading="lazy" draggable={false} />}
    {children}
  </div>
}

function RemoveButton({ title, onRemove }: { title: string, onRemove: () => void }) {
  return <Button variant="link" className="remove-item muted" data-no-drag aria-label={`Remove ${title}`} title="Remove from the list" onClick={onRemove}>
    <XLg className="bold-icon" />
  </Button>
}

/** An item as a row of the list: dragged by its handle, shown in the feed by clicking it */
function ItemRow({ dragHandleProps, ...props }: ItemProps & { dragHandleProps?: object }) {
  const { info, missing, playing, onShow, onRemove } = props
  const title = itemTitle(props)
  return <ConfigListItem
    className={cx("list-item", { missing, playing })}
    data-item-id={props.id}
    dragHandleProps={dragHandleProps}
    aria-current={playing ? "true" : undefined}
    title={
      <Button variant="link" className="show-item" onClick={onShow}>
        <Thumbnail info={info} />
        <span className="item-text">
          <span className="item-title">{title}</span>
          {info?.details && <span className="item-details text-muted">{info.details}</span>}
        </span>
        {info?.time !== undefined && <span className="item-time text-muted">{TextUtils.secondsToTimestamp(info.time)}</span>}
      </Button>
    }
    controls={<RemoveButton title={title} onRemove={onRemove} />}
  />
}

/** The list as a grid of numbered thumbnails, any of them dragged to a new place */
function ItemGrid({ ids, setIds, itemProps }: {
  ids: string[]
  setIds: (ids: string[]) => void
  itemProps: (id: string) => ItemProps
}) {
  return (
    <DraggableGrid<string>
      className="item-grid"
      items={ids}
      getItemKey={id => id}
      onItemsOrderChange={setIds}
      disabled={ids.length < 2}
      getItemProps={id => {
        const { missing, playing } = itemProps(id)
        return {
          className: cx({ missing, playing }),
          "data-item-id": id,
          "aria-current": playing ? "true" : undefined,
        }
      }}
      renderItem={(id, { index }) => {
        const props = itemProps(id)
        const title = itemTitle(props)
        return <>
          <Button variant="link" className="show-item" onClick={props.onShow} title={title}>
            <Thumbnail info={props.info}>
              <span className="item-number">{index + 1}</span>
            </Thumbnail>
            <span className="item-title">{title}</span>
          </Button>
          <RemoveButton title={title} onRemove={props.onRemove} />
        </>
      }}
    />
  )
}

/** How tall the grid would be in one of the drawer's columns, from how it's laid out in `columns` of them */
function gridHeightInOneColumn(grid: HTMLElement, columns: number) {
  const items = [...grid.querySelectorAll<HTMLElement>(":scope > .grid-item")]
  const first = items[0]
  if (!first) return grid.offsetHeight
  const style = getComputedStyle(grid)
  const columnGap = parseFloat(style.columnGap) || 0
  const rowGap = parseFloat(style.rowGap) || 0
  const minWidth = parseFloat(style.getPropertyValue("--grid-item-min-width")) || first.offsetWidth
  const width = grid.clientWidth - (columns - 1) * DRAWER_COLUMN_WIDTH
  const perRow = Math.max(1, Math.floor((width + columnGap) / (minWidth + columnGap)))
  const rows = Math.ceil(items.length / perRow)
  return rows * (first.offsetHeight + rowGap) - rowGap
}

/** How long typing has to stop for before what's typed is looked for */
const SEARCH_DELAY = 300

/** A box finding scenes or markers to add, each found added to the end of the list with its + */
function AddItems({ entityType, ids, onAdd }: {
  entityType: ChannelSourceEntityType
  ids: string[]
  onAdd: (item: ListItemInfo) => void
}) {
  const client = useApolloClient()
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<ListItemInfo[]>()
  const names = typeNames[entityType]

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setFound(undefined)
      return
    }
    let cancelled = false
    const timeout = setTimeout(() => {
      searchListItems(client, entityType, trimmed)
        .then(items => { if (!cancelled) setFound(items) })
        .catch((error: unknown) => {
          if (cancelled) return
          useFeedback.getState().setFeedback(
            `Couldn't find ${names.many}: ${error instanceof Error ? error.message : String(error)}`,
            { displayDuration: 5000 },
          )
        })
    }, SEARCH_DELAY)
    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [query, entityType])

  return (
    <div className="add-items">
      <h6 className="add-items-heading">Add {names.many}</h6>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={`Find ${names.many} to add`}
        aria-label={`Find ${names.many} to add`}
      />
      {found && found.length === 0 && <p className="text-muted no-matches">No {names.many} match</p>}
      {found && found.length > 0 && (
        <ul className="found-items" aria-label={`${names.title}s found`}>
          {found.map(item => {
            const added = ids.includes(item.id)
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
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** For a temporary channel, saving it, as its + in the channel list does; a saved one's changes are saved as they're made */
export function ItemListEditorFooter({ channelId }: { channelId: string }) {
  const { channel, temporary } = useItemList(channelId)
  const { saveTemporaryChannel } = useChannelFilterSaving()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  if (!channel) return null
  if (!temporary) {
    return <div className="ItemListEditorFooter">
      <span className="text-muted saved-note">Changes are saved as they're made</span>
    </div>
  }
  return (
    <div className="ItemListEditorFooter">
      {error && <Form.Text className="text-danger save-error">Couldn't save: {error}</Form.Text>}
      <span className="text-muted saved-note">A temporary channel: gone once Stash TV is closed, unless it's saved</span>
      <Button
        variant="primary"
        className="save-button"
        disabled={saving}
        onClick={async () => {
          setSaving(true)
          setError(undefined)
          try {
            await saveTemporaryChannel(channel)
            closeEditor()
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught))
          } finally {
            setSaving(false)
          }
        }}
      >
        Save channel
      </Button>
    </div>
  )
}
