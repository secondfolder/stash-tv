# Settings as tabs, and listing every filter in the channel settings

## Context

The settings panel was one long screen of collapsible sections (a react-bootstrap `Accordion`), all in one 1,180-line `SettingsTab` component that held most sections' settings inline, alongside a few sections in components of their own (`ChannelSettings`, `KeyboardShortcutSettings`, `GamepadSettings`) and the shared controls (`Select`, `Switch`, `ConfigList`…), all flat in `src/components/settings/`.

In the channel settings, a filter saved in Stash only appeared once it was a channel, made through "Add channel" and its modal.

What the user asked for:

- **Tabs instead of collapsible sections:** a row of section titles along the top, the same size the titles were, scrolling sideways with no visible scroll bar (dragged to scroll), using `useOverflowIndicators()` to show there's more off the edges.
- **Tidy the files up** as it goes, as the settings had grown over the years.
- **A toggle in the channel settings listing every filter**, those that aren't channels greyed out, with a way of making them one.

## Design

### Tabs

- `SettingsTab` becomes `SettingsPanel` (it now holds tabs, so "tab" would be confusing): a `Tab.Container` around the `SideDrawer`, rendering only the open tab's section (`mountOnEnter` / `unmountOnExit`).
- The tabs are react-bootstrap's `Nav variant="tabs"`, so they look like Stash's own tabs (its theme styles `.nav-tabs`) and get `tablist` / `tab` roles and arrow keys for free. Each tab has Bootstrap's `.h3` class, the size the section titles were.
- `SideDrawer` gets a `header` (the tabs, staying put as the body scrolls) and a `scrollKey` (the body scrolls back to the top when the tab changes).
- `useOverflowIndicators()` gets `axis: "x"`, fading left and right edges with the same mask technique as top and bottom.
- A new `useDragToScroll()` hook lets a mouse drag the row (touch scrolls natively), swallowing the click that ends a drag.
- `globalState.settingsSection` stops being nullable (a tab is always open). A tab that isn't shown (game controller disconnected, developer options off) falls back to the first.

### Files

- Each tab's section in `settings/sections/<Name>Settings/`, listed in order in `SETTINGS_SECTIONS` (`sections/index.ts`): Channels, Media Player, UI, Keyboard Shortcuts, Game Controller, Help / Info, Developer Options. `KeyboardShortcutSettings` and `GamepadSettings` move there.
- The action button editor comes out of the old monolith into `settings/ActionButtonSettings/`, beside its modal, and the channel list into `settings/ChannelList/`, the Channels section wrapping it with the rest of that section's settings.
- The shared controls stay where they are: they're used outside the settings too. `KeyboardShortcutsInfo` stays put as well (it isn't part of the panel, and moving it would clash with work in progress on it).

### Show All Filters

- A switch above the channel list, stored as tvConfig `showAllFiltersInChannelList` (Stash config, synced like the channels; default off).
- When on, a greyed-out list after the channels (and the temporary channel) of what no saved channel shows yet: for scenes then markers, "All …" then that type's saved filters by name. The same options as the source dropdown, so both use a new `getSourceTargetOptions()` in `channel-config.ts`, which also keeps the rule leaving out our "All scenes" when Stash has a filter of that name.
- Each has a **+** adding it as a channel (not randomised, at the end). Unlike "Add channel", it doesn't switch the feed: the list is for curating, maybe several at once, and each switch reloads the feed.

## Deviations

- _2026-11-29, Claude:_ `globalState.ts` first took the `SettingsSection` type from `SETTINGS_SECTIONS`, deriving it from the list. That import cycle (the sections' components read tvConfig) broke tvConfig's type inference, so the union stays in `globalState.ts`, and the list fails to compile if it's missing a section. Recorded as a gotcha in [state & config](../state-and-config.md).
- _2026-11-29, Claude, at the user's request after trying the tabs:_ the open tab was scrolled to the middle of the row when chosen, its underline dropped for colour alone (faint blue on hover), and pens dragged like mice (a Wacom's pen scrolled nothing). Shrinking the other tabs with a transform was tried and dropped, as the gaps between them then varied with their titles' lengths; they were dimmed instead.
- _2026-11-29, Claude, at the user's request:_ **the row of tabs was replaced** by `SettingsSectionPicker`: only the open section's title, with a chevron, expanding a vertical list of the sections over the settings, with a backdrop dimming them that collapses it when pressed. `useDragToScroll()` and `useOverflowIndicators()`'s `axis: "x"` went with the tabs. So did `Tab.Container`: its tablist's arrow keys chose sections straight away, collapsing the list mid-navigation, so the panel renders the open section itself and the list is plain buttons.
- _2026-11-29, Claude, at the user's request:_ **"Show All Filters" became "Other filters"**, a collapsible section below the channels whose expanded state is the setting (`otherFiltersExpanded`, replacing `showAllFiltersInChannelList`, which never shipped). A filter added from it flies up into the channels. Clicking one watches it in the temporary channel, its row marked as showing instead of a temporary channel's row, which meant the temporary channel could hold a saved filter: it's now the channel with `TEMPORARY_CHANNEL_ID`, whatever its source (`showTemporarySource()`). See [channels](../channels.md) § "Other filters". See [settings panel](../settings-panel.md) for how it works.
- _2026-11-29, Claude, at the user's request:_ "Other filters" was sized as the settings' labels, and the settings body keeps room for a scroll bar (`scrollbar-gutter: stable`) so one appearing as it expands doesn't move the settings, accepting that the lists' stripes stop short of that room. See [settings panel](../settings-panel.md) § "Layout".
- _2026-11-29, Claude, at the user's request:_ a temporary channel showing a filter chosen from "Other filters" is removed once another channel is chosen (`isDroppedWhenLeft()`), unlike one showing a temporary filter (e.g. from a search), which stays. See [channels](../channels.md) § "Temporary channel".
- _2026-11-29, Claude, at the user's request:_ "Other filters" lost its count, and is only shown while there's a filter that isn't a channel. Its rows have no room for a drag handle. **"Add channel" and its dialog were removed**, leaving "Other filters" the only way to add a channel, and so was choosing what a channel shows in its edit dialog (and `ChannelSourceSelect`, which did it): the dialog only randomises it now. See [channels](../channels.md) § "Other filters".
