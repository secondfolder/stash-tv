# Jump and skim menu (2026-12-21)

Choosing how far to jump, or how fast to skim, without leaving the video: a press-and-hold pie menu on phones and with
a mouse, and lists shown while holding Shift (or an arrow key) on a keyboard. A gamepad gets both: the pie on its right
stick, the lists on a held button. It replaces today's hold-to-seek gesture.
The design was worked out in mockups: [Jump & skim menu mockups](https://claude.ai/artifact/4hqt88Vc6vvkjEjqg6fN93)
(the phone: `#play-Main`, the keyboard: `#play-Keyboard`, frozen states: `#artboard-States`). Where this plan and the
mockups disagree, this plan wins; say so in the deviations section if implementation changes either.

Commits on a feature branch, each after `yarn typecheck`, commitlint and the relevant tests pass (see
[testing](../testing.md) § "Running only what's relevant"), then the full suite once at the end.

## What's offered

Both the pie and the lists offer the same options, worked out from the video's duration and what's playing.

**Jumps**, from biggest to smallest (pure: `jumpOptions(duration, { frameRate, markers })` in a new
`src/helpers/jump-options.ts`):

- **Fixed:** 5s, plus the largest two of 10s, 30s and 1m that are at most a quarter of the video.
- **Percentages:** those of 20%, 10%, 5% and 1% of the video that come to more than 1.5 times the largest fixed jump.
  So a 40s video gets none and a 10h one gets all four.
- **One frame**, using the scene's frame rate (`scene.files[0]?.frame_rate`; 30 if it's missing). Jumping a frame
  pauses the video, as stepping frame by frame only makes sense paused.
- **Marker**: to the next marker forwards, or the previous one backwards (the start or end of the video if there's
  none that way). ⚠️ **Only while a scene is playing and it has markers** (`entityType === "scene"` and
  `scene.scene_markers.length`). Never for a scene with none, and never in a marker channel, where each slide is
  already a marker.

Labels have no + or − (the side of the pie, or the arrow pressed, says which way): `20%`, `1m`, `30s`, `5s`, `1f` in
the pie and `1 frame` in the list, the marker as Bootstrap's `GeoAltFill` icon.

**Skim rates**: 1.5x, 2x, 4x, 10x and 30x, each only if the video lasts at least 2 seconds at that rate (`skimRates()`
in the same file). 30x is the fastest. They go through `useSeeking()` as today's holds do: above 5x the video's paused
and its time moved every 100ms (`isPlayedSpeed()`), so 10x and 30x need nothing new.

**Taps don't change**: a tap on the left or right third still skips by `getSkipTime()`'s amount (a share of the video,
snapping to a nearby marker), and the middle still plays/pauses. Nor does tapping ← or →.

**Preview-only scenes** are treated like any other short video: the menu and lists offer the jumps and rates for the
preview's own duration. Taps on the left or right and tapping ← or → still step between its segments, as
`getSkipTime()` does today.

**Jumping** goes through the same code as a tap's skip, so a jump stops at a loop's start or end, moves to the next
slide past the end and the previous one before the start, exactly as `seekForwards()`/`seekBackwards()` do. Refactor
them in `MediaSlide` into one `jump(seconds, direction)` (and `jumpToMarker(direction)`) that the taps call with
`getSkipTime()`'s amount, and the menu and lists with theirs. Not a copy of their end-of-video and loop handling.

## 1. The pie menu (`feat:`)

`src/components/JumpMenu/` draws it (SVG, colocated SCSS); `useGestureControls()` drives it.

### Opening and closing

- **Hold 250ms** (`holdDelay`, unchanged) on the video, anywhere on it, with touch, a pen or the primary mouse button:
  the pie opens, centred exactly where the press started. Not clamped to the screen: near an edge, part of it is off
  screen, and the user holds nearer the middle to reach those options. (An earlier offset that moved it on screen was
  dropped: it showed options that the finger could never reach.)
- The hold no longer seeks by itself, from any third: today's hold-to-rewind/pause/1.5x and the drag-sets-the-speed
  `holdSpeed()` go. A tap is still a tap.
- **Letting go** over a jump jumps (and the menu stays open, below). Anywhere else (the centre, nothing, past the outer
  ring) closes it, leaving the video as it is: if it was skimming, it carries on playing at 1x (or paused, if it was
  paused before the hold, as letting go of a hold restores today).

### Two rings

- **Inner ring: jumps.** Right half forwards, left half backwards, top to bottom from biggest to smallest. Releasing on
  one jumps. Hovering one shows the target in the pill (`FeedbackOverlay`), e.g. "Let go to jump 5s → 6:12", or for a
  marker "Next: Kitchen" / "Previous: Intro" ("Start"/"End" if there's no marker that way).
- **Outer ring: skim rates**, both sides (rewinding on the left). Moving onto one skims at its rate straight away, the
  pill showing it ("−4x"). Moving back into the inner ring or the centre plays at 1x; moving past the outer ring pauses.
- **Back over a jump after skimming**: it's highlighted, and the pill says letting go will jump. Releasing there jumps
  from wherever skimming got to.

### Sizes and layout

The pie grows with the number of jumps, so a long video's labels never crowd together (`pieGeometry(jumpCount)`, in a
new `src/helpers/jump-menu-geometry.ts`, with a unit test):

- Each half is split into equal slices from the top (−90°) to the bottom (90°), so the halves meet with no gap. The 1
  frame slice is the same size as the others.
- The label radius starts at 48px and goes up 2px at a time until neighbouring labels are at least 2px apart and the top
  and bottom labels at least 3px from the vertical midline (at most 150px). Label widths are estimated from their
  length and font size, as in the mockup's `geometry()`.
- From it: the inner ring runs from `min(44, label − 14)` to `label + 20`, a 7px gap, then the outer ring 40px deep.
- That comes to 230px across for 4 jumps, 250px for 5, 294px for 7, 318px for 8 and 342px for 9.
- Hit testing (`pieHit(x, y, geometry)`): centre inside `inner − 6`, the inner ring to `innerOuter + 3.5`, the outer
  ring to `outer + 8`, past that "beyond". The slice is the one whose angle range holds the pointer's angle.

### Look

- No backgrounds. The option under the pointer gets an outline the same thickness as the others (1.5px, with a 3.5px
  dark halo) but opaque. The other options in its ring get faint outlines (at most 30% opaque), lit by a second
  flashlight that fades to nothing 75px from the pointer.
- The whole pie fades with distance from the pointer (a `mask-image: radial-gradient` centred on it: radius 70px,
  fading to 15%), so what's near the finger reads and the rest stays out of the way.
- Once the pointer has moved to one side, the other side hides.
- Nothing in it is ever fully opaque: everything is capped at 90%.
- Colours and type from Stash TV's own: text `#f5f8fa`, the system font, the dark halo for legibility over video.

### The menu left open

- After a jump the menu stays open, **resting**: only the jumps, at half opacity, and an X in the centre. Tapping a jump
  jumps again, with no flash. Tapping the X, or anywhere outside the inner ring, closes it.
- **Pressing a jump and holding 250ms** (the same delay as opening it) brings back the full view: the outer ring and
  only the pressed side, so the user can drag out to skim. Moving into the outer ring brings it back at once. A tap
  before that just jumps.
- It closes when the slide stops being current, a thumbnail panel opens, or the feed scrolls.

### Gesture details to keep

Everything in [video player](../video-player.md) § "Gestures" about presses still holds: only the primary button,
context menus and lost pointer capture end a press, `pointercancel` on iOS, scrolling in the first 250ms cancels a tap,
a press belongs to its slide, and the thumbnail panel takes presses while it's open. Also:

- **Where the pie is drawn**: in page coordinates where the press started, over the player, not scaled by the video's
  zoom or rotation. With the viewport rotated, `useViewportRotate()` already remaps pointer positions; check the pie's
  hit testing gets the turned positions (a test with the viewport turned).
- **Vertical drags**: once the pie's open, a drag up or down is the pie's, not the feed's (`preventScroll` already
  applies once the drag has started).
- With a mouse the menu follows the pointer as it moves (the flashlight), as with touch.

## 2. The keyboard lists (`feat:`)

`src/components/JumpList/` draws a list in the middle of the video (no background, rows fading with distance from the
selected one, as the flashlight does in the pie: 100%, 55%, 40%, 30%, 22%, capped at 90% overall).

### Shift: the jump list

- **Holding Shift** shows the jumps, **smallest first** (marker, 1 frame, 5s, the longer fixed jumps, then the
  percentages), with 5s selected. ↑/↓ choose; ← or → jumps that far back or forwards, and can be pressed again. Letting
  go of Shift hides it.
- The selected row is bold, and only it has arrows (← and → either side of its label, 12px from it whatever its
  width). An arrow is bold only while its key is held.
- The selected marker row also names where ← and → go ("Intro", "Kitchen", or "Start"/"End"), 12px beyond each arrow,
  and the pill names the marker jumped to.

### Shift + Ctrl (⇧⌥ on a Mac): the skim list

- Shows the rates, 1.5x first, selected. ← or → skims that way at the selected rate while held. Letting go of Ctrl (⌥)
  goes back to the jump list (Shift's still held); letting go of Shift hides it.
- **The second key differs by platform**, as the change channel keys do (`isMac` in `definitions.ts`), since each one's
  taken somewhere:
  - **Windows and Linux: Ctrl.** Left Alt + Shift switches the keyboard layout on Windows when there's more than one,
    and on some Linux desktops, and Alt + ← is the browser's Back.
  - **Mac: ⌥.** ⚠️ macOS takes ⌃ + arrows (switching Spaces, Mission Control, App Exposé), and ⇧⌃ + arrows too, both on
    by default, so the page would never see them. ⌥ + ← isn't Back on a Mac.

### Holding ← or →

- **Holding ← or → alone** still seeks at 2x after `keyHoldDelay` (300ms), and a tap still skips, as today.
- **↑/↓ while it's held** show the speed list: **1x**, 1.5x, 2x, 4x, 10x, 30x (1x only here, to go back to normal
  speed while holding; in the skim list it would do nothing that letting go doesn't). ↑ is slower, ↓ faster,
  and each press skims at the new rate straight away. This replaces today's `toDiscreteSeekSpeed()` steps and the "one
  faster per repeat" for the keys.
- **↑/↓ before the hold has started skimming** work too, as if it had started at 2x: ↑ goes to 1.5x, ↓ to 4x.
- In this list only the held side's arrow shows, bold, as the video is already skimming that way.
- **Switching to the other arrow** while the list is open reverses the skim at the same rate, and the list stays:
  pressing it before letting go of the first, or within 250ms after.
- Letting go ends it: normal playback, list hidden.

### Bindings

- New actions in `SHORTCUT_ACTIONS`, group "Playback":
  - `jump-list`, default `Shift`.
  - `skim-list`, `heldWith: ["jump-list"]`, default `Ctrl`, or `Alt` on a Mac. So it follows the jump list's key if
    that's changed, and works the same way from a gamepad.
- **While a list's open** `useShortcutSeeking()` takes `previous`/`next` to choose and the seek actions to use the
  selected row, whatever the user has bound to them, as the feed's thumbnails do while they're showing. `VideoScroller`'s
  next/previous has to stand aside then: it checks for itself, as `handled()` doesn't stop it (see
  [keyboard shortcuts](../keyboard-shortcuts.md) § "Where shortcuts live"). Which list is open goes in `globalState`.
- **`seek-faster` and `seek-slower` swap default keys**: today ↑ is faster, but ↑ moves up the speed list, to a slower
  rate. So `seek-slower` becomes ↑ and `seek-faster` ↓. Check what someone who's changed only one of them is left with.
- ⚠️ **A modifier held on its own isn't a combo today** ([keyboard shortcuts](../keyboard-shortcuts.md) § "Key
  combos"). This needs a binding that's a held key, matched on its press and release, with no other key:
  - `comboFromEvent()` gives a combo for a modifier's own keydown, and the tracker matches it only for actions that
    allow a lone modifier, so Shift never starts a sequence or breaks `Shift+d`.
  - The keys pressed while a list's open arrive as `Shift+ArrowUp` etc., so the four actions above are matched with the
    list's own modifiers taken off. Only those four, and only while a list's open.
  - `heldWith` a modifier is a modifier prefix, not a chord. Check `shortcutPatterns()` handles that, and that
    `findClashingBindings()` reports something else bound to `Shift+ArrowUp`.
  - The settings' recorder has to be able to record a lone modifier (on its release, as the other keys of a combo
    might still come).
  - Letting go of Shift ends the list even if an arrow's still down, and so does the window losing focus.
- **Help text** (`HELP_ENTRIES` in `KeyboardShortcutsInfo/help-text.ts`): rows for the jump list, the skim list and the
  speed list while holding an arrow, with the user's keys.

## 3. Gamepads (`feat:`)

### The lists on a held button

Holding the `jump-list` button shows the jump list, and holding the `skim-list` button as well shows the skim list. The
controls for the previous and next media choose, and those for seeking use the selected row (see [Bindings](#bindings)),
so this works with any mapping that has them.

|                          | Standard                 | Sticks                        |
| ------------------------ | ------------------------ | ----------------------------- |
| Jump list (hold)         | LB                       | LT                            |
| Skim list (hold as well) | RB                       | RT                            |
| Choose                   | D-pad ↑ / ↓              | Left stick ↑ / ↓              |
| Use                      | D-pad ← / → (or LT / RT) | Left stick ← / → (or LB / RB) |

- **Standard: mute moves from LB to RB**, which does the skim list instead while LB's held. RB's looping goes, but
  nothing's lost: Y already does it.
- **Standard: the d-pad's `seek-faster` and `seek-slower` swap**, as the keyboard's do.
- **Sticks: only additions**, as its triggers do nothing today.
- **A stick direction bound to seeking** (Sticks' left stick ← / →) uses the row while a list's open, rather than seeking
  at a speed set by how far it's pushed: pressed past 0.5 and released within 0.3, as a stick direction used as a button.
- **Holding a seek control and pressing the speed up/slow down ones** shows the speed list, as on the keyboard, with no
  more code: they're the same actions. Analog seeking is unchanged.

### The pie on the right stick

The right stick does nothing in either preset, so both get it.

- **Pushing the stick** opens the pie in the middle of the player. Its angle picks the slice, and how far it's pushed the
  ring: part way the inner one (jumps), nearly all the way the outer one (skimming straight away). Start at 0.3 and 0.9,
  with some give between opening and closing each, and tune them on a real controller.
- The flashlight is where the pointer would be, that far out at that angle.
- **Letting go on a jump jumps.** ⚠️ A stick snaps back through the inner ring and the centre when it's let go, so the
  choice is the last slice it rested on, not whatever it passes on the way back.
- **Letting go after skimming** just ends it. So unlike a finger, a stick can't go back to a jump after skimming. Easing
  back to the inner ring plays at 1x. Nothing's past the outer ring, so there's no pausing.
- **After a jump the pie rests** for about 2 seconds, like the one left open by a finger. Pushing the stick again picks
  another jump. B (○) closes it, and doesn't also do its own action.
- **Reading it**: `readGamepad()` sends the stick's position when it changes, as a new kind of the `window` event beside
  `analog-seek`, and the middle when the gamepad's gone. Working out the slice, ring and resting choice is a pure
  function, `stickPie()`, beside `pieHit()`.

### A stick as a whole

Today a stick is four directions and a press, each with its own action. The pie needs the stick as one control.

- `GamepadBindings` gets `sticks: Partial<Record<"left-stick" | "right-stick", StickAction | null>>`. A stick in it is
  used **as a whole**; one that isn't has its directions **separate**, as now. `StickAction` is just `"jump-menu"` for
  now, and `null` is a whole stick that does nothing.
- Pressing the stick (L3/R3) is a button of its own either way.
- A whole stick's directions keep their bindings but do nothing, so switching back brings them back.
- ⚠️ A saved custom mapping has no `sticks`, so it's read as none. `resolveGamepadBindings()`, `withControlAction()` and
  `withAnalogAction()` each build a new `{ buttons, analog }`, so all three have to carry `sticks` over.

**In the settings** (Settings → Game Controller, with Custom chosen), each stick's group starts with a button group
(`ChoiceButtons`), which switches it between:

- **Each direction**: a row for each of ↑ ↓ ← →, as now.
- **Whole stick**: one row, "Stick", with a dropdown of what a whole stick can do: "Jump and skim menu" or "Nothing".
  Switching to it starts with the menu.

The row for pressing the stick stays under both. The dropdowns also offer the skim list, though it's a `heldWith` action:
they leave out only speeding up and slowing down.

`GamepadDiagram` gives a whole stick one label ("Jump menu") with its line to the ring, and the ring lights up as one, for
hovering, clicking and pushing it. Its middle's still the press. Add a story for it.

### Moving people over

Moving mute changes what someone's thumbs know, so it needs a tvConfig migration (see [gamepad](../gamepad.md) §
"Changing a preset"). `keepOldPreset()` moves anyone who's used a gamepad with Standard onto a custom mapping of its old
bindings, plus the pie on the right stick, which did nothing before. They get the lists by choosing Standard again.
Someone already on a custom mapping isn't changed: they can add either in the settings.

## Docs and tests

- [video player](../video-player.md) § "Gestures": rewrite the hold (it opens the pie), describe the rings, the resting
  menu, what letting go does, sizes and hit areas, and the marker rule. Remove `holdSpeed()`. Arrow keys: the speed list
  and switching direction.
- [keyboard shortcuts](../keyboard-shortcuts.md): lone-modifier bindings (§ "Key combos", § "Held keys", recording),
  the new actions (§ "Where shortcuts live"), the help rows.
- [gamepad](../gamepad.md): the presets' table, whole sticks (§ "Controls", § "Bindings", § "Reading the gamepad"), the
  pie and the lists, and the settings and diagram.
- [state & config](../state-and-config.md): the migration, if it lists them.
- `AGENTS.md`: the **Gestures** line under Notable Features, and `useSeeking()` in Key Hooks if its users change.
- Unit (`test/unit/helpers/`): `jumpOptions()` and `skimRates()` for each length (40s, 2min, 20min, 1h, 4h, 10h), with
  and without markers, for a scene and for a marker; `pieGeometry()`'s spacing guarantees for 4 to 9 jumps;
  `pieHit()`'s zones and slices; `stickPie()`, above all a stick snapping back from a jump and from skimming; the
  key-combo changes in `keyboard-shortcuts.test.ts`, with both platforms' defaults. In `gamepad.test.ts`, whole sticks,
  and old mappings without `sticks`. In `gamepad-presets.test.ts`, the new presets, written out by hand, and the
  migration. Update `seek-speed.test.ts` for what's removed.
- E2E: update `gesture-controls*.test.ts` (a hold opens the pie, no longer seeks) and `keyboard-seeking.test.ts`; a new
  `jump-menu.test.ts` for the pie (jump, resting menu, press-and-hold back to the full view, skimming, back over a jump,
  letting go elsewhere, the marker jump hidden for a scene without markers and in a marker channel, touch and mouse) and
  `jump-list.test.ts` for the lists. In `gamepad.test.ts`, both from a gamepad, and the settings' switch between each
  direction and the whole stick.
- Every test of documented behaviour cites its doc (`@see docs/video-player.md § "Gestures"`).

## Decided

- **The pie on narrow phones**: 342px across for 9 jumps (videos over about 4h) on a 390px-wide phone means a hold has
  to start within about 25px of the middle to reach both outer rings. Accepted as it is.
- **Preview-only scenes**: like any other short video (above).
- **No setting** to keep today's hold-to-seek: the pie replaces it.
- **The skim list's keys**: Shift + Ctrl, except on a Mac, where macOS takes it with the arrows, so ⇧⌥ there.
- **Gamepads get both** the pie (right stick) and the lists (a held button), with mute moved to make room in Standard.
- **A stick is set up** either direction by direction or as a whole, switched at the top of its group in the settings.

## Deviations

2026-12-26, Claude:

- **Which menu or list is open** is in a small store of its own (`src/store/jumpMenuState.ts`), not `globalState`: it
  changes with every move of the pointer.
- **Jumping** is a hook, `useJumps()`, rather than functions in `MediaSlide`, and what the pie does is `useJumpMenu()`,
  shared by the pointer and the stick.
- **The feedback overlay shows every speed as a rate** ("−4x"), where rewinding or skipping used to be shown as seconds
  a second ("4s"). This includes a gamepad's analog seeking.
- **A finger can go back to a jump after skimming**, as planned, but it's the "Let go to jump" message that says so; the
  video plays at 1x meanwhile.
- **The paused video's big play button** lets presses through to the video, or a hold in the middle of a paused video
  couldn't open the menu. It's hidden while the menu or a list is open.
- **Any other key closes the jump and skim lists**, as Shift then turns out to have been held for that key.
- **Tests:** the pie's and the lists' E2E tests are in `gesture-controls.test.ts` and `keyboard-seeking.test.ts` rather
  than files of their own. The E2E videos are 12s long, so the jumps and rates only longer ones have are covered by
  unit tests.
- **The menu's dark halo** became the action buttons' soft shadow, as the user asked for after trying it.
- **Up is more and down less everywhere**, as the user decided after trying it: the lists have the biggest jump or
  fastest rate at the top, as does the menu's outer ring (its inner one already did). So `seek-faster` stays ↑ and
  `seek-slower` ↓, on the keyboard and the d-pad, and their keys need no migration.
- **An icon in the menu's middle** for the option pointed at (skip, or rewind or fast forward over a rate), and a smaller
  percent sign, both added as the user asked after trying it.
- **Holding the video opens a list instead of the pie**, as the user found every option being there twice too noisy:
  speeds from 1x where it's held, with skip back and forward buttons the other way changing them to
  jumps that way. The pie's kept behind a
  developer option (`holdMenu`). See `docs/video-player.md` § "The hold list".
- **Rates go as fast as the video's length needs**, not up to 30x: the fastest goes through it in around 5 seconds, as
  the user asked after trying it.
- **A gamepad's stick has no menu for rates**: right plays and left rewinds, faster the higher up it points. It only works
  the pie with that developer option. A stick or the d-pad can be used as a whole for this or for jumping, which shows the
  jump list. See `docs/gamepad.md` § "Sticks and the d-pad as a whole".
- **A stick or trigger that seeks by how far it's pushed uses the video's own rates** rather than a curve of its own, as
  the user asked, so every way of skimming offers the same speeds.
