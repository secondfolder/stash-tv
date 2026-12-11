# Editable channel filters

**Date:** 2026-12-09
**Design:** the mockups on the "Stash TV — Editable channel filters" canvas (the version before the design review: compact rows, inline modifier dropdowns, widened drawer with columns). The review's second draft was rejected.

## Goal

- A channel showing a Stash saved filter can have its filter edited in Stash TV. Edits aren't persisted: they're lost when Stash TV closes, like the temporary channel. They can be saved back to the Stash filter, or saved as a new Stash filter.
- A new channel can be made from a custom filter. It's the temporary channel until it's saved as a new Stash filter, which also adds it as a channel.
- The filter editor reuses Stash's filter controls, but:
  - a field's modifier is a dropdown (Stash's own `ModifierSelect`), not the row of buttons (`.modifier-options`) Stash's dialog uses;
  - every field for the filter's mode is always listed, none in collapsed sections and none added one by one;
  - each field is a compact row: its name, the modifier dropdown inline, then its value (at least 140px, wrapping below rather than squashing). Nothing is truncated.
- Setting or changing a field doesn't shift the layout: set rows are tinted (no bold), a "changed since saved" dot sits in the row's margin, and every row keeps room for its clear button.
- On wider screens the drawer widens while editing, using as many ~400px columns as it takes to avoid scrolling, up to ⅔ of the screen.

## Decisions (from the user)

- **No stash-ui patch.** Stash's `CriterionEditor` hard-codes `ModifierSelectorButtons` and holds the type → value-editor mapping. Instead, tv-ui renders Stash's `ModifierSelect` itself and Stash's individual value editors (`NumberFilter`, `DateFilter`, `TagsFilter`, …) through new stash-ui wrappers, with the mapping from criterion type to editor written in tv-ui.
- **Entity fields (performers, tags, studios, groups, galleries) are compact, expanding on use.** The row shows the modifier and the chosen items as chips on one line; opening it shows Stash's full editor (search, include/exclude, depth) below the row.

## Model

- **Drafts aren't persisted.** A new non-persisted Zustand store (`useChannelDrafts`, `src/components/channels/channel-drafts.ts`) maps a channel id to its edited filter, in the `TemporaryFilter` shape (`mode`, `name`, `find_filter`, `object_filter`), plus the saved filter it was made from (for the "changed" dots and the rename). tvConfig's channel types don't change, so stored config is untouched.
- **The temporary channel needs no draft:** its `temporary-filter` source is already unsaved, so editing it changes that filter (as `changeTemporaryFilter()` does).
- **Loading:** `useMediaItemFilterLoading()` uses the active channel's draft when it has one. The key it reloads on (`getSourceTargetKey`) includes the draft, so editing reloads the feed.
- **Editing in the UI:** a `ListFilterModel` configured from the draft (or the saved filter), converted back to a draft on each change (`makeFindFilter()`, `makeSavedFilter()`). Changes reach the feed after a short debounce, so typing doesn't reload it on every key.
- **Saving** uses Stash's `useSaveFilter()` (`saveFilter(filter, name, id?)`), which evicts `FindSavedFilters`:
  - *Save* (to the channel's filter): with its id, then the draft is dropped.
  - *Save as new*: without an id; the dialog chooses whether this channel switches to the new filter or goes back to the original with the new one added as a channel.
  - *Temporary channel*: saved as new, then it becomes a persisted channel pointing at the new filter.
- **Discard** drops the draft (or, for the temporary channel, removes it).
- **Randomise** stays a channel source setting, edited in the editor next to sort.
- ⚠️ A `ListFilterModel` round trip drops criteria Stash's UI doesn't recognise. Saving over a filter from a newer Stash could lose them; noted in the docs.

## UI

- `globalState.channelFilterEditor: { channelId } | null` opens the editor in the settings drawer in place of the open section: a back link to Channels, the filter's name (editable), an "Unsaved changes" banner with Revert, a find box and "Set only" toggle, the field list, and a footer with Discard and a Save split button (Save to the filter / Save as new filter…). The temporary channel's footer offers Save to Stash… only.
- Channel list: an "Unsaved" badge on channels with a draft; the edit button opens the editor (randomise moves there from `ChannelSettingsModal`, which goes); the temporary channel gets an edit and a save button; a "New channel" button under the lists starts the temporary channel with an empty scene filter and opens the editor.
- `FilterEditor` (`src/components/FilterEditor/`): the field list, from `getFilterOptions(mode).criterionOptions` (not hidden), grouped, each a `FilterField` row: label (Stash's message), `ModifierSelect`, the value editor, clear. A field counts as set once its criterion `isValid()`.
- The drawer widens while the editor is open and the screen is wider than a phone: columns of ~400px, as many as fit the list without scrolling, capped at ⅔ of the viewport.

## Phases

1. Drafts store, loading drafts, save/discard functions, channel name and Unsaved badge. Unit tests.
2. stash-ui wrappers for `ModifierSelect`, the value editors and their styles; `FilterEditor` and `FilterField` with the compact rows, find box and Set only.
3. Settings drawer integration: the editor view, footer, save menu and save-as-new dialog, New channel, channel list buttons, widening with columns.
4. Docs (`channels.md`, `settings-panel.md`, `stash-ui-package.md`, AGENTS.md), integration tests, typecheck.

## Deviations during implementation

_Recorded 2026-12-09 by Claude, during implementation._

- **Entity fields include every list-picking criterion**, not only performers, tags, studios, groups and galleries: anything Stash edits with `LabeledIdFilter` or `HierarchicalLabelValueFilter` (e.g. performer tags, scenes for markers) is compact until opened too. Rendered open, those editors searched Stash as soon as the editor was shown, every field at once (the integration tests caught it: mock-stash didn't answer `FindGroupsForSelect`).
- **The temporary channel's row has no save button** of its own: saving is from the editor's footer ("Save to Stash…"), opened with its edit button.
- **`ChannelSettingsModal` was removed** with its tests rewritten as `channel-filter-editing.test.tsx` (randomise is in the editor's Display group, saved straight away).
- **The clear button is placed absolutely** at the row's right edge rather than in the line's flow: in the flow it wrapped onto a line of its own after a full line.
- **No scene count** in the "Unsaved changes" line yet.
- **Columns are laid out in JS** (`useFlowColumns()`), not CSS columns, so that a change in their number animates as the fields reflowing from column to column. (Recorded 2026-12-10 by Claude.)
