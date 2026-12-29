# Guide

The guide (`src/components/GuideOverlay/`) shows how the app's used around the app itself: the whole app is scaled down, still working, with notes about what's on it beside or below. It opens on the first visit and from Settings → Help / Info → Show Guide (`tvConfig.showGuideOverlay`), and the video's paused while it's open. It's drawn around the app rather than over it so what it explains isn't covered, and can be tried as it's read.

- **Content** is all in `guide-screens.tsx`: pages (`GUIDE_SCREENS`: Watching, Gestures, Channels, Overview, Settings), each with one or more steps of notes. A page's `open()` puts the app on what it's about.
- **A note** has its text for a finger (`touch`) and, where it's different, for a mouse and keyboard (`desktop`, given the user's own keys by `key("next")`: leave the key out when it's null, as they've taken it away). Which is shown follows what was used last. One about an action button gives `available`, so it's left out for users without that button.
- ⚠️ **Changing something the guide points at or describes means changing its note.** Notes find what they're about by CSS selector (`target`, `shownWith`), so renaming a class makes the note lose its outline without an error.

## Scaling the app

`useGuideFrame()` works out the scale and place, and `useViewportRotate(rotation, frame)` applies it to `<html>` along with the rotation, so both work together. Everything in the app goes on measuring itself at full size: pointer positions and `getBoundingClientRect()` are given in the page's own coordinates, as they are for a turned page ([state & config](state-and-config.md) § "Viewport rotation").

- `<body>` is clipped to its box and is what scrolls. The guide is a `<dialog>` beside it, in `<html>`, with the scale undone (`GuideOverlay.css`), so it fills the screen but is the way up the page is.
- `pageToGuide()` turns a place on the page into one on the guide's layer. An element with the `frame` class is in the app's own coordinates instead.
- **Opening and closing** are the same animation, one the other in reverse (`PAGE_FRAME_TRANSITION_MS`): the app shrinks or grows back as the guide fades. Closing sets `globalState.guideClosing`, and `showGuideOverlay` is only turned off once it's finished, so the app isn't laid out again part way through. The video starts playing as the closing begins, or its play button would flash up.
- ⚠️ **What a transformed `<html>` breaks:** Popper positions by `<html>`'s `scrollWidth`, which counts the untransformed size (panels opened off the screen until it was given the page's), and focusing something near the edge scrolls the window itself, which `useViewportRotate()` undoes.
- ⚠️ `minimum-scale=1` in the viewport meta tag (`src/index.html` and the website's demo) stops Chrome on Android zooming out to fit the guide's layer, which made `innerWidth` wider than the screen.

## Layouts

`showsOneNote(page)` chooses, by the size the page is laid out at, so a phone's layout changes as it's turned either way:

- **One note at a time**, on an upright phone or tablet (under 920px wide): the app's at up to 75%, with the note below it. Only what that note's about is outlined. The arrows run on from a page's last note to the next page's first, and back. There's no room for notes at the sides, and all of them listed below left the app too small.
- **Beside the app**, everywhere else: all of a step's notes, with lines to what they're about. Each goes on the side nearest that, evened out between the sides (`chooseSides()`), and level with it unless they'd overlap (`chooseTops()`).

The pages are tabs along the top, which collapse into a `TitlePicker`, as the settings' title is, when they don't fit. Escape closes the guide, unless something's open over it.

## Following the app

The app can be used while the guide's open, so the guide goes by what's on the screen rather than what it opened:

- Every frame, `usePlacedNotes()` finds what each note's about (`guide-targets.ts`: the first of its selectors that's showing, not scrolled away, clipped or covered), so an outline moves with a panel being resized and goes when its target does.
- Opening the settings or the feed overview moves the guide to that page (`useAppScreen()`), and opening what a note's `shownWith` matches (a folder, a button's held options, the hold list) moves it to that note (`useFollowApp()`).
- A note whose target isn't showing says so, with a button to bring it back. One for something that's only there at times has `mayBeAbsent`.

## Demonstrations

The gestures (holding the video, scrubbing, the timeline frames) have nothing to point at until they're made, so their notes show them: a fingertip moves over the app, and **the app's own UI** opens and responds as it would for a real one. It isn't a recording, so it matches the user's video, settings and screen, and can't go out of date.

- **The script** for each is in `demonstrations.ts`, given a `Stage` (moving the fingertip, waiting) and what the app offers. Add one by writing its script and giving it to a note as `demonstration`. Beside the app, a step's are shown in turn, with the note each is for highlighted.
- **What the app offers** is in the `gestureDemos` store. The current slide puts its hold list (`useHoldList()`) and timeline (`TimelineFrames`) there with `useOfferGestureDemo()`, and they share the code real gestures use. No pointer events are faked. Holding the video is shown without playing it: that'd make noise, and count as watching it.
- **They stop as soon as the user does anything** in the app, with a pointer, key, wheel or gamepad (`useDemonstrations()`), and don't start again until "Show me" is pressed. They don't start at all if the user got to the note by doing the gesture. ⚠️ This is done in capturing listeners, and synchronously, so the app's as it was before it hears of the same event.
- **Everything's put back:** the video to its time (playing, if it was), and any list or panel closed. The exception is when the user presses what a demonstration has left open, like the frames: then it's theirs, and the press works on it.
- What they open doesn't move the guide to another note, unlike what the user opens.
- ⚠️ Notes beside the app are placed by `expectedAt` when what they're about comes and goes or moves. By its real place, they'd jump between sides partway through.
- With reduced motion, the fingertip goes straight to what the demonstration ends on, and it's left showing.

## Tests

`test/e2e/guide.test.ts` (scaling in every rotation, layouts, following) and `test/e2e/guide-demonstrations.test.ts`, with helpers in `test/e2e/helpers/guide.ts`. `test/unit/components/guideDemonstrations.test.tsx` covers when demonstrations start and stop.

## Related docs

- [State & config](state-and-config.md) § "Viewport rotation"
- [Video player](video-player.md) § "The hold list"
- [Thumbnail panels](thumbnail-panels.md) § "Timeline frames"
