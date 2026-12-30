# Action Buttons (Action Button Stack)

**Read this when:** adding or modifying action buttons, the action button stack, folders, button settings forms, or button icons — anything under `src/features/action-buttons/`.

---

## Overview

The action buttons are the vertical button rail on each media slide (TikTok-style), rendered per-slide by `MediaSlide` via `ActionButtonStack`. The stack is fully user-configurable from the settings panel: which buttons appear, their order, pinning, grouping into folders, and per-button options. The configuration persists in `tvConfig.actionButtonStackConfig` (see [state & config](state-and-config.md)).

## Structure (`src/features/action-buttons/`)

| Path                             | Purpose                                                                                                                                                                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `buttons/index.tsx`              | Registry: `allButtonDefinition` (every button definition), the `ActionButtonDefinition` / `ActionButtonConfig` / `ActionButtonProps` types, and `getActionButtonDefinition(type)` for looking one up (returns the `UnknownActionButton` fallback for unknown types instead of throwing) |
| `buttons/<Name>ActionButton.tsx` | One file per button: the React component + a `buttonDefinition` export                                                                                                                                                                                                                  |
| `ActionButtonBase/`              | Presentational shell every button renders through; also exports `ActionButtonIcon` and `ActionButtonTitle` for reuse (settings modal), and `ActionButtonFolderContext` for the buttons in folders                                                                                       |
| `ActionButtonStack/`             | Renders the configured stack: scrollable unpinned section, pinned section, and folders. Only its buttons and folders take the pointer: its scrolling area is wider than they are, and reaches over the scene info panel's edit button                                                   |
| `action-button-config.ts`        | `sharedActionButtonSchema` (yup) and the `createNewActionButtonConfig()` factory used when adding buttons                                                                                                                                                                               |
| `icons/index.tsx`                | `actionButtonIcons` registry of user-selectable icons (active/inactive states + categories)                                                                                                                                                                                             |

## Anatomy of a Button

Each button file exports a `buttonDefinition` and a component. Minimal example (`LoopActionButton.tsx`, without its panel):

```ts
const id = "loop";

const configSchema = sharedActionButtonSchema.shape({
  buttonType: yup.string().oneOf([id]).required(),
});

export const buttonDefinition = {
  id,
  title: { active: "Stop looping scene", inactive: "Loop scene" },
  icon: { active: faRepeat, inactive: LoopOutlineIcon },
  components: {
    button: LoopActionButton, // required — renders via ActionButtonBase
  },
  configSchema,
} as const satisfies ActionButtonDefinitionInput;

// Definitions may also declare:
//   components.settings: SettingsForm  — Formik form shown in ActionButtonSettingsModal
//   newButtonOptions: () => ({ … })    — a new button's options, if it has any
//   isRepeatable: true                 — may be added to the stack multiple times
//   isDeletable: false                 — can't be removed from the stack
//   canBeInFolder: false               — can't be put in a folder
//   info: "Hold to …"                  — what isn't obvious about it, shown by its ⓘ in the settings (see "Button info")
```

Key points:

- **`as const satisfies ActionButtonDefinitionInput`** — keeps literal types (so the registry union stays narrow) while checking the definition's shape.
- **`configSchema`** must extend `sharedActionButtonSchema` (`id`, `type: "button"`, `pinned`) and add `buttonType: yup.string().oneOf([id]).required()`, plus any per-button options. `ActionButtonConfig` (the union of all button configs) is inferred from the registry's schemas.
- **`title`** is either a record keyed by state or a `React.FC<{state, config}>` for dynamic titles (e.g. quick-tag shows the tag name). Rendered in an `sr-only` span for accessibility, and as the button's tooltip (see [Tooltips](#tooltips)).
- **`icon`** follows the same shape: a per-state record, a single icon, or a function component. Icons can be a FontAwesome `IconDefinition`, a react-bootstrap-icons icon, or any SVG React component (custom SVGs live in `src/assets/` via `?react`).
- **`isRepeatable`** — without it, a button type can only exist once in the stack (including inside folders); the settings UI hides non-repeatable buttons that are already present.
- **Register the button** by importing its `buttonDefinition` and adding it to `allButtonDefinition` in `buttons/index.tsx` — this is what makes it available everywhere (stack, settings, config types).

## Button Props & Runtime Config Validation

The stack renders each button with `ActionButtonProps`: `config`, `scene`, `mediaItem`, `sceneInfoOpen`, `setSceneInfoOpen`, `onMediaItemDeleted`. Buttons declare only the props they need. One that needs the player gets it with `usePlayer()` ([video player](video-player.md) § "Getting the player").

⚠️ `config` arrives as `Record<string, unknown>` — it comes from persisted user settings and must be treated as untrusted. Every button validates it at render time and degrades gracefully:

```ts
let parsedConfig
try {
  parsedConfig = buttonDefinition.configSchema.validateSync(config)
} catch (error) {
  logger.error("Invalid config for ... action button", { error, config })
  return <strong>?</strong>
}
```

⚠️ An unknown `buttonType` in the stack config — e.g. saved by a newer Stash TV instance connected to the same Stash server, then loaded by an older build — must not crash the app. `getActionButtonDefinition` returns `unknownActionButtonDefinition` (`buttons/UnknownActionButton.tsx`) for such types: a non-interactive button with an error icon and `sideInfo` naming the missing type. It is deliberately not in `allButtonDefinition`, so it never shows up in the add-button UI.

## `ActionButtonBase`

The presentational shell all buttons render. Props (beyond those above):

- `state` — a string union (typically `"active" | "inactive"`) driving icon/title selection
- `sidePanel` — content (node or render prop `{isOpen, close}`) shown in a popover beside the button; used for things like the volume slider or playback-rate options
- `sideInfo` — small text rendered next to the button (e.g. o-counter count, scene rating)
- `onClick({toggleSidePanel})` — custom click handling; call `toggleSidePanel()` to open/close the side panel (e.g. o-counter toggles the panel only when active)
- `holdForSidePanel` — the side panel opens on holding the button for `SIDE_PANEL_HOLD_DELAY` (500ms) instead of on a click, which then only calls `onClick` (the click that ends a hold does nothing). A hold doesn't bring up the browser's own menu or select text. The button has the class `has-hold-options` while it has a panel to open, which the [guide](guide.md) points at one by. With no side panel (e.g. `volume` on iOS) a hold is just a tap. Used by `zoom`, `rotate`, `change-channel`, `volume`, `playback-rate`, `loop`, `start-position` and `end-position`: a tap does the button's most used thing straight away, and a hold opens the panel for choosing exactly. Since a hold can't be seen, each says so in its [info](#button-info).
- `displayOnly` — renders a non-interactive `<div>` instead of a `<button>`
- `config` — passed through so dynamic titles/icons can read it
- Inside `ActionButtonFolderContext` it wraps its icon in a `.folder-icon` marked with the button's id, for the folder to animate. With `iconOnly` (the folder's preview) it renders only that icon in an `.ActionButton.icon-only` root, with no button, side panel, side info or title

## Tooltips

Every button's title shows in a tooltip beside it once a mouse or pen has rested on it for half a second (`HOVER_TOOLTIP_DELAY`), and a folder's button says "Open folder". `ActionButtonBase` and the stack's `Folder` get it from `useHoverTooltip()` (`src/shared/hooks/`), a react-bootstrap `Tooltip` as Stash's own are, since a title can be a component (with hooks of its own) that a native `title` attribute can't show.

- **Mouse and pen only** (e.g. a Wacom pen hovering over its tablet). Touch never shows it: a tap's emulated hover would leave it open over the video. A pen on a touch screen that can't hover only enters the button as it touches down, which hides it at once
- Its text is 16px (`calc(16em / 14)` of the page's 14px), larger than Bootstrap's tooltips, to be legible over a video
- **Pressing the button hides it** until the mouse leaves and comes back, so it's not in the way of the side panel, folder or hold the press opens
- It's beside the whole `.ActionButton`, side info included, so it never covers the side info. It's on the same side as the side panels (flipping with `leftHandedUi`)
- Hidden while the UI is (`useUiVisible().shown`), e.g. once it's faded out after the mouse went idle, while a folder's open (for its button), and for `displayOnly` buttons
- ⚠️ `useHoverTooltip()` listens on its element itself (given by its `ref`, which is stable), so it never has to be combined with the button's own pointer handlers, e.g. the hold that opens a side panel

## Side panels

A button's side panel is a `PopoverPanel` (`src/shared/components/PopoverPanel`, with its CSS), which `ActionButtonBase` wraps its button in. It's a component of its own for popovers that behave the same away from the action buttons, e.g. the scene info panel's o-count, which opens the o-counter's controls with it. Its `placement` (`top` or `bottom`) overrides the side beside the buttons, and its panel then fades in rather than sliding in from the side (`.vertical`). The action buttons' props keep their names (`sidePanel`, `sidePanelClassName`, `onSidePanelToggle`), passed on as `content`, `className` and `onToggle`.

- Only **one side panel can be open app-wide** — coordinated via the module-level `useCurrentOpenPopover` Zustand store; opening one closes any other
- Closes when the scene info panel opens (`setSceneInfoOpen` in `MediaSlide`, which both the `i` key and the `show-scene-info` button go through), so the two aren't on screen at once
- Closes on outside click or when the button scrolls offscreen (custom popper modifiers). ⚠️ Only a press that also _started_ outside counts: on iOS, pressing inside a panel can close the on-screen keyboard, which moves the panel before the finger lifts, so the click lands on the outside-click backdrop.
- Placement flips with `leftHandedUi`
- **The panel re-positions whenever it changes size** (`updateOnResizeModifier`, a `ResizeObserver` on the panel and its contents), e.g. when a short list is swapped for a form. Popper itself only re-positions on scroll and window resize. ⚠️ Don't rely on focus changes to trigger it: Safari on iOS doesn't focus a button when it's tapped.
- **Focusing a field in a panel never scrolls the page.** On iOS, focusing an input scrolls the page to keep it above the on-screen keyboard, and the page is the feed, so it moved to another video and dragged the panel off screen. `useFocusWithoutScrolling` gives every focusable element in the panel a `focus()` that always passes `preventScroll`, which covers dropdowns (react-select focuses its input itself when tapped). ⚠️ A plain input focused natively by a tap (e.g. the marker form's time fields) doesn't go through `focus()`, so iOS still scrolls the page for it. The feed's scroll snapping brings it straight back to the same video.
- **The panel's room is measured afresh each time it opens** (in `usePreventOverflowModifier`'s effect, which Popper runs before first positioning it), not only when the window resizes. ⚠️ The padding's measured against the media slide, and the next slide mounts below the screen. Measured from there (e.g. on a resize, which dragging the scrollbar caused by making it appear), almost the whole slide looked hidden outside the visual viewport, so a panel opened after scrolling to it was squashed up to the top of the slide. See `test/e2e/side-panel.test.ts`.
- **The on-screen keyboard shrinks the space the panel has.** `usePreventOverflowModifier` (with `accountForKeyboard`) pads the panel's boundary by the part of it outside the visual viewport, and `PopoverPanel` and `useFitDropdownMenus` re-position the panel and refit open menus on `visualViewport` `resize`/`scroll`. ⚠️ That padding is measured from the boundary's edges, not the viewport's: Popper applies it to the boundary, and the media slide extends past the viewport behind iOS Safari's toolbar. A panel outside a slide (e.g. a filter field's, in the settings) has no boundary, and is kept within the viewport (`rootBoundary`): the document is the whole feed, far taller, and the panel was sized to run off the screen.
- **The panel's contents scroll** when it's taller than the space available. `setMaxSizeModifier` limits the panel's height to the room left, and `.contents` (the panel is a column flexbox) shrinks and scrolls within it. ⚠️ `.contents` has `overscroll-behavior: contain`: the feed scrolls the page (`useWindowVirtualizer`), so without it, scrolling past the end of a panel's contents would scroll on to another video. ⚠️ Since `.contents` scrolls, it also clips anything drawn outside its children, like a Bootstrap button's focus ring (a 0.2rem box-shadow) on a button at its edge: give such buttons that much room (as the `rotate` menu's padding does).
- **Dropdown menus in a side panel stick out of the scrolling contents**, and the panel never moves to make room for them. They open below their input if they fit there, otherwise above it if they fit there, otherwise on the side with more room with their option list shortened. `useFitDropdownMenus` (used by `PopoverPanel`) watches the panel for any react-select menu, ours or Stash's, and places it with `fitDropdownMenu` (`src/shared/helpers/`). It runs from a mutation observer, so before the browser paints, and again when the contents scroll.
  - How a menu escapes the scrolling contents: a scrolling element doesn't clip a descendant whose containing block is outside it. So once `fitDropdownMenu` marks a menu `data-fitted`, `PopoverPanel.css` makes every element between the menu and the panel `position: static` (they're all just `position: relative`, e.g. react-select's container and Bootstrap's grid columns). That makes the panel the menu's containing block, and `fitDropdownMenu` sets the menu's `top`/`bottom`, `left` and `width` against the panel from the input's position. It reverts by itself when the menu closes.
  - ⚠️ **Dropdowns in a panel never scroll anything to reveal their menu.** react-select measures a new menu at full size, before `fitDropdownMenu` shortens or flips it, and by default scrolls whatever contains the dropdown to bring it into view. For a panel that's the page, which is the feed, so it moved to another video. `PopoverPanel` wraps its contents in `MenuShouldScrollIntoViewContext` (value `false`), which our `Select` and, via `stash-tv.patch`, Stash's shared selects pass to react-select as `menuShouldScrollIntoView`. Dropdowns outside panels keep react-select's default, which is useful in scrollable modals. react-select has no app-wide way to set this, hence the context.
  - ⚠️ The ancestors must stay positioned until react-select has measured the menu. With the panel as its containing block, react-select first sees the menu at its default spot (`top: 100%` of the whole panel) and scrolls the page to bring it into view, which drags the panel off screen. That's why the CSS waits for `data-fitted`.
  - ⚠️ Menus in a panel get `z-index: 10` from the panel's CSS. Their select is static while open, so the select's own z-index (see below) can't lift them over Bootstrap's `.input-group` buttons (`z-index: 2`, e.g. the time fields' buttons in `SceneMarkerForm`).
- ⚠️ **Dropdowns inside a side panel need two overrides on the shared `Select`** (`components/settings/Select`), or the menu opens where the user can't see it:
  - `menuPortalTarget={null}`: by default the menu is portalled to `<body>` with react-select's default z-index of 1. The outside-click handling puts a backdrop just under the panel (the popover's z-index minus 1), so a portalled menu opens behind it.
  - `menuPosition="absolute"`: the shared `Select` defaults to `fixed`, but Popper positions the panel with a CSS transform. A transformed ancestor makes a `position: fixed` child position relative to it rather than the viewport, which puts the menu off screen.
  - Elsewhere, an inline menu would only have react-select's `z-index: 1`, so the shared `Select` raises its container to `z-index: 10` while focused, as Stash's selects do.
  - Stash's own selects (e.g. the tag selects in `SceneMarkerForm`) render inline and absolutely positioned already. Only browser tests catch problems here: see `test/e2e/create-marker-button.test.ts`.

⚠️ Unknown props (e.g. `data-testid`) are **not** forwarded to the DOM by `ActionButtonBase` — it doesn't spread rest props. Don't rely on them for tests.

Convention: buttons add the `hide-on-ui-hide` CSS class so they hide along with the other UI controls: when the user hides the UI, and when it fades out after the user goes idle (see [state & config](state-and-config.md) § "UI visibility & auto-hide"). Hiding anything else with the UI goes through `useUiVisible().shown`.

## Cycle-Option Buttons

Some buttons step through the options of a multi-option setting instead of toggling a boolean. The `start-position` and `end-position` buttons do this for the settings panel's **Start Point** / **End Point** (`tvConfig.startPosition` / `endPosition`). Both render through `CycleOptionActionButton` (`buttons/CycleOptionActionButton.tsx`):

- Each click selects the next option and wraps from the last back to the first (`getNextOption` in `src/shared/helpers/`). The new option's label is shown briefly in the `FeedbackOverlay`.
- Holding the button (`holdForSidePanel`) opens a panel listing every option by its label, the current one highlighted (`primary`). Choosing one sets it, and the panel stays open, as the zoom button's does.
- The button's `state` is the current option's value, and the title (built by `cycleOptionTitle`) is the current option's label, e.g. "Play from the beginning". The icon is fixed (a location pin with a play / stop symbol) so the button is recognisable whatever is selected.
- The current option's `shortLabel` is shown as `sideInfo` beside the button, except for the option that leaves playback unchanged (`beginning` / `video-end`, passed as `unlabelledValue`). So the label only appears when the button is changing where playback starts or ends.
- ⚠️ The settings list renders every button in the `"inactive"` state, which isn't an option value, so the title falls back to a generic name ("Change start point").
- The option lists (`START_POSITION_OPTIONS` / `END_POSITION_OPTIONS` in `src/base/constants/`) are shared with the settings panel's selects, and the tvConfig types are derived from them. Add an option there (with a `shortLabel` for the side label) and both the select and the button pick it up.
- An option's `label` and `shortLabel` can be functions of `PlaybackPositionLabelContext`. For example, fixed-length reads "Play for 1 minute 30 seconds" with a "1 minute 30 seconds" side label, using `tvConfig.playLength` ("full length" when unset, since the whole scene then plays). Read the options through `usePlaybackPositionOptions()` (`src/shared/hooks/`), which resolves both to strings; don't use the constants directly where a label is displayed (react-select, for one, expects string labels). That's also why `cycleOptionTitle` takes a hook rather than an options array.
- ⚠️ `usePlaybackPositionOptions()` has an explicit return type on purpose. tvConfig's types depend on the button definitions, whose titles call this hook, so an inferred return type (which would come from `useTvConfig`) makes the types circular. That shows up as a long list of unrelated "implicitly has type 'any'" errors across the action buttons.
- These settings only apply to scenes (markers always play their whole clip), so both buttons render nothing while the current channel plays markers (`useCurrentChannelEntityType()`, which reads only the loaded filter's mode, so it's cheap enough for every slide's buttons rather than `useShownFilter()`), and their [info](#button-info) says so. The settings panel shows them under Scenes in the Media Player section's scene and marker settings (see [settings panel](settings-panel.md) § "Scene and marker settings"), and hides them in scene preview-only mode, where the buttons still show and change the setting with no visible effect.

## Rotate Button

`rotate` (`buttons/RotateActionButton.tsx`) turns the whole screen (the [viewport rotation](state-and-config.md#viewport-rotation)) or only the slide's video ([video player](video-player.md) § "Rotation"). It replaced the `force-landscape` button (the v6 config migration renames it).

- **A tap** turns its target a quarter turn and, on the next tap, back (`mode: "toggle"`, the default), or another quarter turn every time (`mode: "cycle"`), anticlockwise (the default, as forced landscape did) or clockwise (`direction`). Its target is the screen by default, or the video (`target: "video"`). Its settings form offers these as `ChoiceButtons` (`src/shared/components/ChoiceButtons/`, a row of buttons for a choice, shared with the scene info panel's field options). Invalid config falls back to the defaults.
- **Its title says what a tap will do**: "Rotate to landscape" on a portrait screen, then "Rotate back to portrait"; "Rotate upside down" for a half turn; for the video "Rotate video clockwise" / "Rotate video back". The orientations are the screen's own, unturned: the window measures the turned page, so turned sideways it's the other one (`rotatedOrientation()`). In the settings it's named for its target ("Rotate screen" / "Rotate video"), as its title there can't know how anything's turned. It's active while its target is turned.
- **Holding it** opens a panel with a row each for the screen and the video, with a button for turning it each way. The panel stays open while it's used, even as the whole page turns under it, and closes on a press outside it. Its video row is disabled outside a slide.

## Create-Marker Button

`create-marker` (`buttons/CreateMarkerActionButton.tsx`) has two modes, chosen by its `markerDefaults` config (the settings form's "Create with defaults" switch):

- **Without defaults:** the button ("Add/edit scene marker") opens a side panel with Stash's `SceneMarkerForm` for a new marker, starting at the current player position. If the scene already has markers, a dropdown (the shared `Select`) sits above the form. It defaults to "Add new marker", followed by an "Edit <marker>" option for each marker. Choosing one swaps the form below for one editing that marker, and choosing "Add new marker" swaps back. The form is keyed by the chosen marker, so switching never carries over edits from the previous one.
- **With defaults:** clicking creates a marker right away at the current playback position, using the configured title, primary tag and tags. Once the scene has one or more markers with that primary tag and title, the button turns active (its icon fills in; its title, `Add/edit "<tag>" markers`, is the same in both states). Clicking it then opens a panel with an "Add another" button (creates one more from the defaults) and a list of those matching markers, each with an Edit button that swaps in `SceneMarkerForm` for it. Deleting the last matching marker turns the button back into a create button.
- Markers are listed by start time and labelled with their start time and title (or primary tag name if untitled), e.g. "1:05 Intro". The panels live in `src/shared/components/MarkerPanels`; the sorting and labelling logic is in `src/shared/helpers/markers.ts`.
- Saving, deleting or cancelling in `SceneMarkerForm` closes the whole panel. Stash's form calls one `onClose` for all three.
- ⚠️ Stash stores a marker with no title as `""`, so an unset default title is matched as `""`. Otherwise an untitled default marker is never recognised and every click creates another.
- It only renders on scene slides, not marker slides.
- The new marker only shows on the slide because `useLiveMediaItem` refetches a scene whose cached data Stash's marker mutations evict (see [media loading](media-loading.md) § "Live item data").

## Per-Button Behaviour

What each remaining button does, as the tests check it. Buttons not listed here simply toggle the setting their title names (`ui-visibility`, `settings`, `fullscreen`, `show-scene-info`). `fullscreen` shows the browser's actual state, however it changed ([state & config](state-and-config.md) § "Fullscreen"), and renders nothing in browsers without the Fullscreen API.

- **`o-counter`**: the first click adds an orgasm mark. Once the scene's o-count is above what it was when the slide was shown, the button is active and a click opens a panel with −/+ instead. − removes the latest mark from `o_history` and is disabled at 0. If the count drops below its starting point, the start point moves down with it, so the next click adds a mark again. The count shows beside the button when it's above 0.
- **`rate-scene`**: opens Stash's rating control (stars, or a number input for Stash's decimal system, focused on open). Choosing the current star rating again clears it. The rating shows beside the button: stars out of 5 (e.g. `3.5`), decimal out of 10. On marker slides it rates the marker's scene.
- **`set-organized`**: toggles the scene's `organized` flag. Not rendered on marker slides.
- **`quick-tag`**: adds its tag to the scene or marker, or removes it if it's already there, keeping the other tags. On a marker whose primary tag is the button's tag, clicking opens a panel explaining that a primary tag can't be removed.
- **`edit-tags`**: opens a tag editor in a side panel. Save writes the tags and closes it. Cancel discards the edits. Its `pinnedTagIds` setting offers those tags for adding in one click. On markers it edits the marker's tags and notes the primary tag, which it never changes. Invalid config just means no pinned tags.
- **`delete-media-item`**: opens Stash's delete confirmation for the scene or marker; once confirmed, the feed moves on.
- **`volume`**: a tap mutes, or unmutes back to the volume it was muted at (`toggleMute()` in `src/features/playback/volume.ts`, shared with the `toggle-mute` shortcut, keeping that volume in `globalState.volumeBeforeMute`; full volume if nothing's been muted). A hold opens a volume slider, except on iOS, where a video's volume can't be set from code, so there a hold is a tap. It replaced the `fullControl` setting, which chose between the two: a saved `fullControl` is ignored.
- **`loop`**: a tap loops the whole video, or stops whatever's looping. Holding it opens a panel for looping only a marker, or a stretch set with pins on the progress bar (see [video player](video-player.md) § "Looping part of a video").
- **`playback-rate`**: a tap steps up to the next speed (`nextPlaybackRate()`: the next faster one listed, after 8x back to 0.5x), saying which in the `FeedbackOverlay` ("1.25x speed"). A hold opens a panel of the speeds (`PLAYBACK_RATES`, 0.5x–8x) that sets the player's rate. It follows the player's `ratechange`, so the highlighted speed is right wherever the rate was changed. Active while the rate isn't 1x.
- **`resolution`**: lists the scene's streams grouped by resolution and sets the preferred stream (see [video player](video-player.md) § "Source Selection").
- **`zoom`**: a tap changes to the next zoom level the video offers; holding it opens a panel listing the five levels, saving the one chosen (see [video player](video-player.md) § "Zoom"). It replaced the `letterboxing` toggle; the v4 config migration renames that button and turns its setting into a level (on → 3, off → 5).
- **`change-channel`**: a tap switches to the next channel (wrapping around) and shows the new channel's name in the `FeedbackOverlay`, with `useChannelStepping()`, as the next/previous channel shortcuts do (see [channels](channels.md) § "Active channel"). A hold opens a panel listing the [channels](channels.md): the saved ones, then any temporary ones under a "Temporary Channels" label (`.channel-group-label`), as the channel settings list them, with the one showing highlighted; choosing one switches the feed to it and closes the panel. Channels are named with `getChannelName()`, the same as in the settings panel. It replaced the `cycle` setting, which chose between the two: a saved `cycle` is ignored. It renders nothing while there's only one channel, saved and temporary together. It's in the default stack (above `zoom`), so new users, who start with one channel, only see it once they add a second.
- **`search`**: opens the [search](search.md) palette, as `/` does. The palette is rendered once by `FeedPage` (`globalState.searchOpen`), not in the button's side panel, so it's the same from any slide. In the default stack, above `change-channel`.
- **`timeline-frames`**: opens the slide's [timeline frames](thumbnail-panels.md#timeline-frames) as a strip, as dragging up from the progress bar does. `TimelineFrames` puts `{ open, show, close }` in the slide's `mediaItemState` (`timelineFrames`), and the button calls `show()`. Its icon fills in while they're open. Pressing it again closes them, as pressing any action button does then (see "Rendering"). It renders nothing on slides with no timeline frames (previews). With no frames to show (no sprite generated), pressing it says so in the `FeedbackOverlay`. In the default stack's second folder, last, after `resolution`.
- **`cast`**: opens the browser's picker of AirPlay or Chromecast devices, or with both available, a panel to choose which. Only rendered when there's a way to cast (see [video player](video-player.md) § "Casting"). Not in the default stack.
- **`subtitles`**: only rendered when the scene has captions in Stash TV's `subtitleLanguage` (Stash plugin config); toggles `showSubtitles`.

⚠️ A button's state shows through its icon (outline when inactive, filled when active) and often its title. Give every button with an active state a different icon for it, as `resolution` (`resolution.svg` / `resolution-outline.svg`) does; its title is the same in both states. `ActionButtonBase` also puts the state on the button as a `state-<value>` class (e.g. `state-active`, or `state-resume` for the start-position button), prefixed so it can't clash with Bootstrap's `.active`. In tests, `displayedIconState()` (`test/helpers/actionButtons.tsx`) reads the state from the icon, which is what the user sees.

- The o-counter button's logic and controls are shared with the scene info panel's o-count: `useOCounter` (`src/shared/hooks/`) and `OCounterControls` / `oCounterIcons` (`src/shared/components/OCounterControls`). See [scene info panel](scene-info-panel.md) § "Fields".

## Rendering (`ActionButtonStack`)

- Rendered by `MediaSlide` per slide with `mediaItem`, `sceneInfoOpen`, etc.
- Unpinned buttons render in a scrollable `.stack` (with overflow indicators); pinned buttons render in the `.pinned` section. Pinning exists so essential buttons stay visible when the window is too short to show the whole stack without scrolling.
  - The indicators count only content scrolled out of view, not padding. When the stack is too short (e.g. with the screen rotated sideways) its buttons shrink to their minimum and can still overflow it by a few pixels of its 10px top padding, which hides nothing but used to show both fades.
- **Folders** (`type: "folder"`) group buttons: collapsed, the folder button previews the icons of the first 4 contained buttons that are shown; opened, it shows the contents in a popover. Only one folder can be open per slide (`openFolderId` in `mediaItemState`). The popover's in the slide (react-bootstrap's `Overlay` `container`, the slide's element from `mediaItemState`), with the stack (z-index 4), not the page: the timeline frames, their backdrop and their tab (5, in the slide too) go over it when they're opened with a folder open. In a portal on the page it was over the whole slide, frames and all.
- The preview renders the folder's real buttons inside `ActionButtonFolderContext` with `iconOnly`, which makes `ActionButtonBase` render only its icon. So the preview follows each button's own logic: a button that hides itself (e.g. subtitles without captions, fullscreen where it's unsupported) is left out, and the icon shows the button's current state and any icon chosen in its settings. Every button is rendered and CSS (`:nth-child`) hides all but the first 4, because only the DOM shows which ones rendered anything. The rest wait, unseen, in the middle of the folder.
- Opening and closing a folder moves each button's icon between its place in the preview and in the open folder (`animateFolderIcons` in `ActionButtonStack/folderIconAnimation.ts`, using the Web Animations API). Icons beyond the first 4 grow out of and shrink into the middle of the folder. The preview stays mounted, unseen, while the folder is open so there's always something to measure, and the open folder stays until its icons are back in the preview.
  - Opening starts in Popper's `onFirstUpdate`: before then the popover hasn't been positioned yet, so measuring it would give the wrong target.
  - ⚠️ Only the open folder's icons move, in both directions. The preview is inside the stack's scrolling `.stack`, so moving its icons would make the stack scrollable while they crossed it (Firefox shows a scrollbar). This is also why it isn't a Framer Motion `layoutId` animation, which always moves whichever copy is newly mounted: on close, that's the preview.
  - ⚠️ While the icons move, the popover gets `.icons-animating`, which turns off its `overflow: auto` and the overflow indicators' `mask-image`. Either would clip icons that are still outside it.
  - The popover has no fade transition (`transition={false}`), so react-bootstrap's `onEntering`/`onExited` don't fire. The popover element comes from `onFirstUpdate` instead.
  - While the folder is open, its button shows an arrow instead of the preview. The arrow fades in after a short delay, once the icons are on their way out, and fades out as soon as the folder starts closing so it's gone by the time they're back.
  - Opening the scene info panel closes the folder the same animated way (each folder watches `globalState.sceneInfoOpen`), including when the `show-scene-info` button is in that folder.
  - Closing it any other way (scrolled off screen, another folder opened) closes it at once, without animating.
  - Where the user prefers reduced motion (`prefers-reduced-motion: reduce`), nothing animates: the icons go straight to their place and the arrow appears and disappears without fading.
- **While the slide's timeline frames are open, a press on any button closes them** and never reaches the button: the stack catches it in the capture phase and calls `timelineFrames.close()`. ⚠️ Their backdrop covers the stack above the control bar, but stops at the bar to leave the progress bar pressable, and the stack's lower buttons sit beside the progress bar, outside it. The progress bar can't be lifted over a longer backdrop either: it's inside the CRT effect's stacking context, and the backdrop's frame is outside it.
- ⚠️ Since previewed buttons are mounted, their hooks run for the preview as well as the open folder. Effects that subscribe to something (e.g. player events) must clean up after themselves.

## Config Shape & Persistence

```ts
// tvConfig.actionButtonStackConfig: ActionButtonStackConfig[]
{ id: "1", type: "button", buttonType: "ui-visibility", pinned: true }
{ id: "12", type: "folder", pinned: false, contents: [ /* ActionButtonConfig[] */ ] }
```

- Defaults live in `defaults.actionButtonStackConfig` in `src/config/tvConfig.ts` — add new buttons here if they should ship enabled.
- Every button and folder needs a **unique `id`** — used as the React key and to match edits in the settings UI. New ones get `generateConfigId()` (`src/base/config-ids.ts`).
- Persists through tvConfig's hybrid storage (see [state & config](state-and-config.md)); a legacy migration renames the old `actionButtonsConfig` key.

## Settings Integration

- `ActionButtonSettings` (`src/features/action-buttons/ActionButtonSettings/`, in the settings panel's UI section) edits the stack with a `ConfigList`, the settings panel's styled wrapper around `DraggableList`. Rows are `ConfigListItem`s and the add buttons are `AddConfigItemButton`s (`src/shared/components/ConfigList/`). The [channel](channels.md) list uses the same list and rows. ⚠️ The editor displays the list **reversed** (bottom-of-stack first) with pinned buttons last, and reverses back on save. Dragging a pinned button above an unpinned one **unpins it** automatically. Dragging reorders only the list on screen: the new order is saved once, when the item's let go (`DraggableList`), rather than writing every order it passes through to Stash.
- Adding a button: `createNewActionButtonConfig(definition, stackConfig)` creates the initial config, with the options its definition gives new buttons (`newButtonOptions`), e.g. `quick-tag`'s empty `tagId`. `create-marker`'s first button adds markers without defaults, and any after it starts with them switched on. If the definition has a `components.settings` form, an `ActionButtonSettingsModal` opens first. It's built on the shared `ConfigItemModal` (`src/shared/components/ConfigItemModal/`), which owns the Formik form (`yupFormikValidate(schema)`, cast on save) and the Cancel / Add|Save footer; otherwise the button is added immediately.
- Editing a button's options re-opens the same modal with its saved config (the pen button, "Edit button settings", only appears for definitions with a `settings` component). Saving replaces the button where it is, at the top level or inside a folder. The modal reads "Add …"/"Add" when adding and "Edit …"/"Save" when editing; `ActionButtonSettings` tells it which by whether the button is already in the stack (new configs already have an id, so the id can't tell).
- Buttons can be moved into/out of folders and pinned/unpinned via inline controls; folders can be created empty and deleted.
- A definition can say its button can't be deleted (`isDeletable: false`) or put in a folder (`canBeInFolder: false`), for one that must stay reachable: `settings` can't be either, and `ui-visibility` can't be put in a folder. Only top-level items can be pinned.

## Button info

A button can explain what isn't obvious about it, like what holding it does or when it's hidden, with an `info` on its definition: text, or a component given the button's config for info that depends on its settings (e.g. `rotate`'s says which way a tap turns what). The settings list shows an ⓘ (`InfoButton`, `src/shared/components/InfoButton/`) beside the button's other controls, which shows the info in a popover when pressed and closes on a press anywhere else. Pressed rather than hovered, so it works on touch screens, where most of these buttons are used.

- Give a button `info` when using it takes something that can't be seen (a hold, a tap that changes with its state), or it's sometimes hidden. Leave it off buttons that do just what their title says.
- ⚠️ A button whose behaviour changes must have its `info` changed with it: it's the only place in the app that says how the button is used.

## Icons (`icons/index.tsx`)

- `actionButtonIcons` maps icon ids to `{ states: {active, inactive}, category }`.
- `category` (`"general" | "tag" | "marker" | "main"`) controls which icons a button's settings form offers in its `IconSelect` (e.g. quick-tag offers tag + general icons).
- Buttons with an `iconId` config field (e.g. quick-tag, create-marker) let the user pick their icon. `ActionButtonIcon` resolution order: config's `iconId` from the registry → the definition's `icon` (function component → FontAwesome definition → bootstrap icon → per-state record).
- Icons inside an action button (`.ActionButton .ActionButtonIcon`) get a drop shadow that keeps them legible over video (in `globals.scss`, shared with the jump and hold lists through `.video-overlay-shadow`). This covers the stack's buttons and folder previews (whose `.icon-only` root is an `.ActionButton` too) but not the settings UI. It reads `--shadow-offset`, `--shadow-blur` and `--shadow-layer-opacity`, with defaults sized for a full-size button. Set them on an ancestor to scale the shadow for smaller icons (folder previews do this), or on the icon itself to adjust one icon's weight (the per-icon opacity tweaks for lighter icons like `fa-repeat`).

## Adding a New Button (Checklist)

1. Create `buttons/<Name>ActionButton.tsx`: the component (rendering `ActionButtonBase`) + `buttonDefinition`
2. Write the `configSchema` extending `sharedActionButtonSchema`
3. Register in `allButtonDefinition` (`buttons/index.tsx`)
4. If it has options beyond the defaults: add a `components.settings` Formik form, and `newButtonOptions` giving what a new button starts with
5. If the user should choose its icon: add an `iconId` field to the schema, add icons to the registry, add an `IconSelect` to the settings form
6. Optionally add it to the default stack in `tvConfig.ts`, and set `isRepeatable` if multiple instances make sense
7. If anything about using it isn't obvious (a hold, when it's hidden), add an `info` (see [Button info](#button-info))
