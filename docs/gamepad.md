# Gamepad

How a gamepad (game controller) controls Stash TV: what its controls are, how they're mapped to shortcut actions, how it's read, and the settings for choosing what each control does.

A gamepad does the same **shortcut actions** as the keyboard (see [keyboard shortcuts](keyboard-shortcuts.md)): every action in `SHORTCUT_ACTIONS` (`src/helpers/shortcut-actions/actions.ts`) but rating (see [Rating](#rating)) and the keys for choosing from the jump and skim lists (its previous and next controls do that) can be given to a control, and the listeners handling them don't know which was used. A new shortcut action is automatically available to gamepads.

## Controls

`src/helpers/gamepad/controls.ts` lists the controls of the browser's [standard gamepad mapping](https://w3c.github.io/gamepad/#remapping):
- the buttons: face buttons (south, east, west, north), shoulders (LB, RB) and triggers (LT, RT), the d-pad, the stick presses (L3, R3), and the menu buttons (select, start, home, touchpad)
- each stick's four **directions** (`left-stick-up`…), so a stick can be used as four more buttons, or [as a whole](#sticks-and-the-d-pad-as-a-whole)

Every control can be pressed (given actions). The **stick directions and triggers** can also be read for how far they're pushed or pressed (`isAnalogControl()`), for seeking (see [Analog seeking](#analog-seeking)).

Controls are named as the controller names them: Xbox's (A, B, X, Y, LB…) or PlayStation's (✕, ○, □, △, L1…). Which is decided by the name the browser gives the controller (`controllerLayout()`): Sony's (its vendor ID `054c`, or "DualSense"/"DualShock"/"PlayStation") are PlayStation's, anything else Xbox's.

## Bindings

What the controls do is a `GamepadBindings` (`src/helpers/gamepad/bindings.ts`):
- `buttons`: each control's actions
- `analog`: the stick directions and triggers read as how far they're pushed or pressed, seeking forwards or backwards (`analog-seek-forwards`/`analog-seek-backwards`). A control is one or the other (`withControlAction()`/`withAnalogAction()`), and a control seeking is never pressed. Each direction of a stick is its own control, so ← can seek while → does something else, or both can seek the same way.
- `groups`: the sticks used as a whole, or the d-pad, and what for (see [Sticks and the d-pad as a whole](#sticks-and-the-d-pad-as-a-whole))

**Held with.** On a keyboard, speed up and slow down are ↑ and ↓ pressed while holding a seek key (`heldWith`, see [keyboard shortcuts](keyboard-shortcuts.md) § "Held keys"). A gamepad does the same:
- A control has at most one plain action and at most one `heldWith` action (`controlActions()`).
- Pressed while a control for one of the `heldWith` action's actions is held, it does that. Otherwise it does its plain action (`resolveControlPress()`).
- So the standard preset's d-pad ↑ is "previous media", but "speed up" while d-pad ← or → (or a trigger) is held, just as on a keyboard.

**The user's choice** is tvConfig's `gamepadMapping`: `{ preset, custom }`.
- `preset` is one of the presets or `"custom"`.
- `custom` is the user's own bindings. It's kept when they go back to a preset, so it's still there if they return.
- `resolveGamepadBindings()` gives the bindings to use, leaving out any action or control the app doesn't have. The mapping syncs through Stash's config like the keyboard's, so it may have been saved by another version.

### Sticks and the d-pad as a whole

A stick or the d-pad is either four directions, each for something of its own, or one control used **as a whole** (`GamepadBindings.groups`). A stick's press (L3/R3) is a button of its own either way.
- One in `groups` is used as a whole, for a `GroupAction` or nothing (`null`). One that isn't in it is separate directions, as is every one in a mapping saved before there were any.
- Its directions' actions stay in the mapping but do nothing (`wholeGroupAction()`), so switching back in the settings brings them back.
- **`"playback-rate"`** plays or rewinds, at a rate chosen by [a stick's angle](#playback-rates-with-a-stick). The d-pad has no angle, so its buttons do what the arrow keys do on a keyboard: ← or → held plays or rewinds at 2x (a tap skips), and ↑ and ↓ while it's held choose the rate from a list (see [video player](video-player.md) § "The jump and skim lists").
- **`"jump"`** works [the jump list](#jumping-with-a-stick-or-the-d-pad), the same for either.
- **`"next-previous"`** goes to the next media when it's pushed down and the previous one when it's pushed up, once each time. Sideways does nothing.

### Presets

`src/helpers/gamepad/presets.ts`. Both share the face and menu buttons:
- A (✕): play/pause. B (○): scene info. X (□): edit tags. Y (△): looping.
- Select and the touchpad: play/pause. Start: fullscreen.

They differ in the rest:

| | Standard (the default) | Sticks |
|---|---|---|
| D-pad ↑ / ↓ | Previous / next (faster / slower while seeking) | Scene info / subtitles |
| D-pad ← / → | Rewind / fast forward (tap to skip, hold to seek) | Mute / looping |
| LB / RB | Jump list / mute (skim list while LB's held) | Rewind / fast forward |
| LT / RT | Rewind / fast forward | Jump list / skim list (while LT's held) |
| Left stick | — | ↑ / ↓ previous / next, ← / → seeks backwards / forwards, faster the further it's pushed |
| Right stick | Playback rate | Playback rate |

The standard preset keeps most of what gamepads did before they were configurable (the d-pad as the arrow keys, select playing/pausing). The jump list took LB from mute, which took RB from looping, which Y does too.

### Changing a preset

Changing a preset changes what someone's gamepad does under their thumbs, so it's done deliberately:
- `test/unit/helpers/gamepad-presets.test.ts` holds a copy of every preset as released (written out, not a snapshot, which `-u` would quietly rewrite), so changing one fails it until the copy's updated by hand.
- **A change that could upset someone used to the old preset** (an action moved to another control, or taken away) also adds a tvConfig migration step (see [state & config](state-and-config.md) § "Migrations") calling `keepOldPreset(state, presetId, oldBindings)` (`src/helpers/gamepad/preset-changes.ts`) with the preset's old bindings. Anyone who has that preset chosen and has used a gamepad is moved onto a custom mapping of the old bindings, so nothing changes for them; they can choose the preset again to get the new one.
- **A change that only adds** (an action for a control that had none) needs no migration, so everyone gets it.
- Whether someone has used a gamepad is tvConfig's `gamepadUsed`, set by `useGamepad()` once a gamepad has connected (and the config's loaded, so it's saved). A fake one doesn't count. Without it, everyone would be moved, since the default preset is saved along with the rest of their settings, and people who've never used a gamepad would never get an improved preset.
- It syncs through Stash, so the migration runs once for a user, not on each of their devices.

## Reading the gamepad

Browsers don't send events for gamepad input, so gamepads are polled. `useGamepad()` (`src/hooks/`, called once by `App`):
- reads every gamepad once a frame (`requestAnimationFrame`), but only while one's connected
- keeps `gamepadState` (`src/store/`) up to date: whether one's connected, its layout, and the controls held down (which the settings light up)
- remembers in tvConfig's `gamepadUsed` that one's been connected (see [Changing a preset](#changing-a-preset))
- reads the mapping from the store every frame, so a change in the settings applies at once

What changed since the last frame is worked out by `readGamepad()` (`src/helpers/gamepad/reader.ts`), a pure function so it can be tested without a gamepad:
- **Buttons** send their actions as they're pressed and as they're released. A release is sent with the actions its press was, even if what the control does has changed since (a d-pad ↑ pressed as "speed up" releases "speed up").
- **Stick directions** are pressed once pushed past 0.5 and released once back within 0.3, so one held near the threshold doesn't flicker. A direction is only pressed if it's the way the stick is mostly pushed, so a diagonal can't press two. It isn't pressed while another direction of the same stick is seeking either.
- **Controls bound to seeking** (stick directions, and triggers by their `value`) are read for how far they're pushed or pressed, 0 within the deadzone (0.2, `analogDeadzone` in `seek-speed.ts`). The one pushed furthest seeks: its amount (negative to seek backwards) is sent whenever it changes by more than 0.02, and 0 once none is. A stick direction isn't read while another direction of the same stick is held as a button, so pushing up for the previous media doesn't seek a little too.
- **Sticks for playback rates** are sent as where they're pushed to (`onStick()`) as they move by more than 0.02, and as 0, 0 once back in the deadzone. A stick or d-pad for jumping is sent as the way it's pressed (`onJumpDirection()`).
- **While the hold list's or jump menu's open, or the jump or skim list's been left or kept open**, B (○) closes it (`onCloseMenu()`) instead of doing its own action.
- **A gamepad that's gone** has everything it held released, so a seek can't carry on forever.
- Each gamepad's state is kept apart, so two gamepads don't interfere.

The actions are sent as a `window` event (`GAMEPAD_ACTION_EVENT`, `src/helpers/shortcut-actions/input.ts`), which `onShortcut()` hands to its listeners as it does key presses (see [keyboard shortcuts](keyboard-shortcuts.md) § "Where shortcuts live"). Nothing is pressed while a shortcut's keys are being typed into the settings, as for the keyboard.

There's no turning for the viewport rotation: a gamepad doesn't turn with the screen, so d-pad ↑ is always the previous media. (When the d-pad sent arrow keys, it was turned so that the keyboard's own turning cancelled it out.)

## Analog seeking

A stick direction or trigger bound to seeking seeks at a speed set by how far it's pushed or pressed. `useShortcutSeeking()` handles it, with `onAnalogSeek()`:
- **Flicked** (let go of within 250ms, the gestures' `holdDelay`), it skips back or forwards like a tap.
- **Held**, it seeks at one of the rates the video offers, the same as in the lists (see [video player](video-player.md) § "Jumps and skim rates"): the slowest just past the deadzone up to the fastest all the way, each for an equal share of the way (`analogRateIndex()`, `src/helpers/seek-speed.ts`). It has to move a little past the edge of a rate's share (0.02) to change, so it doesn't flicker. Seeking ends when it's let go of. A video too short to have any rates isn't seeked.
- **While the jump or skim list is open** it's a seek key instead, pressed past 0.5 and released within 0.3 like a stick direction used as a button. It does nothing more until it's let go of, even if the list closes first.

## Playback rates with a stick

A stick for playback rates plays when it's pushed to the right and rewinds to the left, faster the higher up it points. Nothing's drawn but the feedback overlay's speed. `useStickSkimming()` works it, with `stickSkim()` (`src/helpers/stick-skim.ts`), a pure function.
- **Each side is split into equal slices**, one for each rate the video offers (see [video player](video-player.md) § "Jumps and skim rates"), the slowest at the bottom and the fastest at the top. How far it's pushed doesn't matter past half way.
- **It has to turn a little past a slice's edge** (3°) to change rate, and 10° past straight up or down to change direction, as straight up is between the fastest each way.
- **It carries on until it's back within 0.3**, keeping its speed on the way, as the angle of a stick springing back means little. Letting go leaves the video as it was.
- A stick still pushed when the slide changes does nothing until it's let go of. Nor does it do anything while something else is seeking, a list's being used or a thumbnail panel's open. A jump list only left open closes for it, but one [kept open](video-player.md#keeping-a-list-open) stays.

With the pie chosen in the developer options (tvConfig's `holdMenu`) it works [that](#the-jump-menu-on-a-stick) instead.

## Jumping with a stick or the d-pad

A stick or d-pad for jumping works the same jump list as holding Shift on a keyboard (see [video player](video-player.md) § "The jump and skim lists"), without another button held. `useShortcutSeeking()` handles it, with `onJumpDirection()`.
- **Pushed any way it opens the list and does what that way does in it**: ↑ and ↓ choose, ← and → jump. A stick's directions are pressed as they are when they're separate, past 0.5 and one at a time.
- **The list's left open for 2 seconds** after it's let go of (`JumpList.leftOpen`), so a jump can be chosen and then made. While it is, other controls for the seek keys and previous/next use it too, as when its key's held, and B closes it.
- With a list open already (LB held, say) it uses that one.

Double tapping the jump list's button keeps the list open, as on a keyboard (see [video player](video-player.md) § "Keeping a list open"). The play/pause button presses its close button, as there's no Enter. The skim list's button only works with the jump list's held, as otherwise it's for something else (RB mutes).

## The jump menu on a stick

With the pie as the hold menu, a stick for playback rates works it instead (see [video player](video-player.md) § "The jump menu") opens it in the middle of the video. `useStickJumpMenu()` works it, with `stickPie()` (`src/helpers/jump-menu-geometry.ts`), a pure function, working out what the stick's pointing at.
- **Its angle picks the slice, and how far it's pushed the ring:** the jumps from 0.3 of the way, the rates from 0.9 (staying on them until it's back to 0.8).
- **Letting go on a jump jumps.** ⚠️ A stick snaps back over whatever's on its way to the middle, so the jump chosen is the last it stayed on for 60ms, or if it was only flicked, the one it was pushed furthest at.
- **Letting go after skimming just ends it.** So unlike a finger, a stick can't go back to a jump after skimming: easing it back plays at 1x. Nor is there anywhere past the rates to pause.
- **After a jump the menu's left open** for 2 seconds. Pushing the stick again picks another jump, and B closes it.
- A stick still pushed when the slide changes, or the menu's closed, does nothing until it's let go of.

## Rating

Rating is the one shortcut action a gamepad can't do: it's the rating key followed by the rating's digits, which a gamepad can't type. So it's left out of the actions a control can be given (`GAMEPAD_ACTION_IDS`), and out of a saved mapping that has it (`resolveGamepadBindings()`). "Unset rating" works from a gamepad as it does from the keyboard.

## Settings

**Settings → Game Controller** (`src/components/settings/sections/GamepadSettings/`) is a section only there while a gamepad is connected.
- **The presets and Custom** are buttons, each with a small `GamepadDiagram` of the controller's front showing what it does. Choosing Custom the first time starts it as a copy of the mapping chosen before.
- **Two large diagrams** label each control with what it does (the actions' `shortTitle`s), and light up the controls held down, so pressing a control shows which it is: the controller's front, and under it its top edge with the shoulders and triggers.
- **With Custom chosen**, every control is listed by group (the groups spaced apart, each heading nearer its controls than the group above), each its name with a dropdown beside it taking the rest of the line. Each is named without what its group's heading already says (`controlShortLabel()`): the d-pad's buttons and the sticks' directions by just their arrows, a stick's press as "Press (L3)". The dropdown has every action but speed up and slow down (which only do anything while a seek control is held, and stay in the presets for the d-pad). The d-pad's and each stick's group starts with buttons for using it by **each direction** (or button) or as a **whole**, which has one row ("Stick" or "D-pad") in place of the directions', offering Playback rate, Jump, Next/previous video and Nothing. Choosing one gives the control just that action, so a control copied from a preset that also sped up or slowed down while seeking (the standard preset's d-pad ↑ and ↓) no longer does. For a stick direction or trigger, the Playback group also has **Fast forward** and **Rewind**, seeking at a speed set by how far it's pushed or pressed ("faster the further it's pushed", or "the harder it's pressed"), shown as just "Fast forward"/"Rewind" once chosen. The row of a control held down is lit up. **Reset to…** replaces the custom mapping with a preset's.

`GamepadDiagram` (`src/components/GamepadDiagram/`) is an inline SVG drawn in JSX, in one of two views (`view`):
- **Front** (the default): every control but the shoulders and triggers, in an outline shaped like a real controller (grips reaching well below the middle).
- **Top**: the controller's top edge seen from above, its front towards the bottom: the shoulders along the front, the triggers behind them. The shoulders and triggers are drawn here because they can't be seen from the front; drawn above the front view's outline they looked like they were floating.

It's shown at about half its drawn size in the narrow settings panel, so its controls are drawn larger than a real controller's and its labels are large (24 high, coming out about 12px). It's drawn as the connected controller is laid out (`gamepadState.layout`, see [Controls](#controls)):
- **PlayStation:** the d-pad above both sticks, a touchpad near the top with Share and Options either side of it, the PS button between the sticks.
- **Xbox:** the left stick above the d-pad, the Guide button with View, Share and Menu in a row under it.
- The face buttons, shoulders and triggers have that controller's names on them (✕○□△ and L1/L2, or A/B/X/Y and LB/LT).

The labels:
- **Down the sides**, for the controls either side of the middle, **in clusters**: the labels for one cluster of controls (the d-pad, a stick, the face buttons) are together, centred on it, with a gap before the next cluster's, so each reads as one. The gap is as big as there's room for (down to none), and the labels can go below the grips to make room; the diagram is as tall as its labels need. A label's line starts at the edge of a control with a name on it (a face button, a shoulder), so it doesn't run over the name. A stick direction's line ends inside the stick, short of its edge, towards the way it's pushed. Lines have no dot at their end.
- **In a row above the controller**, for the controls in its middle (Share, Options, the touchpad, View, Menu, Guide), in the same order as they are, so their lines don't cross. One low in the middle (the PS button, between the sticks) is labelled below the controller instead, as its line up would cross the others.
- **Only a control's own action** is shown, not what it does while holding a seek control (speeding up or slowing down), which would crowd the diagram. A control given only that shows it.
- **A control seeking** is labelled "Fast fwd" or "Rewind", and a jump forwards or backwards (tap to skip, hold to seek at 2x) "Jump fwd" or "Jump back", so the two read differently.
- **Hovering** over a control, its label or its line turns all three light purple (`--purple` mixed with white, so it stands out on the dark controller), to show which goes with which. A control held down is yellow (`--yellow`), as is its label. Labels and their lines are drawn over the controls, but a line lets the mouse through to them: it's hovered over by a wider, invisible line under the controls. So a line crossing a control never takes the hover from it. A control that does nothing has no label, so just it lights up. With Custom chosen, the control's field lights up too (until it's no longer hovered over), and hovering over a field lights up its control and label in the diagram (but not the field itself, which the mouse is already over): the settings share one hovered control between the diagrams and the fields (`hovered`/`onHoveredChange`), with where it's hovered over.
- **Clicking** a control or its label, with Custom chosen, scrolls the settings to its field, which lights up in the same purple for 1.5s and then fades out over 1s (`onControlClick`). With a preset chosen there are no fields, so clicking does nothing.
- **A stick** is drawn in five parts that light up on their own: its middle, for its press (L3/R3), and a quarter of the ring around it for each direction. So hovering over a direction's label, field or quarter, or pushing that way, lights up just that quarter, and the press just the middle. Used as a whole, its ring is one control, with one label ("Speed", "Jump" or "Next/prev"), as are the d-pad's four arms.

## Trying it without a gamepad

Browsers only report a real gamepad once it's been used, so **Settings → Developer Options → Fake gamepad** connects a pretend one (Xbox or PlayStation), so the Game Controller settings show and can be tried. `useFakeGamepad()` (`src/hooks/`, called by `App`) puts it in the first slot of `navigator.getGamepads()` and sends `gamepadconnected`, and choosing None takes it away again. The choice is tvConfig's `fakeGamepad`, kept on the device (localStorage) rather than in Stash, so it lasts through reloads without reaching other devices.

While it's connected, its controls can be worked from the browser's console:
- `fakeGamepad.press("south")` presses a control and lets go of it.
- `fakeGamepad.hold("dpad-right", true)` holds one down (`false` lets go).
- `fakeGamepad.push("left-stick-right", 0.8)` pushes a stick that way, or presses a trigger, 0 to 1 of the way.

The E2E tests use a fake gamepad of their own (`test/e2e/helpers/gamepad.ts`), added before the page loads.

The gamepad icon in the player's control bar only says that a gamepad has connected: it shows for a few seconds and isn't a button.
