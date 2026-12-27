# Guide around the app (2026-12-27)

The guide was a single overlay made when Stash TV did much less. This replaces it with one shown around the app: the whole app is scaled down, still usable, with help around it, over several pages. The design was worked out in [mockups](https://claude.ai/artifact/UNkhe7F8qmWtsXLD4wLkTV) and a prototype. Where this and the mockups disagree, this wins.

## Decisions

- **Scale the real app**, not pictures of it, by extending the transform `useViewportRotate()` already applies, so it works with every forced rotation.
- **Pages:** Watching, Gestures, Channels, Overview, Settings. Tabs along the top, collapsing into a dropdown like the settings' section title. Close stays at the top right. Escape closes it, unmentioned.
- **Upright phones show one note at a time**, with arrows either side of it that carry on to the next or previous page, and nothing else outlined. Tried first and dropped: notes beside the app on the right only, numbered notes listed below, and faint outlines on the other notes' targets.
- **Everywhere else, a page's notes go on both sides** of the app, balanced between them, with lines to what they're about.
- **The guide follows the app:** it goes to the page or note for whatever's opened, and its outlines move with what they're on.
- **Gestures are demonstrated** with the app's own UI and a fingertip, as there's nothing to outline until one's made. They stop at the user's first input and put everything back.

## Work

1. `useViewportRotate()` takes a frame (scale and offset); the feed scrolls in `<body>` while the guide's open.
2. The guide's content, layouts, targets and following.
3. A `gestureDemos` store through which the current slide offers its hold list and timeline, and the scripts that use them.
4. Unit and e2e tests, and [the guide's doc](../guide.md).
