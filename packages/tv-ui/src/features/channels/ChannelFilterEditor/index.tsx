import React, { useId, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { ChevronLeft } from "react-bootstrap-icons";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useFindSavedFilters } from "stash-ui/dist/src/core/StashService";
import { useGlobalState } from "../../../base/globalState";
import { useTvConfig } from "../../../config/tvConfig";
import { needsNameToSave, useChannelFilterSaving } from "../useChannelFilterSaving";
import { showTemporaryFilter } from "../useMediaItemFilters";
import type { ChannelFilterPart, TemporaryFilter } from "../channel-config";
import { discardChannelDraft, draftKey } from "../channel-drafts";
import { FilterEditor, passOnWaitingChanges } from "../FilterEditor";
import { FLOW_ROWS } from "../FilterEditor/useFlowColumns";
import { PopoverPanel } from "../../../components/PopoverPanel";
import { SearchInput } from "../../../components/SearchInput";
import { SaveAsNewDialog } from "../SaveAsNewDialog";
import { useEditedChannelFilter } from "./useEditedChannelFilter";
import { useSceneFilterField } from "./SceneFilterField";
import { FIND_SAVED_FILTER_FROM, makeNewFilter, openChannelFilterPart } from "./channel-filter-editing";

export { FIND_SAVED_FILTER_FROM, makeNewFilter, openChannelFilterPart };
import {
  DRAWER_COLUMN_WIDTH,
  type DrawerLayout,
  useDrawerColumns,
} from "../../../components/settings/SideDrawer/drawer-columns";
import "./ChannelFilterEditor.scss";

/**
 * Editing a channel's filter, in the settings panel in place of its sections: a header with the way back to the
 * channels, the filter's name and whether it's saved; the filter's fields; and a footer to save or discard the changes.
 * The three are separate components, as the panel puts them in its header, body and footer, sharing their state through
 * the stores (see `useEditedChannelFilter`). Each edits a `part` of the channel's filter: the filter, or the scene filter
 * for a marker channel's scenes, opened from its "Scene filter" field.
 *
 * @see docs/channels.md § "Editing a channel's filter" and § "Scene filters for markers"
 */

type NewChannelMode = GQL.FilterMode.Scenes | GQL.FilterMode.SceneMarkers;

/** Start a new channel: a new filter of the mode in a temporary channel, open in the editor */
export function startNewChannel(mode: NewChannelMode) {
  const channelId = showTemporaryFilter(makeNewFilter(mode));
  const { set: setGlobalState } = useGlobalState.getState();
  setGlobalState("channelFilterEditor", { channelId, isNew: true });
}

function closeEditor() {
  useGlobalState.getState().set("channelFilterEditor", null);
}

/**
 * What a scene filter for a marker channel's scenes doesn't show: its search term and order, which a scene filter within
 * a marker filter doesn't have, and "Has markers", which it always is (see `getSceneMarkersSceneFilter()`)
 */
const SCENE_FILTER_HIDDEN_FIELDS = ["search", "sort", "has_markers"] as const;

const namePrefixes: Partial<Record<GQL.FilterMode, string>> = {
  [GQL.FilterMode.Scenes]: "Scene filter name:",
  [GQL.FilterMode.SceneMarkers]: "Marker filter name:",
};

type HeaderProps = {
  channelId: string;
  /** The part of its filter edited (see `ChannelFilterPart`) */
  part?: ChannelFilterPart;
  /** A channel just made with the "Add channel" dialog's "New filter" (see `startNewChannel()`), which can still change what it shows */
  isNew?: boolean;
  /** Given the element the body's editor puts its box finding a field in, so it stays put as the fields scroll */
  findBarRef?: (element: HTMLDivElement | null) => void;
};

export function ChannelFilterEditorHeader({ channelId, part = "filter", isNew, findBarRef }: HeaderProps) {
  const { filter, setFilter, missing, source, temporary } = useEditedChannelFilter(channelId, part);
  const scenes = part === "scenes";
  const nameId = useId();
  // An "all" channel's only its order to change: no name, nor fields to find
  const orderOnly = source?.type === "all";
  return (
    <div className="ChannelFilterEditorHeader">
      {/* The way back on the left, and for a new channel, the button copying a filter into it on the right */}
      <div className="header-top">
        {/* A scene filter goes back to the marker filter it's for */}
        {scenes ? (
          <Button
            variant="link"
            className="back-to-channels"
            onClick={() => openChannelFilterPart(channelId, "filter")}
          >
            <ChevronLeft aria-hidden /> Marker filter
          </Button>
        ) : (
          <Button variant="link" className="back-to-channels" onClick={closeEditor}>
            <ChevronLeft aria-hidden /> Channels
          </Button>
        )}
        {isNew && temporary && filter && !scenes && <CopyFilterButton filter={filter} />}
      </div>
      {/* On one line if there's room, the space between them growing once they're as wide as they go */}
      {!orderOnly && (
        <div className="filter-name-and-find">
          {filter && (
            <div className="filter-name">
              <label htmlFor={nameId} className="filter-name-prefix">
                {namePrefixes[filter.mode]}
              </label>
              <Form.Control
                id={nameId}
                className="btn-secondary"
                value={filter.name}
                onChange={(event) => setFilter({ ...filter, name: event.target.value })}
              />
            </div>
          )}
          <div className="filter-editor-find-bar" ref={findBarRef} />
        </div>
      )}
      {scenes && (
        <div className="scene-filter-note text-muted">
          The channel only shows markers in the scenes this finds
          {source?.type === "temporary-filter" && ". It's kept with the channel"}
        </div>
      )}
      {missing && (
        <div className="filter-status missing">
          {scenes ? "This scene filter is no longer in Stash." : "This channel's filter is no longer in Stash."}
        </div>
      )}
    </div>
  );
}

type BodyProps = {
  channelId: string;
  /** The part of its filter edited (see `ChannelFilterPart`) */
  part?: ChannelFilterPart;
  /** How many columns the fields are in */
  columns: number;
  /**
   * Called with how many columns the fields need to be seen without scrolling (up to as many as there's room for), and
   * the width of the body's scroll bar, which the drawer needs room for as well as the columns
   */
  onLayoutChange: (layout: DrawerLayout) => void;
  /** Where the editor puts its box finding a field (see `ChannelFilterEditorHeader`'s `findBarRef`) */
  findBarContainer?: HTMLElement | null;
};

export function ChannelFilterEditorBody({
  channelId,
  part = "filter",
  columns,
  onLayoutChange,
  findBarContainer,
}: BodyProps) {
  const { channel, filter, baseline, setFilter, loading, source } = useEditedChannelFilter(channelId, part);
  // A marker filter's "Scene filter" field: the channel's, not the filter's. Not an "All markers" channel's, which only
  // has its order
  const sceneFilterField = useSceneFilterField(
    channelId,
    part === "filter" && filter?.mode === GQL.FilterMode.SceneMarkers && source?.type !== "all",
  );
  const ref = useRef<HTMLDivElement>(null);
  const leftHandedUi = useTvConfig((state) => state.leftHandedUi);

  // As many columns as it takes to see every field without scrolling
  useDrawerColumns({
    ref,
    columns,
    onLayoutChange,
    measure: (editor, scroller) => {
      // Not while some fields are hidden (found by name, or "Set only"): the drawer would narrow as a name's typed
      if (editor.querySelector(".FilterEditor.narrowed")) return;
      const rows = [...editor.querySelectorAll<HTMLElement>(FLOW_ROWS)];
      const contentHeight = rows.reduce((total, row) => total + row.offsetHeight, 0);
      const groups = editor.querySelector<HTMLElement>(".filter-editor-groups");
      const available = scroller.clientHeight - (groups ? groups.offsetTop - scroller.offsetTop : 0);
      return { contentHeight, available };
    },
    deps: [!!filter],
  });

  if (!channel) return <p className="text-muted">This channel no longer exists.</p>;
  if (!filter)
    return <p className="text-muted">{loading ? "Loading…" : "This channel's filter couldn't be loaded."}</p>;

  return (
    <div
      className="ChannelFilterEditorBody"
      ref={ref}
      style={
        {
          // The columns' final width, whatever the drawer's while it changes, so the fields don't rewrap on the way: they
          // flow from column to column as it widens or narrows (see useFlowColumns()). One column fits a phone's narrower
          // drawer
          "--filter-editor-groups-width":
            columns > 1 ? `${columns * DRAWER_COLUMN_WIDTH}px` : `min(100%, ${DRAWER_COLUMN_WIDTH}px)`,
        } as React.CSSProperties
      }
    >
      <FilterEditor
        key={`${channelId}:${part}`}
        filter={filter}
        baseline={baseline}
        onChange={setFilter}
        columns={columns}
        // Against the drawer's outer edge, so the columns already there stay put as it widens or narrows
        columnsAnchor={leftHandedUi ? "start" : "end"}
        getColumnsWidthSource={() => ref.current?.closest<HTMLElement>(".body")}
        findBarContainer={findBarContainer}
        // An "all" channel keeps its order itself, and only that (see `filterOverride`)
        orderOnly={source?.type === "all"}
        hiddenFields={part === "scenes" ? SCENE_FILTER_HIDDEN_FIELDS : undefined}
        extraFields={sceneFilterField ? [sceneFilterField] : undefined}
      />
    </div>
  );
}

/**
 * A new channel's button copying a filter of its type saved in Stash into it, on the header's top line, opposite the way
 * back to the channels. Nothing while there are none to copy.
 */
function CopyFilterButton({ filter }: { filter: TemporaryFilter }) {
  const { data } = useFindSavedFilters(filter.mode);
  const savedFilters = data?.findSavedFilters ?? [];
  if (savedFilters.length === 0) return null;
  return (
    <PopoverPanel
      className="CopyFilterPopover outlined"
      placement="bottom"
      content={({ close }) => (
        <SavedFilterPicker
          savedFilters={savedFilters}
          pick={({ mode, find_filter, object_filter }) => {
            // Keeping the new channel's name
            showTemporaryFilter({ mode, name: filter.name, find_filter, object_filter });
            close();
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
  );
}

/** Whether any of a filter's fields are set, as the editor marks them: a search term or a criterion (not its order) */
function hasFieldsSet(filter: TemporaryFilter) {
  return !!filter.find_filter?.q || Object.keys(filter.object_filter ?? {}).length > 0;
}

/** The filters saved in Stash, by name, to pick one to copy (finding it by name if there are many) */
function SavedFilterPicker({
  savedFilters,
  pick,
}: {
  savedFilters: GQL.SavedFilterDataFragment[];
  pick: (savedFilter: GQL.SavedFilterDataFragment) => void;
}) {
  const [find, setFind] = useState("");
  const listed = savedFilters
    .filter((f) => f.name.toLowerCase().includes(find.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="SavedFilterPicker">
      {savedFilters.length > FIND_SAVED_FILTER_FROM && (
        <SearchInput value={find} onChange={setFind} placeholder="Find a filter" aria-label="Find a filter" autoFocus />
      )}
      <ul className="saved-filters" aria-label="Filters to copy">
        {listed.map((f) => (
          <li key={f.id}>
            <Button variant="link" onClick={() => pick(f)}>
              {f.name}
            </Button>
          </li>
        ))}
      </ul>
      {listed.length === 0 && <p className="no-matches">No filters match</p>}
    </div>
  );
}

export function ChannelFilterEditorFooter({
  channelId,
  part = "filter",
}: {
  channelId: string;
  part?: ChannelFilterPart;
}) {
  const { channel, filter, savedFilter, source, unsaved, temporary, ownFilter } = useEditedChannelFilter(
    channelId,
    part,
  );
  const { saveToChannelFilter, saveOrderToChannel, saveAsNewFilter, keepSceneFilterInChannel } =
    useChannelFilterSaving();
  const scenes = part === "scenes";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [savingAsNew, setSavingAsNew] = useState(false);
  const { data: savedFiltersOfMode } = useFindSavedFilters(filter?.mode ?? GQL.FilterMode.Scenes);

  if (!channel || !filter) return null;
  const canSaveOver = source?.type === "stash-saved-filter" && !!savedFilter;
  // An "all" channel keeps its order (and only that: it's all that can be edited) itself
  const allMedia = source?.type === "all";

  /** Save as a new filter straight away if its name will do (see `needsNameToSave()`), else ask for one */
  function startSavingAsNew() {
    passOnWaitingChanges();
    const name = filter!.name.trim();
    if (needsNameToSave(name, savedFiltersOfMode?.findSavedFilters ?? [])) {
      setSavingAsNew(true);
      return;
    }
    void run(() => saveAsNewFilter(channel!, name, "switch", part)).then((saved) => {
      if (saved) afterSavingAsNew();
    });
  }

  /** Once it's saved as a new filter: a scene filter goes back to its marker filter, and a temporary channel's saved */
  function afterSavingAsNew() {
    if (scenes) openChannelFilterPart(channelId, "filter");
    else if (temporary) closeEditor();
  }

  async function run(save: () => Promise<unknown>) {
    // What's being edited, all of it
    passOnWaitingChanges();
    setSaving(true);
    setError(undefined);
    try {
      await save();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ChannelFilterEditorFooter">
      {error && <Form.Text className="text-danger save-error">Couldn't save: {error}</Form.Text>}
      <div className="footer-buttons">
        {/* A filter of its own isn't saved anywhere, so there's nothing to revert to */}
        {ownFilter ? (
          <span className="filter-status-note">{scenes ? "Kept with the channel" : "Unsaved changes"}</span>
        ) : (
          // Against the left, away from the buttons saving it; only usable with something to revert
          <Button
            variant="warning"
            className="revert"
            disabled={!unsaved || saving}
            onClick={() => discardChannelDraft(draftKey(channelId, part))}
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
              onClick={() => run(() => saveToChannelFilter(channel, part))}
            >
              {saving ? "Saving…" : `Update “${savedFilter.name}” filter`}
            </Button>
          )}
          {!allMedia && (
            <Button
              // The main way to save, unless it can be saved over the channel's filter
              variant={canSaveOver ? "secondary" : "primary"}
              className="save-button"
              disabled={!unsaved || saving}
              onClick={startSavingAsNew}
            >
              {scenes ? "Save as new scene filter" : "Save as new filter"}
            </Button>
          )}
          {/* A Stash scene filter's changes can be kept with the channel instead, unlinking it */}
          {scenes && canSaveOver && (
            <Button
              variant="secondary"
              className="keep-in-channel-button"
              disabled={!unsaved || saving}
              title="Keeps the changed filter with this channel, leaving the filter in Stash as it is"
              onClick={() => {
                passOnWaitingChanges();
                keepSceneFilterInChannel(channel);
              }}
            >
              Keep in this channel only
            </Button>
          )}
        </div>
      </div>
      {savingAsNew && (
        <SaveAsNewDialog
          initialName={filter.name}
          // A scene filter's new filter is always linked in its place
          savedFilterName={temporary || scenes ? undefined : savedFilter?.name}
          saving={saving}
          error={error}
          onClose={() => setSavingAsNew(false)}
          onSave={async (name, outcome) => {
            if (await run(() => saveAsNewFilter(channel, name, outcome, part))) {
              setSavingAsNew(false);
              afterSavingAsNew();
            }
          }}
        />
      )}
    </div>
  );
}
