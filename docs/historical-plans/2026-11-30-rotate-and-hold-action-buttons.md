# Rotate button, hold menus and button info (2026-11-30)

Three commits on `feat/rotate-and-hold-buttons` (worktree `../stash-tv-rotate`), each after typecheck, commitlint and the
relevant tests pass, then merged into `main`.

## 1. The rotate button (`feat:`)

**Rename "force landscape" to viewport rotation.** Rotating an already landscape screen makes it portrait, so the name
was wrong half the time.

- `tvConfig.forceLandscape: boolean` → `viewportRotation: 0 | 90 | 180 | 270` (degrees clockwise the page is turned).
  Still device specific (localStorage). Migration (v6): `forceLandscape: true` → `270` (the old turn, 90°
  anticlockwise).
- Button `force-landscape` → `rotate` (`RotateActionButton.tsx`), migrated in the stack config. Shortcut action
  `toggle-landscape` → `toggle-viewport-rotation`, migrated in `keyboardShortcuts` and a custom `gamepadMapping`.
- `useViewportRotate(rotation)` handles all four turns: the transform, pointer/touch remapping,
  `getBoundingClientRect`, and swapping width and height only when turned sideways (90/270). Classes on `<html>`:
  `viewport-rotated` (any turn) and `viewport-sideways` (90/270), replacing `force-landscape`. Safe insets follow each
  turn. Arrow keys turn with the screen for each turn.
- Titles: inactive "Rotate to <the orientation opposite the screen's>", active "Rotate back to <the screen's own
  orientation>" (180° says "Rotate upside down").

**Its settings** (`components.settings` form):

- *What it rotates*: the whole screen (default) or just the video.
- *Direction*: anticlockwise (default, as before) or clockwise.
- *Each tap*: toggles between turned 90° and back (default), or keeps turning another 90°.

**Video rotation:** per slide (`mediaItemState.videoRotation`), since a sideways video is a property of that video.
The video's box is swapped to the player's height × width when sideways, so it fits once turned, and zoom works out its
levels from the turned video's size. Gestures map a press back through the turn.

**Hold menu** (`holdForSidePanel`, like zoom): two rows, *Screen* and *Video*, each with an anticlockwise and a
clockwise button either side of a small icon turned to the current angle, so each tap shows its effect while the panel
stays open. It closes only on a tap outside it.

## 2. Tap and hold for channel, volume and playback rate (`feat:`)

- **change-channel**: a tap switches to the next channel (`useChannelStepping`), a hold opens the list. Drop its
  `cycle` setting.
- **volume**: a tap toggles mute, a hold opens the slider (not on iOS, which can't set a video's volume). Drop its
  `fullControl` setting and settings form.
- **playback-rate**: a tap steps to the next speed (wrapping), showing it in the `FeedbackOverlay`; a hold opens the
  list of speeds.

## 3. Info about buttons in the settings (`feat:`)

- An optional `info` on a button definition: text explaining what isn't obvious about it (hold menus, what a tap
  does). The action button list in the settings shows an ⓘ button beside the edit/delete buttons for buttons with one;
  pressing it shows the info in a tooltip (popover), closing on a press elsewhere.
- Given to: zoom, rotate, change-channel, volume, playback-rate, o-counter, create-marker (with defaults),
  start/end position, timeline-frames, and any other with behaviour that isn't obvious.

## Docs and tests

- `docs/action-buttons.md` (per-button behaviour, `holdForSidePanel` users, the info), `docs/video-player.md`
  (video rotation), `docs/state-and-config.md`, `docs/keyboard-shortcuts.md`, `docs/gamepad.md`, `AGENTS.md`
  (`html.force-landscape` gotcha, hooks list), README.
- Unit tests for each changed button, the migration, key turning for each rotation, the rotation maths; E2E for the
  rotated viewport and the rotate menu staying open.

## Deviations (recorded during implementation, 2026-11-30, Claude)

- **Step 1:** the settings form's choices use a new shared `ChoiceButtons` (extracted from the scene info panel's
  field options dialog) rather than selects. The rotate button's title in the settings list is "Rotate screen" /
  "Rotate video", as the list can't know how anything's turned. The hold panel shows how far each is turned as text
  ("90° clockwise") rather than a turned icon: the panel is itself on the turned page, so an icon turned with it would
  read as turned twice. (Post-implementation, 2026-11-30, Claude: that text was then removed at the user's request,
  leaving just the names and buttons.)
- **Step 2:** unmuting goes back to the volume it was muted at (`toggleMute()`, `globalState.volumeBeforeMute`) rather
  than to full volume, since the slider is now always a hold away; the `m` shortcut shares it. Saved `cycle` and
  `fullControl` settings aren't migrated away: they're ignored.
- **Step 3:** `info` went to zoom, rotate, change-channel, volume, playback-rate, o-counter, rate-scene, quick-tag,
  create-marker, start/end position, timeline-frames, subtitles, fullscreen and picture-in-picture.
