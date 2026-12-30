# Keyboard shortcuts

How Stash TV's keyboard shortcuts are wired, how users change them, and the rules for adding or changing one.

## The registry

Every shortcut is an **action** in `SHORTCUT_ACTIONS` (`src/features/input/shortcut-actions/actions.ts`), shared by the keyboard and gamepads (see [gamepad](gamepad.md)). An action has:

- a title, shown in the settings
- a short title, for the gamepad diagram's labels
- a group (General, Media Control, Channel Navigation, Scene/Marker Management, Display), the same groups as the help
- optionally, a `note` shown muted under the title in the keyboard settings ("Hold key down"), and a `gamepadTitle` for the gamepad settings, where the title only makes sense beside its keys (the jump and skim lists)
- optionally, `heldWith`: actions whose keys are held down while pressing this one's (see [Held keys](#held-keys))
- optionally, `usedWith`: actions whose keys are pressed while holding this one's (also in [Held keys](#held-keys))
- optionally, `hidden`: it still works, but isn't in the settings or the help, as something else has replaced it. Speeding up and slowing down while a seek key's held (`seek-faster`, `seek-slower`) are, replaced by the skim list: they're kept, with their default keys, for whoever's used to them
- optionally, `held`: it lasts for as long as its key's held (the jump and skim lists), so its key can be a modifier (see [Modifiers on their own](#modifiers-on-their-own))

Its default keys are in `KEYBOARD_DEFAULTS` (`src/features/input/keyboard-shortcuts/definitions.ts`), either one set or one per rating system (`unset-rating` is `r 0` for stars, but ``r ` `` for decimal, where `r 0` starts `r 0 0`). A default can also depend on the platform (`isMac`, from `key-combos.ts`, read once when the module loads): next/previous channel are ⌘↓/⌘↑ on a Mac, as its apps use ⌘↑/⌘↓ to jump to the start or end, and Alt+↓/Alt+↑ elsewhere. The skim list is held with Ctrl, but ⌥ on a Mac, where macOS takes ⌃ with the arrows, even with Shift (⌥ isn't used elsewhere, as Alt+← is the browser's Back and Alt+Shift can switch the keyboard's layout). Defaults aren't stored, so each device gets its own while the user's changes still sync. Everything else in `keyboard-shortcuts/` is about keys too: bindings, matching, clashes, formatting.

The user's keys are tvConfig's `keyboardShortcuts`, which is synced through Stash's config like most settings. It holds **only the actions the user has changed**: an action left out has its defaults. So a new action, or a new default, reaches users who never touched it. Resetting an action deletes its entry (`withActionBindings()` does this whenever an action is given its defaults). An empty list turns a shortcut off.

To add a shortcut:

1. Add an action to `SHORTCUT_ACTIONS`, and its default keys to `KEYBOARD_DEFAULTS`.
2. Add a row for it to `HELP_ENTRIES` (see [Help text](#help-text)).
3. Handle it in a listener with `onShortcut()` and `trigger.match([actionId])` (see [Where shortcuts live](#where-shortcuts-live)).

Settings list every action that isn't `hidden`, for the keyboard and for gamepads, so nothing else needs to change.

## Key sequences

A binding is a **key sequence**: one or more key combos pressed one after another, written Mousetrap style with a space between them. Examples: `d`, `g i`, `Ctrl+k s`. The space bar is written `Space`, so a space always separates combos. `src/features/input/keyboard-shortcuts/key-sequences.ts` parses and formats them.

### Key combos

A combo is a normalised string of modifiers (`Ctrl`, `Alt`, `Meta`, `Shift`, in that order), then any other keys held down while it's pressed (a **chord**, in alphabetical order), then the key, joined with `+`. Examples: `d`, `Shift+d`, `Ctrl+Alt+k`, `Space`, `ArrowUp`, `?`, `g+m` (m pressed while holding g). `src/features/input/keyboard-shortcuts/key-combos.ts` turns events into combos (`comboFromEvent()`) and combos into labels (`formatKeyCombo()`).

- The key is `KeyboardEvent.key`, so it follows the keyboard layout: `?` is `?` wherever it is on the keyboard.
- **Shift:** letters are lower case with Shift written (`Shift+d`). Any other character already says whether Shift was held (`?`, not `Shift+/`), so Shift isn't written for it. Named keys write Shift (`Shift+ArrowUp`).
- Modifiers must match exactly: `d` doesn't fire on Ctrl+D, so browser shortcuts keep working.
- A modifier pressed on its own isn't a combo; it's the start of one. A few actions are the exception (see [Modifiers on their own](#modifiers-on-their-own)).
- ⚠️ On macOS, Alt (⌥) changes the character typed, so ⌥D is recorded as `Alt+∂`. That works where it was recorded, but may not on a computer with another OS or layout, since bindings sync.
- Labels show letters in lower case, like Stash's own shortcut list, and macOS's modifier symbols (⌃⌥⌘⇧) on a Mac.
- In plain text (warnings, accessible names) a combo's parts are joined with `+` (`g + m`). Anywhere else keys are shown with `ShortcutKeys` (see [Showing keys](#showing-keys)).

### Showing keys

Keys look the same everywhere they're shown (the settings, the guide's notes and its shortcut list), as they're all made from `src/features/input/ShortcutKeys/`. Use it for any others rather than a `<kbd>` or `<code>`:

- `ShortcutKeys` is one of an action's shortcuts in full: its keys, the ones held or pressed with them (`⇧+←/→`), and the rating's digits (`r then 1-5`). With `plain` its keys are only text, for inside something that's a box itself, like the settings' chips.
- `SequenceKeys` is only the keys of a sequence, for where the words around it say the rest ("Hold ⇧ then tap →").
- `Key` is a single key that isn't one of the user's shortcuts (`Enter`).

Each key is a box (unless `plain`), with a faint `+` between those pressed together and `then` between those pressed one after another, as neither's a key itself. On a Mac a modifier's symbol is in the same box as its key (`⌘↓`). The recorder shares the joiners, but its keys are `CommandPaletteToken`s, as they're removed one at a time.

### Held keys

`trackHeldKeys()` (via `useHeldKeyTracking()`, called by `FeedPage`) keeps track of the keys held down, so a key pressed while holding another is matched as a chord.

- **Falling back:** if no shortcut has the chord, the key is matched on its own. When typing quickly, a sequence's next key often goes down before the one before it comes up, and that mustn't break it.
- **Stuck keys:** held keys are forgotten when the page loses focus (their release never comes), and when ⌘ is let go of (on macOS no other key's release comes while ⌘ is held).
- **`heldWith`:** a definition can say its keys are pressed while holding another action's keys. Its own binding is just the key pressed (↑), and the held part follows those actions' keys:
  - It's expanded to one chord per held key (`ArrowLeft+ArrowUp`, `ArrowRight+ArrowUp`) for matching and clashes (`shortcutPatterns()`).
  - It's shown as a fixed part before the keys: `⇧+↑`, or `{←/→}+↑` if it can be any of several (`formatHeldWithKeys()`).
  - Choosing from the jump and skim lists (`list-increase`, `list-decrease`) and the skim list use it, held with the jump list's key. Speed up and slow down do too, held with the seek keys. Rebinding seek to `j`/`l` makes speed up `{j/l}+↑` with no other change. They only do anything while rewinding or fast forwarding: `useShortcutSeeking` ignores them otherwise.
  - Since ↑ held with a seek key is a different combo from ↑ alone, it never goes to the previous media while seeking.
  - An action whose `heldWith` actions have no keys between them can't be used, so the settings hide it (the skim list with no key for the jump list). It comes back with its keys when they get some.
- **`usedWith`:** the jump and skim lists do nothing until a seek key's pressed, so they're shown with those after their own key: `⇧+{←/→}` (`formatUsedWithKeys()`). It's only for showing them (and hiding them in the settings while there are no seek keys): the seek keys are matched as themselves.

### Modifiers on their own

The jump list is shown while Shift is held, and the skim list while Ctrl (⌥ on a Mac) is too. Only an action with `held` can have a modifier as its key: for any other it would fire on the way to every combo with it.

- `modifierComboFromEvent()` gives the combo for a modifier's own key press. Modifiers held together are always written in the same order (`Ctrl+Shift`), so it doesn't matter which was pressed first.
- The tracker matches it only against `held` actions, and otherwise ignores it, so it never interrupts a sequence being typed.
- `heldWith` an action whose key's a modifier gives a combo with that modifier, rather than a chord (`Ctrl+Shift`, `Shift+k`).
- **While the jump or skim list is open**, `list-increase`/`list-decrease` (↑ and ↓) choose from it and the seek keys use it. Shift's held, so they arrive as `Shift+ArrowUp`: the tracker tries them first without the lists' modifiers, for those actions alone (`LIST_CHOICE_ACTION_IDS`, then `LIST_ACTION_IDS`).
- **Next/previous choose from a list too**, as they did before that had keys of its own, so changing those keys for both still works. A key given to `list-increase` or `list-decrease` does only that, and isn't counted as clashing with next/previous. A gamepad has only next/previous for it.
- **While a list's kept open** (by double tapping its key: see [video player](video-player.md) § "Keeping a list open") nothing's held for it, so the skim list's key is matched on its own (`resolveKeptOpenListKey()`). If that's a key another shortcut has too, the list gets it until it's closed, as it does the arrows. The settings don't count that as a clash.
- So a shortcut on `Shift+ArrowUp` could never be pressed, and `findClashingBindings()` counts it as clashing with the list.
- The settings record one when it's let go of without another key having been pressed, as until then it may be the start of a combo. It replaces whatever's been typed.

## Matching

`src/features/input/useKeyboardShortcuts.ts`:

- `matchShortcut(event, actionIds)` gives which of the actions a key press is for.
- `shortcutDigits(event)` gives the digits typed into the rating's sequence.
- `matchShortcutKey(event, actionIds)` is for key releases. It compares only the key with the last key of each sequence, so a held shortcut still ends if a modifier is let go of first.
- `useShortcutBindings()` gives the resolved bindings for rendering.

**The sequence tracker** (module state) works out what each key press is for:

- The first `matchShortcut` call for an event resolves it, and the result is cached for that event. Every listener asking about the same press gets the same answer, whatever order they run in.
- It reads the bindings, the viewport rotation and the rating system from the stores when called, so listeners never need re-adding when the user changes a binding.
- The press's combo is added to the combos typed so far, then:
  1. **They complete sequences:** the press is for those actions (all of them; each listener picks the ones it handles), and the sequence is reset.
  2. **They start a sequence:** nothing matches yet.
     - The tracker waits up to **1s for the next key**, each key getting a second of its own.
     - It blurs the focused element, so the video player can't take the keys (Video.js seeks with digits).
  3. **Neither:** the key is tried again on its own, as the start of a new sequence. So `r` then `m` still mutes.
- A complete match wins at once. A longer sequence it starts can never be typed, which is why the settings don't allow one sequence to start another.
- A **key repeat** of the key that completed the last match gives the same match, so a held shortcut (a seek key) keeps matching. Its repeats never reach Video.js.

Rules:

- **Viewport rotation:** with the page turned, arrow keys are matched as the arrow they point along on the turned page (`rotateArrowKey()`), at every step of a sequence: turned 90° anticlockwise, → is ↓, ← is ↑, ↑ is →, ↓ is ←, and the other way turned clockwise; upside down each is its opposite. Bindings are always stored for the unturned page; the settings record a key pressed on a turned one the same way (see [state & config](state-and-config.md) § "Viewport rotation").
- **Clashes:** `findClashingBindings()` (`definitions.ts`) compares what's typed step by step, with the rating's digits as slots (see [Rating shortcuts](#rating-shortcuts)) and `heldWith` bindings in each of their chords. Two bindings clash if they're **the same**, or one **starts** the other.
- **Not while recording:** nothing matches while a key is being recorded in the settings (`globalState.recordingShortcut`), or while the guide has the app hidden (`globalState.appHidden`, see [guide](guide.md) § "Shortcuts page").
- **Not while typing:** nothing matches for events from text inputs, textareas, selects, contenteditable elements, sliders, anywhere in a command palette, or in a `TitlePicker`'s list (`isTypingTarget()`), so typing in a form never triggers a shortcut or carries on a sequence. A palette counts as a whole, as Tab moves between its field and its buttons: with the search's Clear button focused, `d` must not delete the scene behind it. A `TitlePicker`'s arrow keys, Home and End move between its items, and mustn't move the feed too.
- **Rating system:** the tracker needs Stash's rating system outside React, so `useSyncRatingSystem()` (called by `FeedPage`) copies it from Stash's configuration (`ui.ratingSystemOptions.type`, stars by default) into `globalState.ratingSystem`. The settings and help read it from there too.

## Where shortcuts live

Listeners don't listen for keys themselves. `onShortcut(phase, handler, { capture })` (`src/features/input/shortcut-actions/input.ts`) calls them for every press (or release) of a key or a gamepad control, with a `ShortcutTrigger`:

- `trigger.match(actionIds)` gives which of the actions it's for. For a key press that's `matchShortcut()`, for a release `matchShortcutKey()`, and for a gamepad the actions it sent (see [gamepad](gamepad.md)).
- `source` (`"keyboard"` or `"gamepad"`), `repeat`, and `digits()` (the rating's, keyboard only).
- `isEnter`, for pressing the button selected in a list (the jump list's close button). It isn't an action, so can't be changed.
- (Escape, to close a menu or list left open on the video, isn't an action either: listeners use `onCloseMenu()`, which a gamepad's B calls too.)
- `preventDefault()`, and `handled()`, which also stops the key reaching anything else (Video.js). They do nothing for a gamepad.
- `capture` listens for keys in the capture phase.

So every shortcut works from a gamepad with no code of its own. The listeners:

- **Next/previous, first/last (Home and End) and the CRT toggle**: `VideoScroller`. The last is the end of the whole channel, loaded or not.
- **Per-slide shortcuts** (delete, tag edit, info, mute, looping, subtitles, fullscreen, picture-in-picture, viewport rotation): `MediaSlide`, registered only while `isCurrentVideo` is true. An action → handler map.
- **Seeking and play/pause** (seek backwards/forwards, speed up/slow down while seeking, play/pause): `useShortcutSeeking()` (`src/shared/hooks/`), called by `MediaSlide`, likewise only while `isCurrentVideo`.
  - Its listeners use the capture phase, so Video.js never sees the arrow keys.
  - It works the jump and skim lists, and the list of speeds (see [video player](video-player.md) § "The jump and skim lists"). The one that's open is in `useJumpListState`.
  - Holding is about the last key of the sequence.
  - It also handles a gamepad stick direction or trigger bound to seeking (see [gamepad](gamepad.md) § "Analog seeking").
  - It shares its seeking with gestures (see [video player](video-player.md) § "Gestures").
- **Next/previous channel**: `useChannelShortcuts()` (`src/features/channels/useChannelStepping.ts`), called by `FeedPage`. It captures the keys and calls `handled()`, so ⌘↓ doesn't scroll the page and Video.js never sees the arrow. It ignores key repeats: each switch reloads the feed, so holding the keys mustn't race through the channels. See [channels](channels.md) § "Active channel".
- **Search**: `SearchPalette`, rendered by `FeedPage`, `/` by default. It sets `globalState.searchOpen`, as the search action button does (see [search](search.md)).
- **Help**: `useGuideKey()` (`src/features/guide/`), called by `FeedPage`, `?` by default, mirroring Stash's `?` (which opens Stash's manual).
  - It opens the [guide](guide.md) at its start (`openGuide()`), as the Settings → "Show Guide" button does.
  - Its action's ID is still `show-shortcuts`, from when it opened the shortcut list, as users' changes to its keys are saved under that.
- **Rating**: `useRatingShortcuts()` (`src/hooks/rating/`). See [Rating shortcuts](#rating-shortcuts).
- **The feed's thumbnails**: `FeedOverview`, `v` by default (see [thumbnail panels](thumbnail-panels.md) § "Keyboard and gamepad"). While they're showing it takes next/previous, first/last, the seek keys and play/pause, to move between them.

⚠️ **Taking a key from another listener:** `handled()` stops the event propagating, but another listener on `window` in the same phase (as most are) still runs, and for a gamepad it does nothing at all. So a listener that should stand aside checks for itself: `VideoScroller`'s next/previous and first/last and `useShortcutSeeking()`'s presses and analog seeking return early while the feed's thumbnails are showing (`globalState.thumbnailPanel`), and `VideoScroller`'s next/previous while a jump, skim or speed list is open too. `useShortcutSeeking()`'s releases still run, so a seek held as they open still ends.

⚠️ **Video.js's own hotkeys** (Stash's `handleHotkeys`: arrows, Space, m, f, l, digits…) still apply while the player itself has focus. Our seeking listener captures the keys it's bound to before Video.js sees them, so those never reach it. But a key the user has unbound can.

## Changing shortcuts

The **Settings → Keyboard Shortcuts** section (`src/features/input/KeyboardShortcutSettings/`) lists every action by group. Each binding is a chip (Stash's `.tag-item` badge) showing its sequence, with a × to remove it. Keys pressed one after another are joined by a faint "then" (`g then i`), as those pressed together are by a faint `+`. The rating's chips end in its digits (`r then {1-5}` or `r then {0-9} then {0-9}`), shown like the rest of the keys, so it's clear a number is typed after them.

Keys are typed into a **command palette**: `ShortcutRecorder` (`src/features/input/ShortcutRecorder/`), built on the generic `CommandPalette` (`src/shared/components/CommandPalette`).

- **+** opens it to add a binding. Clicking a chip's keys opens it with them filled in, to change that binding.
- It shows `Type shortcut for "…"` with the action's title until a key is typed. Every key typed (with its modifiers) is added to the sequence, shown as key badges with "then" between them. A modifier pressed on its own isn't a key, except for the lists (see [Modifiers on their own](#modifiers-on-their-own)).
- Clicking a key typed removes it (hovering over it darkens it and shows an ×), and typing carries on.
- For the rating action, once anything's been typed, its digits follow as tokens of their own (`then {1-5}`, or `then {0-9} then {0-9}`). They're fixed: they can't be removed, and hovering over them shows nothing. Only the keys before them are saved. Until then the placeholder says they're coming: `Type shortcut to press before the rating (a {1-5} number key)`.
- A key pressed while holding the key just typed becomes a chord with it, in its place (hold `g`, press `m`: `g + m`).
- For an action with `heldWith` (choosing from a list, the skim list), the held part always comes first as a fixed token joined by `+` (`⇧ + ↑`). It's there before anything's typed, with the cursor and placeholder after it, so it's clear that it isn't to be typed. Holding it while typing, as when using the shortcut, doesn't record it.
- For an action with `usedWith` (the jump and skim lists), those keys follow what's typed as a fixed token (`⇧ + {←/→}`), and until then the placeholder says so: `Type shortcut to hold while pressing {←/→}`. Pressing one doesn't record it either.
- **Done** saves the sequence (adding it, or in place of the one changed), and is disabled while nothing's been typed. **Cancel** closes it, changing nothing, as Escape does. Both sit at the end of the bar.
- **Escape** closes it, changing nothing, and **Tab** moves to its buttons. So neither can be part of a shortcut (Stash's modals use Escape too).
- While it's open, `globalState.recordingShortcut` is set, so no shortcut fires (see [Matching](#matching)). The keys it takes are `preventDefault`ed, so Space doesn't scroll and Enter doesn't press anything.

**Clashes** (see [Matching](#matching)):

- **As keys are typed**, the palette lists the bindings that clash with them and would be taken away, e.g. 'The "g m" shortcut for "Mute/unmute" will be removed as it starts with the same key' (or 'keys', for as many as they share; 'as it uses the same key' for exactly the same keys). Nothing changes until Done, which turns the warnings' colour while there are any.
- **On Done**, those bindings are taken from their actions, and a note under the action says so.
- Clashes can still come about without the settings, e.g. when Stash's rating system changes and a stars `r 0` now starts a decimal `r 0 0`. A row whose bindings clash shows a warning under it (`describeClashes()`).

An action the user has changed gets a **Reset** button. **Reset all to default** clears `keyboardShortcuts`.

The settings panel's open section is `globalState.settingsSection` (Channels by default), so other parts of the app can open Settings at a section (see [settings panel](settings-panel.md) § "Sections"). The guide's **Edit shortcuts** button does this, opening Settings at Keyboard Shortcuts.

### The command palette

`CommandPalette` is generic, for anything that wants a palette: the shortcut recorder, the [search](search.md)…

- It's a react-bootstrap modal (our `containers/Modal`) dropping down from near the top of the screen. It's **just a bar**, not a window: any `inputPrefix` (e.g. an icon), the input, then any `inputSuffix`, then the `actions` as buttons. Results (`items`) and then notes (`status`) go in a panel hanging from the bottom of the bar with no gap, a little narrower than it, and only shown when there's something in it. The bar keeps its rounded corners. The bar and panel have Stash's card background (`$card-bg`). Only the bar is outlined while the input has focus. The palette appears at once, without Bootstrap's fade and slide down; only the backdrop is animated.
- **Text mode** (the default): a text field (`query`/`onQueryChange`) with results under it (`items`, filtered by the caller). ↑ and ↓ move between the results, and Enter or a click picks one.
  - An item can have an `icon` before its label (e.g. a thumbnail) and a `description` after it. One that's `disabled` can't be picked, and ↑ and ↓ skip it.
  - **`itemsHeading`** is shown above the results, saying what they are, and stays put as they scroll, e.g. the search's "Recent searches". `itemsHeadingAction` puts a button at the end of it (its Clear).
  - **`pinnedItems`** are listed above the others and never covered by `loading`, e.g. the search's two searches for the text.
  - **`loading`** says the results may still change order. They're covered with a spinner, and clicks and taps on them are ignored, but the keyboard still works. The overlay fades in at once, so results never change before it's seen.
  - **The panel's height animates to fit its content**, at a constant speed (`useAnimatedHeight()`) rather than eased or over a set time. So as results arrive in several lots the panel's target can change part way, and it carries on from where it is.
  - The first result is highlighted until another's moved to. When the results change, the highlighted one stays highlighted while it's still there, so results arriving late (from Stash) don't move it. When what's typed changes, the first is highlighted again. The highlighted result is scrolled into view.
- **Custom input:** `inputContent` shows any content in place of text, followed by a real text field (over the start of the placeholder while it's empty), so it has the browser's own text cursor and focus. Nothing's ever typed into that field: it's always empty, and clicking anywhere in the input focuses it. `inputContentBefore` and `inputContentAfter` are fixed content either side of it, there whether or not it's empty. `onInputKeyDown` gets its key presses first; ShortcutRecorder records keys this way.
- `inputSuffix` (read-only content after the input), `status` (notes), and `actions` (buttons in the bar; `focusInput` puts focus back in the input afterwards, e.g. after an action that disables itself). An action with an `icon` shows just that, with its `label` as its accessible name, and no button around it until it's hovered over or focused (the search's Clear).
- **`CommandPaletteToken`**: a token for a custom input (Stash's tag badge). Given `onRemove`, it's removed by clicking it: hovering darkens it and shows an ×, clicking it leaves focus in the input, and Tab skips it. Without `onRemove` it's fixed: just an outline rather than filled in, with nothing on hover, so it's clear it can't be changed.
- **`backdrop`** (default true): a backdrop that fades in (0.45s, slower than it fades out, at 0.25s), darkening the page and blurring it slightly (`.CommandPalette-backdrop`). ⚠️ Not blurred in Firefox: on macOS it can draw a playing video as an OS overlay, which `backdrop-filter` can't blur, so some videos blurred and others didn't. A palette unmounted rather than given `show={false}`, as `ShortcutRecorder` is, disappears at once. Without it the backdrop is still there but unseen, as react-bootstrap only closes a modal on a click outside through its backdrop.
- ⚠️ **The input is focused in the modal's `onEnter`, not with `autoFocus` or in `onEntered`.** iOS is only sure to bring up its on-screen keyboard for a field focused while a tap is being handled. react-bootstrap keeps the modal `display: none` until `onEnter`, so `autoFocus` runs too early and does nothing, and `onEntered` runs on a timer after the tap: the search opened from its button without the keyboard. `test/e2e/command-palette.test.ts` covers it.
- **Focus is trapped in it:** Tab and Shift+Tab go round its own controls, from the last back to the first and the other way, and never reach the page behind. react-bootstrap's `enforceFocus` only brings focus back once it has left, so the palette handles Tab itself.
- ⚠️ **No `transitionend` from inside it may reach the modal.** react-bootstrap removes a closing modal (backdrop and all) once the modal's own transition ends. The palette has none, so react-bootstrap waits on a 5ms fallback timer, and any `transitionend` bubbling up from inside cancels that timer. When one did (e.g. the input's focus ring fading as a click outside blurred it), the palette stayed open, unseen, blocking every click behind a backdrop that still blurred the page. A native listener on `.command-palette` stops them (React's `stopPropagation` runs too late, after the event has passed the modal); `test/e2e/command-palette.test.ts` covers it.
- ⚠️ **It handles Escape itself, by `event.key`**, with the modal's `keyboard` off. react-bootstrap only recognises Escape by the legacy `keyCode`, which userEvent leaves at 0 in tests.

## Help text

The shortcut list, a page of the [guide](guide.md) (its Shortcuts page, which Settings → Help / Info → "Show Keyboard Shortcuts" opens), is generated from the user's bindings. `shortcutHelp()` (`src/features/input/KeyboardShortcutsList/help-text.tsx`) gives the rows of a table per group, like those of Stash's own `KeyboardShortcuts.md` manual page:

- It works from `HELP_ENTRIES`, each about one or more actions.
- An entry is left out if one of its actions has no keys.
- Entries describing more than a key press write it with the user's keys: holding a seek key, or the rating's keys then its digits for the rating system.

`KeyboardShortcutsList` shows them. The **Edit shortcuts** button under it closes the guide and opens the settings section (see [Changing shortcuts](#changing-shortcuts)).

⚠️ **Any change that adds or removes a shortcut action, or changes what one does, must update `HELP_ENTRIES` in the same change.** Where a shortcut matches one of Stash's, reuse the wording from Stash's manual (`packages/stash-ui/stash/ui/v2.5/src/docs/en/Manual/KeyboardShortcuts.md`), so users see the same description in both apps.

## Rating shortcuts

The rating action's keys (`r` by default) then digits set the rating of the current slide's scene. A marker slide rates its parent scene, matching the rate action button.

- **Stars:** one digit, `{1-5}`.
- **Decimal:** two digits, `{0-9} {0-9}`, with `00` for 10.0.

Which applies follows Stash's configured rating system. The digits are slots in the action's pattern (`shortcutPattern()`), so they take part in matching and clashes like any other key. The digits can't be changed; the keys before them can, and can be a sequence (`g r`).

**Unset rating** is an action of its own, an ordinary sequence: `r 0` for stars and ``r ` `` for decimal by default.

`useRatingShortcuts(scene, { enabled })` (`src/hooks/rating/`) listens for both actions, turning the digits (`trigger.digits()`, from `shortcutDigits()`) into a rating100 as Stash's own shortcuts do:

- A gamepad's unset works the same, but a gamepad can't type digits, so it can't rate (see [gamepad](gamepad.md) § "Rating").
- It's safe to call from every slide: only an `enabled` instance listens. `MediaSlide` passes `enabled: isCurrentVideo`.
- ⚠️ Callers must keep at most one instance enabled at a time. Hand-over between slides relies on both slides' `isCurrentVideo` changing in the same React commit (React runs all of a commit's effect cleanups before any of its new effects), which `VideoScroller` guarantees by deriving it from a single `currentIndex`.

How this differs from Stash's own `useRatingKeybinds`, which Stash TV used to use:

- Stash's hardcodes its keys and binds them with Mousetrap. Ours go through the tracker like every other shortcut.
- **A rating's sequence ends once it's complete.** Stash's keeps the digits live for a second after `r`, so a further `5` rates again; ours needs the rating key again.
- Stash's started a fresh 1s timeout on every `r` without cancelling the previous one, so a second rating started ~0.8–1s after the first was silently dropped. The tracker has only one timeout, restarted on every key. (The bug's still in Stash's copy, and worth fixing upstream.)
- ⚠️ The tracker's timeout handler must stay named `endSequence`: the integration tests recognise it to hold the window for a next key open (`test/integration/helpers/keyboard-rating.ts`).
