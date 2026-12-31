# Settings panel

The settings, in a drawer from the side of the screen, showing one section at a time. The open section's title, at the top, expands a list of every section over the settings to choose another.

**Read this when:** adding or moving a setting, adding a section, or touching `src/features/settings/` (the drawer, its section picker, a section, or the shared controls the settings are built from).

---

## Layout

- **`SettingsPanel`** (`src/features/settings/SettingsPanel/`, rendered by `FeedPage`) puts it together: a `SideDrawer` with the section picker as its `header` and the open section as its body (a `<section>` named by the picker's title). It also works out when the panel can't be closed (while the feed has nothing to show) and turns the developer options on after five taps on its title.
- **`SideDrawer`** is the drawer itself: sliding in and out, the backdrop, the footer with the title and close button. It goes from the status bar to the bottom of the screen, placed by both edges: given a height of the screen's as well as an offset for the status bar, its footer was partly off the screen in an iPhone's home-screen app. Its backdrop and a copy of its background are in the page behind it (`.settings-underlay`), as they show behind an iPhone's status bar where nothing fixed does (see [state & config](state-and-config.md) § "Behind the status bar"). Its `header` stays put while the body scrolls, and its body scrolls back to the top whenever `scrollKey` changes (the open section), so a section doesn't open part way down because the last one was scrolled. Its body shows when there's more to scroll to (`useOverflowIndicators()`). ⚠️ That's checked as the body scrolls and as it or what's in it changes size (its children, observed afresh as they're replaced): content growing, such as a field opened in the filter editor, leaves the body's own size unchanged, and the indicators didn't show until it was scrolled. Its `footer` takes the title's place, and its `width` (400px by default, never more than 80% of the screen) widens it, the change animating (a CSS transition, `--drawer-resize-duration` / `--drawer-resize-easing`). An editor in place of the sections (a channel's filter, or a list's grid) widens it into columns of 400px (`DRAWER_COLUMN_WIDTH`) with `useDrawerColumns()` (`SideDrawer/drawer-columns.ts`): as many as it takes to see what it measures without scrolling, up to two thirds of the screen, measured as it and the drawer's body change size and as the window's resized, and once widened only narrowing once the content's shorter than it was then (`columnCount()`; what `measure` gives as `besideHeight` gets a column of its own wherever there's room for more than one, however short the rest, as the list editor's box adding to the list does). The panel keeps one `DrawerLayout` for both editors, given to the drawer as `drawerWidth()`.
- **It's against the screen's edge, slid off by a fraction of its own width** (`translateX`, from 0 closed to 1 open, moved by Framer Motion's springs, one opening it and a softer one closing it), so its width can change while it's open without it being measured, and it stays against the edge as it does.
- **While it can't be closed** (`closeDisabled`: the feed has nothing to show), anything closing it sends it back open, `showSettings` with it, so that never says it's closed while it's on screen.
- **A channel's filter editor** takes the sections' place while `globalState.channelFilterEditor` names a channel, its header, body and footer in the drawer's, and widens the drawer into columns (see [channels](channels.md) § "Editing a channel's filter").
- **The feed beside the drawer:** with `besideFeed` (the channel filter editor's), the drawer doesn't cover the feed while it's open but squeezes it into the room beside it, with no backdrop, so it can still be seen and used. Only when that room's at least 320px (`MIN_FEED_WIDTH_BESIDE`): on a phone it covers the feed as usual. The drawer says whether it's doing so in `globalState.feedBesideDrawer`, and sets `--feed-inset-left` / `--feed-inset-right` on `<html>` (its width with its safe area inset, on its side), which `VideoScroller` (its margins), the feed overview (its inset) and the feedback overlay (its middle) are laid out within. They're registered (`@property`, `<length>`), so they transition, with the same duration and easing as the drawer's width, and the feed and drawer move together. ⚠️ Something new laid out against the screen's edges over the feed should keep within them too.
- **The footer's contents sit at its bottom** (`align-items: flex-end`), so the close button stays in the bottom corner however tall what's beside it gets (the filter editor's buttons, wrapped onto two lines).
- **The body keeps room for a scroll bar** (`scrollbar-gutter: stable`), so one appearing as something grows (the channels' list, as channels are added) doesn't narrow the settings and move them about. ⚠️ Nothing in the body can paint into that room, so with a scroll bar that's always shown (not the overlay kind, or a touch screen's), the lists' full-width stripes stop short of the drawer's edge by its width when there's nothing to scroll. Hiding the scroll bar (`scrollbar-width: none`) would avoid both, but the scroll bar was kept.
- **Only the open section is rendered**, remounted when it changes. A section's hooks and effects (the developer options poll for new loggers every second) only run while it's open. ⚠️ So a test has to open a section before it can find its settings: they aren't in the page, hidden, as the old accordion's collapsed sections were.

## Draggable grid

`DraggableGrid` (`src/shared/components/DraggableGrid`) reorders a grid of items by dragging any of them, as `DraggableList` reorders a list, and on the same library: framer-motion's drag, `layout` and `dragSnapToOrigin`, which is what its `Reorder` is built from. ⚠️ `Reorder` itself only goes along one axis, so it can't be used for a grid. The list editor's rows and grid use it (see [channels](channels.md) § "Lists of scenes or markers").

- **The item dragged follows the pointer**, lifted (bigger, tilted, a shadow), while a faded copy of it (`.grid-ghost`, dimmed with `filter: opacity()`, as framer-motion sets `opacity` inline) shows where it'll go. Let go, it slides into its place, and the ghost goes once it's there (`onDragTransitionEnd`). The others slide aside as it moves (`layout="position"`).
- **Where it goes** is worked out from where the items are laid out (`offsetLeft`/`offsetTop`, without the transforms they slide with): the item whose box (with half the gaps around it) the pointer's in, or the nearest, so it doesn't change under a pointer held still while items slide past. That works however the CSS lays them out, across rows (the list editor's rows and thumbnails) or down columns, and with items of different heights. Well above or below the grid it stays where it is.
- **Pressed with a mouse or pen, an item drags** once it moves (framer-motion's threshold). A click ending a drag is swallowed, so it doesn't press what it was let go over. Elements marked `data-no-drag` (a remove button) are pressed, never dragged.
- **A touch drags an item once held for 300ms** without moving; moved sooner, it scrolls the drawer, as the items keep their `touch-action`. Once dragging, the grid's `touchmove` is cancelled so the drawer doesn't scroll too, and a long press doesn't open the browser's menu.
- Moving items has no keyboard alternative yet.

## Section picker

`SettingsSectionPicker` (`src/features/settings/SettingsSectionPicker/`) shows the open section's title (Bootstrap's `.h3`, the size the sections' titles have always been, in the link colour) with a chevron. Pressing it expands the list of sections below it.

It's a `TitlePicker` (`src/shared/components/TitlePicker`), which is how it behaves and looks: a title that's a menu, used for the feed overview's channels too (see [thumbnail panels](thumbnail-panels.md) § "Columns and grid"). Where its backdrop and list go, and the bar's background, are up to each use (`SettingsSectionPicker.scss` puts them over the drawer); everything below that isn't about the drawer applies to both.

- **The list opens over the settings**, the drawer's full width, rather than pushing them down, with a backdrop dimming everything else in the drawer (the settings and the footer). Pressing the backdrop collapses it, as do Escape, pressing the title again, and choosing a section (the open one included). It collapses when the panel closes, too.
- **Layering:** the backdrop is positioned against `SideDrawer`'s `.content` (the picker itself isn't positioned), covering the whole drawer, and the title and list are in a bar above it (`.title-picker-bar`), the list positioned just below the title. The bar's background reaches out through the header's padding to the top and sides of the drawer, so the title and list are one panel from the top of the drawer down, rather than the title sitting in a dimmed strip.
- **It animates open** by being uncovered from the top down: it's always laid out at full size, and its `clip-path` goes from `inset(0 0 100% 0)` to nothing (out past its sides and bottom, for its shadow). So its background and items are revealed together and nothing in it moves. Once collapsed it's `visibility: hidden`, so its items can't be tabbed to or read out.
  - ⚠️ Growing its height instead (a grid row going from `0fr` to `1fr`) looked worse. Its background grew ahead of the items being revealed, and the items slid down a little at the end: the browser had scrolled the `overflow: hidden` list to show them while it was short, and unscrolled it as it grew. (`overflow: clip`, which can't be scrolled, stopped the slide but not the first problem.)
  - ⚠️ The title's background reaches a pixel under the list (`bottom: -1px`). Ending exactly where the list starts, at a fraction of a pixel, the backdrop showed through as a faint line between them.
- **Its items are plain buttons**, the open section's marked `aria-current`. The arrow keys, Home and End move focus between them, and Enter or Space chooses one. Expanded from the keyboard, focus goes to the open section's item, and back to the title when the list collapses.
- ⚠️ **Not react-bootstrap's tabs.** A `Nav` in a `Tab.Container` is a tablist, whose arrow keys choose the next tab straight away. Here that collapsed the list as soon as an arrow was pressed, and react-bootstrap then focused the chosen item as it was being hidden, losing focus. Expanding from the keyboard focuses the open item a frame later, and that's cancelled if the list collapses first (Escape straight after Enter), for the same reason.
- **Colours:** the open section's item is in the link colour, and a hovered one in a faint version of it (only under `@media (hover: hover)`, as on a touch screen the item tapped would otherwise stay half blue).

### What was tried before

A row of tabs along the top, scrolling sideways (dragged by mouse or pen, with no scroll bar), the open tab centred in it. Two lessons from it, should tabs come back:

- Shrinking the other tabs with a transform leaves each one's full width in the layout, so the gaps between them grew with the length of their titles.
- A graphics tablet's pen (e.g. a Wacom) scrolls nothing itself, unlike touch, so a drag-to-scroll for mice is needed for pens too.

## Sections

The sections, their titles and their order are `SETTINGS_SECTIONS` in `src/features/settings/sections/index.ts`. Adding a section is adding it there, and its id to the `SettingsSection` type in `globalState.ts` (it fails to compile if one is missing). Its component goes in `sections/<Name>Settings/`.

- **Game Controller** is only listed while a gamepad is connected (see [gamepad](gamepad.md) § "Settings"), and **Developer Options** only once they're turned on.
- **The open section is `globalState.settingsSection`** (Channels by default), so other parts of the app can open the settings at a section: the shortcut list's **Edit shortcuts** opens Keyboard Shortcuts. If it names a section that isn't listed (the game controller's, once it's disconnected), the first section is open instead, without changing `settingsSection`, so it's back when the controller is.

## Scene and marker settings

Some of the Media Player section's settings apply only to scenes (scene preview only, where they start and end) or only to markers (the low-res preview). They're under Scenes and Markers tabs, and the settings for both (auto play, subtitles, the CRT effect) outside them. The tabs are Bootstrap's (`Nav variant="tabs"` in a `Tab.Container`, as on Stash's scene page), each tab's settings mounted only while it's open, in a card.

- ⚠️ **The tabs look like Bootstrap's own, not Stash's:** the open one the card's colour and joined onto it, as a folder's tab is (and marked along its top in the link colour, as Stash marks its open tabs along their bottom), the others edged in the same way in a dimmer version of its colour, so they don't look like words floating over the panel, so it's clear the tabs are what the card shows and the settings after it aren't theirs. Stash's theme draws tabs with no borders, only the open one underlined. On their own that showed nothing of where their settings ended, so the CRT effect, after them, read as one of the markers' settings. In a card's header (`card-header-tabs`) they read as buttons in the card instead. The open tab covers the card's edge under it, so the card has a border rather than Stash's ring (a `box-shadow`, which can't be covered), and Stash's colours (`$card-bg`, the ring's) are copied into `MediaPlayerSettings.scss`, as tv-ui can't read Stash's SCSS variables.
- **It opens on the type the current channel plays** (`useCurrentChannelEntityType()`). Which tab is open isn't stored: it's opened afresh each time.
- ⚠️ They used to show only the current channel's type's settings, with nothing saying so: whether a setting could be found at all depended on the channel, which wasn't obvious.
- An open tab's settings are spaced as the section's are.

## Where things go

```
src/features/settings/
├── SettingsPanel/           the drawer, its section picker and sections put together
├── SettingsSectionPicker/   the open section's title, and the list of sections it expands
├── SideDrawer/              the drawer
└── sections/                SETTINGS_SECTIONS, and the sections no feature owns
```

- **A feature's own section is in its folder**, with its modals: `features/channels/ChannelSettings/`, `features/action-buttons/ActionButtonSettings/`, `features/playback/MediaPlayerSettings/`, and the keyboard's and gamepad's in `features/input/`. So are the editors shown in place of the sections (`ChannelFilterEditor/` and `ItemListEditor/`, in `features/channels/`).
- **The controls settings are built from** (`Select/`, `Switch/`, `ChoiceButtons/`, `InfoButton/`, `ConfigList/`, `ConfigItemModal/`…) are in `shared/components/`, as they're used outside the settings too.
- A section's own settings are written in its component, as `Form.Group`s, which the panel spaces out in a column. A part big enough to need a component of its own (a list with modals, like `ChannelList` or `ActionButtonSettings`) goes in a folder of its own beside it, with its modal.
- ⚠️ `.SettingsPanel .inline .text-muted` grows muted text along a row (`flex: 1 1 100px`), for a setting's description beside its control. Muted text in a column inside an `.inline` (as `ConfigListItem`'s title is) grows to 100px tall: the list editor's rows were, until they undid it.
- `KeyboardShortcutsList` (the shortcut list) is a page of the guide, not in the panel (see [guide](guide.md) § "Shortcuts page").

## Testing

`test/helpers/settingsPanel.ts` (unit and integration tests) and `test/e2e/helpers/settings.ts` open a section as a user does, expanding the list from the title and choosing it (`openSettingsSection()`). In E2E, a collapsed list's items are hidden, so they're only found by role once it's expanded (`expandSectionPicker()`): check a section isn't listed with the list expanded, or it passes whether it's there or not.

Adding a setting that's stored is described in [state & config](state-and-config.md) § "Adding a New Configuration Option".
