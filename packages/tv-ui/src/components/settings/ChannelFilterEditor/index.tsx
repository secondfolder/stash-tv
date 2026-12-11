import React, { useEffect, useId, useRef, useState } from "react";
import { Button, Form, Modal } from "react-bootstrap";
import { ChevronLeft } from "react-bootstrap-icons";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useFindSavedFilters } from "stash-ui/dist/src/core/StashService";
import { useGlobalState } from "../../../store/globalState";
import { useTvConfig } from "../../../store/tvConfig";
import { useResizeObserver } from "../../../hooks/useResizeObserver";
import { SaveAsNewOutcome, useChannelFilterSaving } from "../../../hooks/useChannelFilterSaving";
import { showTemporaryFilter } from "../../../hooks/useMediaItemFilters";
import { makeEmptySavedFilter, TemporaryFilter } from "../../channels/channel-config";
import { discardChannelDraft } from "../../channels/channel-drafts";
import { FilterEditor, passOnWaitingChanges } from "../../FilterEditor";
import { FLOW_ROWS } from "../../FilterEditor/useFlowColumns";
import { ChoiceButtons } from "../ChoiceButtons";
import { PopoverPanel } from "../../PopoverPanel";
import { SearchInput } from "../../SearchInput";
import { useEditedChannelFilter } from "./useEditedChannelFilter";
import { columnCount, Widened } from "./column-count";
import "./ChannelFilterEditor.scss";

/**
 * Editing a channel's filter, in the settings panel in place of its sections: a header with the way back to the
 * channels, the filter's name and whether it's saved; the filter's fields; and a footer to save or discard the changes.
 * The three are separate components, as the panel puts them in its header, body and footer, sharing their state through
 * the stores (see `useEditedChannelFilter`).
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */

/** The width of one of the editor's columns: the drawer widens by this for each more it has room for */
export const FILTER_EDITOR_COLUMN_WIDTH = 400

const NEW_FILTER_NAME = "New filter"

const filterModeLabels = { [GQL.FilterMode.Scenes]: "Scene Filter", [GQL.FilterMode.SceneMarkers]: "Marker Filter" } as const
type NewChannelMode = keyof typeof filterModeLabels

/** A new filter of the mode, showing everything, to start a new channel from */
export function makeNewFilter(mode: GQL.FilterMode): TemporaryFilter {
  const { mode: _mode, name: _name, find_filter, object_filter } = makeEmptySavedFilter(mode)
  return { mode, name: NEW_FILTER_NAME, find_filter, object_filter }
}

/** Start a new channel: a new filter of the mode in the temporary channel, open in the editor */
export function startNewChannel(mode: NewChannelMode) {
  showTemporaryFilter(makeNewFilter(mode))
  const { set: setGlobalState } = useGlobalState.getState()
  setGlobalState("channelFilterEditor", { channelId: "temporary", isNew: true })
}

function closeEditor() {
  useGlobalState.getState().set("channelFilterEditor", null)
}

const namePrefixes: Partial<Record<GQL.FilterMode, string>> = {
  [GQL.FilterMode.Scenes]: "Scene filter name:",
  [GQL.FilterMode.SceneMarkers]: "Marker filter name:",
}

type HeaderProps = {
  channelId: string
  /** A channel just made with "New scene filter" or "New marker filter" (see `startNewChannel()`), which can still change what it shows */
  isNew?: boolean
  /** Given the element the body's editor puts its box finding a field in, so it stays put as the fields scroll */
  findBarRef?: (element: HTMLDivElement | null) => void
}

export function ChannelFilterEditorHeader({ channelId, isNew, findBarRef }: HeaderProps) {
  const { filter, setFilter, missing, source, temporary } = useEditedChannelFilter(channelId)
  const nameId = useId()
  // An "all" channel's only its order to change: no name, nor fields to find
  const orderOnly = source?.type === "all"
  return (
    <div className="ChannelFilterEditorHeader">
      <Button variant="link" className="back-to-channels" onClick={closeEditor}>
        <ChevronLeft aria-hidden /> Channels
      </Button>
      {isNew && temporary && filter && <NewChannelOptions filter={filter} />}
      {/* On one line if there's room, the space between them growing once they're as wide as they go */}
      {!orderOnly && (
        <div className="filter-name-and-find">
          {filter && (
            <div className="filter-name">
              <label htmlFor={nameId} className="filter-name-prefix">{namePrefixes[filter.mode]}</label>
              <Form.Control
                id={nameId}
                className="btn-secondary"
                value={filter.name}
                onChange={event => setFilter({ ...filter, name: event.target.value })}
              />
            </div>
          )}
          <div className="filter-editor-find-bar" ref={findBarRef} />
        </div>
      )}
      {missing && <div className="filter-status missing">This channel's filter is no longer in Stash.</div>}
    </div>
  )
}

type BodyProps = {
  channelId: string
  /** How many columns the fields are in */
  columns: number
  /**
   * Called with how many columns the fields need to be seen without scrolling (up to as many as there's room for), and
   * the width of the body's scroll bar, which the drawer needs room for as well as the columns
   */
  onLayoutChange: (layout: { columns: number, scrollBarWidth: number }) => void
  /** Where the editor puts its box finding a field (see `ChannelFilterEditorHeader`'s `findBarRef`) */
  findBarContainer?: HTMLElement | null
}

export function ChannelFilterEditorBody({ channelId, columns, onLayoutChange, findBarContainer }: BodyProps) {
  const { channel, filter, baseline, setFilter, loading, temporary } = useEditedChannelFilter(channelId)
  const ref = useRef<HTMLDivElement>(null)
  const { leftHandedUi } = useTvConfig()

  // What it last widened to, so it doesn't narrow again until the fields are shorter (see columnCount())
  const widened = useRef<Widened>()

  // As many columns as it takes to see every field without scrolling, but no wider than two thirds of the screen
  function measure() {
    const editor = ref.current
    const scroller = editor?.closest<HTMLElement>(".body")
    // Not while some fields are hidden (found by name, or "Set only"): the drawer would narrow as a name's typed
    if (!editor || !scroller || editor.querySelector(".FilterEditor.narrowed")) return
    const rows = [...editor.querySelectorAll<HTMLElement>(FLOW_ROWS)]
    const contentHeight = rows.reduce((total, row) => total + row.offsetHeight, 0)
    const groups = editor.querySelector<HTMLElement>(".filter-editor-groups")
    const available = scroller.clientHeight - (groups ? groups.offsetTop - scroller.offsetTop : 0)
    const maxColumns = Math.max(1, Math.floor(window.innerWidth * 2 / 3 / FILTER_EDITOR_COLUMN_WIDTH))
    const nextColumns = columnCount({ columns, contentHeight, available, maxColumns, widened: widened.current })
    if (nextColumns > columns) widened.current = { columns: nextColumns, contentHeight }
    onLayoutChange({ columns: nextColumns, scrollBarWidth: scroller.offsetWidth - scroller.clientWidth })
  }
  // As the fields change size (e.g. one's opened), as the room they have does (e.g. the footer's buttons wrap), and as
  // the window does: widened, the drawer and the editor stay the width they are, but there may be room for more columns
  useResizeObserver(() => [ref.current, ref.current?.closest(".body")], measure, { deps: [!!filter] })
  const measureRef = useRef(measure)
  measureRef.current = measure
  useEffect(() => {
    const onResize = () => {
      // The room there is has changed, so as many as it needs now, whatever it widened to before
      widened.current = undefined
      measureRef.current()
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  if (!channel) return <p className="text-muted">This channel no longer exists.</p>
  if (!filter) return <p className="text-muted">{loading ? "Loading…" : "This channel's filter couldn't be loaded."}</p>

  return (
    <div
      className="ChannelFilterEditorBody"
      ref={ref}
      style={{
        // The columns' final width, whatever the drawer's while it changes, so the fields don't rewrap on the way: they
        // flow from column to column as it widens or narrows (see useFlowColumns()). One column fits a phone's narrower
        // drawer
        "--filter-editor-groups-width": columns > 1 ? `${columns * FILTER_EDITOR_COLUMN_WIDTH}px` : `min(100%, ${FILTER_EDITOR_COLUMN_WIDTH}px)`,
      } as React.CSSProperties}
    >
      <FilterEditor
        key={channelId}
        filter={filter}
        baseline={baseline}
        onChange={setFilter}
        columns={columns}
        // Against the drawer's outer edge, so the columns already there stay put as it widens or narrows
        columnsAnchor={leftHandedUi ? "start" : "end"}
        getColumnsWidthSource={() => ref.current?.closest<HTMLElement>(".body")}
        findBarContainer={findBarContainer}
        // An "all" channel keeps its order itself, and only that (see `filterOverride`)
        orderOnly={channel.sources[0]?.type === "all"}
      />
    </div>
  )
}

/**
 * What a new channel shows: a scene or marker filter, and a button copying a filter saved in Stash into it. Side by side if they
 * fit, at either end, in the header above the filter's name, set apart from it.
 */
function NewChannelOptions({ filter }: { filter: TemporaryFilter }) {
  const modeLabelId = useId()
  const { data } = useFindSavedFilters(filter.mode)
  const savedFilters = data?.findSavedFilters ?? []
  return (
    <div className="new-channel-options">
      <div className="new-channel-option">
        {/* The buttons say what they choose: named for screen readers only */}
        <span id={modeLabelId} className="sr-only">Filter type</span>
        <ChoiceButtons<NewChannelMode>
          choices={filterModeLabels}
          value={filter.mode as NewChannelMode}
          onChange={mode => showTemporaryFilter(makeNewFilter(mode))}
          labelledBy={modeLabelId}
        />
      </div>
      {savedFilters.length > 0 && (
        <PopoverPanel
          className="CopyFilterPopover outlined"
          placement="bottom"
          content={({ close }) => (
            <SavedFilterPicker
              savedFilters={savedFilters}
              pick={({ mode, find_filter, object_filter }) => {
                // Keeping the new channel's name
                showTemporaryFilter({ mode, name: filter.name, find_filter, object_filter })
                close()
              }}
            />
          )}
        >
          {({ onClick, ref }) => (
            // A warning once fields are set, as copying a filter replaces them
            <Button
              ref={ref}
              variant={hasFieldsSet(filter) ? "warning" : "primary"}
              className="copy-filter"
              title={hasFieldsSet(filter) ? "Replaces the fields set with the filter copied" : undefined}
              onClick={onClick}
            >
              Copy existing filter
            </Button>
          )}
        </PopoverPanel>
      )}
    </div>
  )
}

/** Whether any of a filter's fields are set, as the editor marks them: a search term or a criterion (not its order) */
function hasFieldsSet(filter: TemporaryFilter) {
  return !!filter.find_filter?.q || Object.keys(filter.object_filter ?? {}).length > 0
}

/** More than this many saved filters and the list of them to copy has a box finding one */
const FIND_SAVED_FILTER_FROM = 8

/** The filters saved in Stash, by name, to pick one to copy (finding it by name if there are many) */
function SavedFilterPicker({ savedFilters, pick }: {
  savedFilters: GQL.SavedFilterDataFragment[]
  pick: (savedFilter: GQL.SavedFilterDataFragment) => void
}) {
  const [find, setFind] = useState("")
  const listed = savedFilters
    .filter(f => f.name.toLowerCase().includes(find.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="SavedFilterPicker">
      {savedFilters.length > FIND_SAVED_FILTER_FROM && (
        <SearchInput value={find} onChange={setFind} placeholder="Find a filter" aria-label="Find a filter" autoFocus />
      )}
      <ul className="saved-filters" aria-label="Filters to copy">
        {listed.map(f => (
          <li key={f.id}>
            <Button variant="link" onClick={() => pick(f)}>{f.name}</Button>
          </li>
        ))}
      </ul>
      {listed.length === 0 && <p className="no-matches">No filters match</p>}
    </div>
  )
}

export function ChannelFilterEditorFooter({ channelId }: { channelId: string }) {
  const { channel, filter, savedFilter, source, unsaved, temporary } = useEditedChannelFilter(channelId)
  const { saveToChannelFilter, saveOrderToChannel, saveAsNewFilter } = useChannelFilterSaving()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const [savingAsNew, setSavingAsNew] = useState(false)
  const { data: savedFiltersOfMode } = useFindSavedFilters(filter?.mode ?? GQL.FilterMode.Scenes)

  if (!channel || !filter) return null
  const canSaveOver = source?.type === "stash-saved-filter" && !!savedFilter
  // An "all" channel keeps its order (and only that: it's all that can be edited) itself
  const allMedia = source?.type === "all"

  /**
   * Save as a new filter straight away if its name will do, else ask for one: not given (blank, or still a new
   * channel's "New filter"), or the name of a filter saved in Stash already (its own, say, unrenamed)
   */
  function startSavingAsNew() {
    passOnWaitingChanges()
    const name = filter!.name.trim()
    const taken = (savedFiltersOfMode?.findSavedFilters ?? []).some(other => other.name.trim() === name)
    if (!name || name === NEW_FILTER_NAME || taken) {
      setSavingAsNew(true)
      return
    }
    void run(() => saveAsNewFilter(channel!, name, "switch")).then(saved => {
      if (saved && temporary) closeEditor()
    })
  }

  async function run(save: () => Promise<unknown>) {
    // What's being edited, all of it
    passOnWaitingChanges()
    setSaving(true)
    setError(undefined)
    try {
      await save()
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
      return false
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ChannelFilterEditorFooter">
      {error && <Form.Text className="text-danger save-error">Couldn't save: {error}</Form.Text>}
      <div className="footer-buttons">
        {temporary ? (
          <span className="filter-status-note">Unsaved changes</span>
        ) : (
          // Against the left, away from the buttons saving it; only usable with something to revert
          <Button
            variant="warning"
            className="revert"
            disabled={!unsaved || saving}
            onClick={() => discardChannelDraft(channelId)}
          >
            Revert
          </Button>
        )}
        {/* Wrapping among themselves, Revert staying level with the bottom line */}
        <div className="save-buttons">
          {allMedia && (
            <Button
              variant="primary"
              className="update-button"
              disabled={!unsaved || saving}
              onClick={() => run(async () => saveOrderToChannel(channel))}
            >
              Update
            </Button>
          )}
          {canSaveOver && (
            <Button
              variant="primary"
              className="update-button"
              disabled={!unsaved || saving}
              title="Updates it in Stash, so Stash's lists change too"
              onClick={() => run(() => saveToChannelFilter(channel))}
            >
              {saving ? "Saving…" : `Update “${savedFilter.name}” filter`}
            </Button>
          )}
          {!allMedia && (
            <Button
              // The main way to save, unless it can be saved over the channel's filter
              variant={canSaveOver ? "secondary" : "primary"}
              className="save-button"
              disabled={(!unsaved && !temporary) || saving}
              onClick={startSavingAsNew}
            >
              Save as new filter
            </Button>
          )}
        </div>
      </div>
      {savingAsNew && (
        <SaveAsNewDialog
          initialName={filter.name}
          savedFilterName={temporary ? undefined : savedFilter?.name}
          saving={saving}
          error={error}
          onClose={() => setSavingAsNew(false)}
          onSave={async (name, outcome) => {
            if (await run(() => saveAsNewFilter(channel, name, outcome))) {
              setSavingAsNew(false)
              if (temporary) closeEditor()
            }
          }}
        />
      )}
    </div>
  )
}

type SaveAsNewDialogProps = {
  initialName: string
  /** The name of the Stash filter the channel shows, if it shows one, which it can keep showing */
  savedFilterName?: string
  saving: boolean
  error?: string
  onClose: () => void
  onSave: (name: string, outcome: SaveAsNewOutcome) => void
}

/** Naming a filter saved as a new one in Stash, and whether the channel then shows it or keeps showing its own */
function SaveAsNewDialog({ initialName, savedFilterName, saving, error, onClose, onSave }: SaveAsNewDialogProps) {
  const [name, setName] = useState(initialName === savedFilterName ? `${initialName} (copy)` : initialName)
  const [outcome, setOutcome] = useState<SaveAsNewOutcome>("switch")
  const nameId = useId()
  return (
    <Modal show onHide={onClose} className="SaveAsNewDialog" centered>
      <Form onSubmit={event => {
        event.preventDefault()
        if (name.trim()) onSave(name.trim(), outcome)
      }}>
        <Modal.Header closeButton>
          <Modal.Title>Save as a new filter</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Group>
            <Form.Label htmlFor={nameId}>Name</Form.Label>
            <Form.Control id={nameId} className="btn-secondary" value={name} autoFocus onChange={e => setName(e.target.value)} />
          </Form.Group>
          {savedFilterName !== undefined && (
            <Form.Group>
              <Form.Check
                type="radio"
                id={`${nameId}-switch`}
                checked={outcome === "switch"}
                onChange={() => setOutcome("switch")}
                label="Show the new filter in this channel"
              />
              <Form.Check
                type="radio"
                id={`${nameId}-add`}
                checked={outcome === "add"}
                onChange={() => setOutcome("add")}
                label={`Keep showing “${savedFilterName}”, and add the new filter as a channel`}
              />
            </Form.Group>
          )}
          {error && <Form.Text className="text-danger">Couldn't save: {error}</Form.Text>}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!name.trim() || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  )
}

