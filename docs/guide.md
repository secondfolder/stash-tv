# Guide

The guide (`src/components/GuideOverlay/`) shows how the app's used around the app itself: the whole app is scaled down, still working, with notes about what's on it beside or below. It opens on the first visit, from Settings → Help / Info → Show Guide, and with `?` (`tvConfig.showGuideOverlay`, set with `openGuide(page)`). The video's paused while it's open, and plays once it's closed unless it was paused before. It's drawn around the app rather than over it so what it explains isn't covered, and can be tried as it's read.

- **Content** is all in `guide-screens.tsx`: pages (`GUIDE_SCREENS`: Watching, Seek video, Channels, Overview, Settings, Shortcuts), each with one or more steps. A step has notes and the [layout](#layouts) they're shown in. A page's `open()` puts the app on what it's about.
- ⚠️ **Changing something the guide points at or describes means changing its note.** Notes find what they're about by CSS selector (`target`, `shownWith`), so renaming a class makes the note lose its outline without an error.

## Notes

- **Its text** is for a finger (`touch`) and, where it's different, for a mouse (`desktop`). Which is shown goes by whether the device has a touch screen (`hasTouchScreen()`), not by what was used last: a pen on a computer sends touch-like events, and the text changed under it.
- **Its shortcuts** (`shortcuts`, shown by `ShortcutHints`) come after the text, touch screen or not. Where the text for a mouse says them itself, they're only shown with a touch screen (`shortcutsInDesktop`). They're always the user's own keys, and one whose keys they've taken away is left out.
- **What it's about** (`target`) is outlined with a line to it, or it has none and points at nothing. Outlines are gold rather than the interface's blue, so they stand out from it (a fingertip showing a gesture is still blue, so it isn't taken for one). Lines go over the app's own outline. `outlinePadding` gives something thin, like the progress bar, more room in its outline. Where several things match, `nearest` picks the one nearest a place in the app: the frame to tap is one to the right, so the line to it doesn't cross the others.
- **"Hold the video"** points with a dot at a good place to hold it (`PLACE_TO_HOLD`: in the middle, three quarters of the way down, so there's room for the list above), until the list's open. The demonstration holds it there too.
- **A `picture`** is a copy of what the note's about, beside its text, in place of the outline and line. The pins on the progress bar have one (`TimelineFrames/pins.tsx`): with lines to them too, there were so many crossing that none could be followed.
- **Shown only while its target is**, or while something else is (`shownWhile`): "Hold a video to preview" stays for as long as the overview's open, pointing at nothing once the current video's tile is scrolled away, rather than going or pointing at another. Around the app a note isn't shown until what it's about is there, and goes when that's scrolled away, covered or in another settings section. One without a target is always shown. One at a time, a note says its target isn't showing instead, with a button to bring it back, unless it has `mayBeAbsent`.
- **How the app should be for it** is its page's `open()`, or its own `open` where that's different, used one at a time. The Overview page starts with the overview closed, for its first note to show how it's opened; going to one of its other notes opens it.
- **Notes that take each other's place** share a `slot`: the last one whose target's showing is shown (`pickNotes()`). So holding the video explains the list of speeds, and choosing a jump button swaps those notes for the jumps'. The overview's "Pull for more" becomes "Pull back to close" once it's all the way out. `notWith` hides a note while something else shows, and `onlyWhileShown` leaves one out of the one-at-a-time notes until it applies.
- **About a whole page:** Channels starts with a note saying what a channel is, with no target and an `expectedAt` at the app's top, so it's above the others. It's long, so its step has `longNotes` for more room below the app on a phone.
- **Holdable buttons:** "Hold for more" prefers a button that always has options when held (`ALWAYS_HOLDABLE`) over one that only sometimes does.
- `available` leaves a note about an action button out for users without that button.
- **Sizes** of the notes' text go by the screen's (`guideTextSize()`), bigger on really large ones. What's in the controls (the pages, the steps, "Show gesture again") and over the app stays one size.

## Selecting text

Presses go through the guide's layer to the app, so one on the guide's own text started a selection in the page behind, which then took in everything. So while the guide's open nothing on the page can be selected, except in the block with the class `guide-text` (a note, the caption, the list of shortcuts) that was last pressed, which `useSelectingInOneBlock()` marks. So a selection stays in the block it was started in, and a click anywhere else has nothing to select: Firefox selects everything it can when what's clicked can't be, which was all the notes. ⚠️ Give new text in the guide that class, or it can't be selected.

## Scaling the app

`useGuideFrame()` works out the scale and place, and `useViewportRotate(rotation, frame)` applies it to `<html>` along with the rotation, so both work together. Everything in the app goes on measuring itself at full size: pointer positions and `getBoundingClientRect()` are given in the page's own coordinates, as they are for a turned page ([state & config](state-and-config.md) § "Viewport rotation").

- `<body>` is what scrolls. An open `<dialog>` otherwise stops the feed scrolling (`globals.scss`), so the guide's is left out of that. ⚠️ `<body>` is as high as the screen without a mobile browser's toolbars (`100lvh`), more than the page's frame, so it's clipped to the frame's height (`--page-height`) rather than its own. Only a real mobile browser, or the iOS Simulator, has that difference. The guide is a `<dialog>` beside it, in `<html>`, with the scale undone (`GuideOverlay.css`), so it fills the screen but is the way up the page is.
- `pageToGuide()` turns a place on the page into one on the guide's layer. An element with the `frame` class is in the app's own coordinates instead.
- **Opening and closing** are the same animation, one the other in reverse (`PAGE_FRAME_TRANSITION_MS`): the app shrinks or grows back as the guide fades. Closing sets `globalState.guideClosing`, and `showGuideOverlay` is only turned off once it's finished, so the app isn't laid out again part way through. The video starts playing as the closing begins, or its play button would flash up.
- ⚠️ **What a transformed `<html>` breaks:** Popper positions by `<html>`'s `scrollWidth`, which counts the untransformed size (panels opened off the screen until it was given the page's), and focusing something near the edge scrolls the window itself, which `useViewportRotate()` undoes.
- ⚠️ `minimum-scale=1` in the viewport meta tag (`src/index.html` and the website's demo) stops Chrome on Android zooming out to fit the guide's layer, which made `innerWidth` wider than the screen.

- **The quick seek lists aren't scaled down as much.** Everything else is only scaled, but these are what the notes about them are for, and were too small to read. They're scaled back up (`1 / getPageScale()`, or `--page-scale` in CSS) to about their usual size on the screen, or as much as there's room for in the video ([video player](video-player.md) § "The hold list" and § "The jump and skim lists").

## Layouts

`showsOneNote(page)` chooses, by the size the page is laid out at, so a phone's layout changes as it's turned either way:

- **One note at a time**, where either side of the screen is small (under 920px wide or 500px high: a phone either way up, or an upright tablet): the app's at up to 75%, with the note below it, or to its right where the page is wider than it's high (`isNoteAtSide()`). Only what that note's about is outlined. The arrows run on from a page's last note to the next page's first, and back. There's no room for notes at the sides, and all of them listed below left the app too small. A page's steps are chosen between the app and the note, on two lines if they don't fit on one, with "Show gesture again" under them (`STEPS_HEIGHT` keeps the room for both). The note's in the middle of what's left below the app or those buttons (`oneNoteBox()`), but always clear of "Show gesture again", so it doesn't move as that comes and goes. To the right of the app, the steps' buttons are above the note there too and the arrows under it, for the app to have all the height there is.
- **Around the app**, everywhere else: all of a step's notes, near what they're about and level with it unless they'd overlap (`spreadOut()`). The steps are chosen above the app, with "Show gesture again" beside them. Each step says where its notes go (`GuideLayout`), and the app's moved to make room for them:
  - `both-sides`: the app's in the middle (Watching, the quick seek lists). The keyboard lists' notes point at nothing, so they're there all the time: those about jumps on the left, and speeds on the right.
  - `buttons-side`: only on the side the buttons and panels are on, the app at the other edge (Channels, Overview, Settings). Mirrored for left-handed users.
  - `below`: the app's at the top (Show frames, which is all about the bar at its bottom).
  - `list`: a list in place of notes, with the app smaller (Shortcuts), or not there at all [on a phone](#shortcuts-page).

The app moves from one step's place to the next's with the same transition as it opens with, and the lines follow it. ⚠️ It waits while a pointer's down (`useLayoutOfStep()`): pulling up the frames from another page moves the guide to that step, and moving the app then would move it under the drag.

Watching also names what tapping each third of the video does, over the app (`TapAreas`), on dark backgrounds to be legible over any video, with dotted lines between them that fade out before the progress bar, as that's not part of them.

The pages are tabs along the top, which collapse into a `TitlePicker`, as the settings' title is, when they don't fit. Escape closes the guide, unless something's open over it.

## Following the app

The app can be used while the guide's open, so the guide goes by what's on the screen rather than what it opened:

- Every frame, `usePlacedNotes()` finds what each note's about (`guide-targets.ts`: the first of its selectors that's showing, not scrolled away, clipped or covered), so an outline moves with a panel being resized and goes when its target does.
- Opening the settings or the feed overview moves the guide to that page (`useAppScreen()`), and closing the settings moves it to Watching. ⚠️ Closing the overview doesn't: its page is about opening it too, and trying its shortcut, or playing the video (which closes it), would keep changing the page. And opening what a note's `shownWith` matches (a folder, a button's held options, the hold list) moves it to that note (`useFollowApp()`).
- ⚠️ The jump and skim lists only move the guide from another page once they're used or kept open, not as they open: Shift is held for plenty else, like typing `?`. From the Seek video page's other steps they do as they open (`shownWithOnPage`), as holding the video does.
- It stays on the Shortcuts page whatever's opened, as shortcuts may be being tried from it.

## Shortcuts page

The Shortcuts page is the list of every keyboard shortcut ([keyboard shortcuts](keyboard-shortcuts.md) § "Help text") beside the app. It took the place of a dialog, which covered the app: here a shortcut can be tried while reading about it. The list goes right up to the screen's edge (`listBox()`), so its scroll bar's there, with the gap between them inside it. **Edit shortcuts** closes the guide and opens the settings for them. Settings → Help / Info → Show Keyboard Shortcuts opens the guide at it. It has no notes, so the arrows on a phone don't go to it.

**With one note at a time the app isn't shown**, as there's only room for the list: it's faded out (`PageFrame.hidden`), and back in on closing or going to another page. Shortcuts do nothing then (`globalState.appHidden`), or they'd open things out of sight.

## Demonstrations

The gestures (holding the video, the lists opened by holding keys, scrubbing, the timeline frames, pulling out the overview) have nothing to point at until they're made, so their notes show them: a fingertip moves over the app (for the keyboard's lists there's nothing but the lists), and **the app's own UI** opens and responds as it would for a real one. It isn't a recording, so it matches the user's video, settings and screen, and can't go out of date.

- **The script** for each is in `demonstrations.ts`, given a `Stage` (moving the fingertip, waiting) and what the app offers. Add one by writing its script and giving it to a note as `demonstration`. Around the app, a step's are shown in turn, with the note each is for highlighted. Several notes can share one (holding the video), which is then shown once.
- **What the app offers** is in the `gestureDemos` store. The current slide puts its hold list (`useHoldList()`), jump and skim lists (`useShortcutSeeking()`) and timeline (`TimelineFrames`) there, and `FeedOverview` its handle, with `useOfferGestureDemo()`, and they share the code real gestures use. No pointer events are faked.
- **The video does what the gesture would do to it:** it's really played, rewound and jumped through, at the user's own volume. For the lists that goes through `useVideoDemo()`, which remembers how the video was at the `begin()` and puts it back at the `end()`. In between it doesn't count as watched (no play count or resume time is saved), and getting to its start or end stays there rather than moving the feed on. The keyboard's lists go backwards if there's more room that way.
- **They stop as soon as the user does anything** in the app, with a pointer, key, wheel or gamepad (`useDemonstrations()`), and don't start again until "Show gesture again" ("Show shortcut again" for the keyboard's lists) is pressed. Keys count with the focus on the guide's own buttons too, as shortcuts work there, except those that work the buttons. They don't start at all if the user got to the note by doing the gesture. ⚠️ This is done in capturing listeners, and synchronously, so the app's as it was before it hears of the same event.
- **Everything's put back:** the video to its time (playing, if it was), and any list or panel closed. The exception is when the user presses what a demonstration has left open, like the frames: then it's theirs, and the press works on it.
- **One can leave the app as it's put it**, by returning `"done"`: pulling out the overview, which the page's other notes are about. It isn't shown again then until it's asked for, and one at a time the guide goes on to the next note. Stopped part way, the overview's closed again.
- ⚠️ The jump list a demonstration has open isn't for the user's keys: `useShortcutSeeking()` closes it at any press before acting on it, or → would have jumped with a list they never opened. `JumpListDemo.close()` leaves alone a list they've opened since.
- What they open doesn't move the guide to another note, unlike what the user opens.
- ⚠️ A demonstration starts over when its `notes` are a new array, so that mustn't change as other notes come and go with what it opens.
- ⚠️ Notes around the app are placed by `expectedAt` when what they're about comes and goes or moves. By its real place, they'd jump between sides partway through.
- With reduced motion, the fingertip goes straight to what the demonstration ends on, and it's left showing. The video stays still then, or it'd go on to its end.

## Tests

`test/e2e/guide.test.ts` (scaling in every rotation, layouts, following, which notes show, the shortcuts page) and `test/e2e/guide-demonstrations.test.ts`, with helpers in `test/e2e/helpers/guide.ts`. `test/unit/components/guideDemonstrations.test.tsx` covers when demonstrations start and stop, `guideNotes.test.tsx` which notes are picked, their places and shortcuts, and `guideOverlay.test.tsx` closing, touch screens and opening at a page.

## Related docs

- [State & config](state-and-config.md) § "Viewport rotation"
- [Video player](video-player.md) § "The hold list" and § "The jump and skim lists"
- [Thumbnail panels](thumbnail-panels.md) § "Timeline frames"
