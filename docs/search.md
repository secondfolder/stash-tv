# Search

The search palette: a `CommandPalette` (see [keyboard shortcuts](keyboard-shortcuts.md) § "The command palette") where the user types what they're looking for and picks from suggestions, which the feed then shows.

**Read this when:** touching `src/components/SearchPalette/`, the `search` action button or shortcut, or what a search shows in the feed.

---

## Opening it

- The `search` action button (`SearchActionButton`, in the default stack above `change-channel`) and the `search` shortcut (`/` by default, as many sites use) both set `globalState.searchOpen`. `FeedPage` renders the one `SearchPalette`, so it's the same palette whichever slide it was opened from.
- The shortcut's listener is in `SearchPalette`. It `preventDefault`s the key, so `/` isn't typed into the field once it has focus, and Firefox's quick find doesn't open.
- Closing it (Escape, a click outside, or picking something) empties it, so it's empty the next time it's opened.
- While it's open no shortcut fires, from its field or its buttons (`isTypingTarget()` counts anywhere in a command palette, see [keyboard shortcuts](keyboard-shortcuts.md) § "Matching").

## Suggestions

What's typed is suggested as the first two rows, then everything it matches in **one list, the best matches first**, whatever kind each is. With no headings, each says what it is at the start of the line under its name:

| Row | Shows | Picking it |
| --- | --- | --- |
| Scenes matching "…" | How many match | Searches scenes for the text (`makeSearchFilter`) |
| Markers matching "…" | How many match | Searches markers for the text |
| **Channel**, or **Temporary channel** | Whether it's in random order; "Showing" for the one the feed is showing | Switches the feed to it (`setActiveChannel`) |
| **Saved filter** (or **Filter**, for every scene or marker) | What isn't a channel yet, as the channel settings' "Add channel" dialog lists it (`getFiltersNotChannels()`), bar what temporary channels are showing (they're suggested as those) | Shows it in a temporary channel (`showTemporarySource`), as watching it for now from the "Add channel" dialog does |
| **Performer** | Image, disambiguation, favourite heart, the alias that matched (if it matched better than their name), otherwise country and age; scene count | Their scenes |
| **Tag** | Image (an icon if it has none of its own), as Stash's tag badge; the alias that matched, or its first parent; scene count | Its scenes |
| **Markers tagged** … | Right under its tag, only if it has markers, with a round blue pin so the two don't look alike; marker count | Its markers |
| **Studio** | Logo on a light tile (logos are usually dark on a transparent background); the alias that matched, or its parent studio; scene count | Its scenes and its sub-studios' |
| **Scene** | Thumbnail; its title, or its file's name; studio and date; length | Just that scene, as a list with only it in |

- **The two searches for the text stay on top, outside the ranking.** They match by definition, so any score for them would be arbitrary, and where they are they can be picked before anything's arrived. **Enter picks the first row**, so typing and pressing Enter is a plain search of scenes.
- **A search known to match nothing is greyed out** ("No markers match …") and can't be picked, so the next row that can be is highlighted instead. If neither matches, one row says so for both, and if there are no suggestions either, there are no rows, only a line saying nothing matches (or while more is typed, the spinner). As more is typed each stays as it was, greyed out or not, until the new count is in, rather than coming back for a moment in between; only the number goes, as it's not for this text. Stash's scene search doesn't look at performers' names, so a performer's name often matches no scenes.
- **At most 15 rows are listed** below them, and at most 5 scenes, as there are so many more scenes than anything else.
- Channels and filters are matched by name in the app (`getChannelName()`, so as they're listed elsewhere): every word typed must be in it. The rest come from Stash's own search (`q`) once typing pauses for 250ms (`useSearchResults`), with queries of our own (`search-queries.ts`, named `…ForTv`). They're written in tv-ui rather than stash-ui's `stash-tv.graphql`, as only the search uses them. Mock-stash has conformance cases for them, importing the same documents.
- ⚠️ The scenes' query isn't cached (`no-cache`): Apollo would replace the `paths` of any of those scenes in the feed with only the ones the search asks for.
- Images marked `default=true` are Stash's placeholders. Tags and studios show an icon in their place; performers keep Stash's silhouette, as Stash's own performer select does.
- Each row is at least 44px tall, for touch. The field's text is 16px, or iOS zooms in when it's focused.

### While results are arriving

- **What's arrived is ranked and shown at once**, rather than waiting for the slowest query, under an overlay with a spinner until everything has (`CommandPalette`'s `loading`). The overlay says the order isn't settled. It fades in from the moment something's typed.
- **Typing more leaves the list exactly as it was until the first query answers**, still matched to and ranked for the text before (`suggestionsFor`). Ranking it for the new text straight away showed what looked like new results, which then changed again. From the first answer it's ranked for the new text, and the queries still to answer keep their results for the text before, so the list doesn't empty and refill with every key. Clearing the text or closing the palette forgets them.
- **The panel's smallest size is room for the spinner**, whether it's loading or nothing was found, so typing on after finding nothing doesn't change its size.
- **With no scenes matching, the overlay also waits for the count of markers**: with none of either, the two rows on top become one, which moves the suggestions up.
- **The keyboard can still move to a suggestion and pick it**, at the user's own risk. The highlight stays on its suggestion if that moves. **Clicks and taps on the suggestions are ignored**, as they'd land on whatever had moved there. The two searches on top aren't covered, as they don't move.

## Ranking

`rankMatches()` (`rank-matches.ts`) scores every kind of result by the same points (`POINTS`), so they can be compared.

- **Stash decides what matches; the app only puts it in order.** Each query fetches one page of 25, by name. Bigger pages, or further searches for what Stash didn't find (misspellings, "zoe" for "Zoë"), were tried and turned down: it's not the app's place to work around Stash's search. So after a letter or two, what's wanted may not be there yet.
- **Nothing Stash returned is dropped for not matching.** It also searches scenes' details, paths, file fingerprints and markers' titles. A scene whose name doesn't show why it's there ranks last and says "Matches its details".
- **[uFuzzy](https://github.com/leeoniya/uFuzzy) does the matching**, working out how many of the words typed match a whole word, or the start of one. The points turn that into a score:
  - Per word, averaged: a whole word (80), the start of one (65), or inside one (40), with a little more at the start of the name (10, or 6 for a whole word).
  - **So `blu` puts "Jules Blu" (80) just ahead of "Blue Harper" (75).** The gap is small on purpose: popularity can't close it alone, but it and being a favourite can.
  - **A space after the last word says it's finished**, so what only starts with it drops back (−12).
  - The exact name (+20) or an exact alias (+6), how much of the name was typed (up to +6), and matching an alias rather than the name (−9).
  - Small ones to decide between similar matches: scenes (up to +4, on a logarithmic scale), a favourite (+2), a channel (+3), a scene (−8, as long titles match by chance), or a file's name (−4).
- **Why uFuzzy with points of our own:** Fuse.js, match-sorter, fuzzysort, uFuzzy's own order and Stash's `sortByRelevance` were compared on 732 examples from a real library. None could put a whole last name just ahead of the start of a first name: they got 608 to 693 of them right, and uFuzzy with the points 726.
- ⚠️ uFuzzy only sees the first place a word is in a name, so `blu` scores "The Blueprint of Blu" by "Blueprint".
- Words are read as Stash reads them: `or` or `|` between two matches either, `-word` leaves a word out, and quotes keep a phrase together.

## What it shows

Everything but a channel is shown in a **temporary channel** with `showTemporaryFilter()`: the one already showing it, or a new one at the end of the temporary channels, the others staying to go back to. Performers, tags and studios (and a tag's markers) are shown in **random order**; a search for text keeps Stash's default sort, and another filter its own. Unlike a tag's popover, the search never adds to the filter of the channel shown. A scene is shown on its own, as a list with only it in (an `item-list` source, see [channels](channels.md) § "Lists of scenes or markers"). The feedback overlay then names the channel for 3 seconds (e.g. "Scenes: Carol Chase", "Scenes: “sunset”"), as `change-channel`'s cycling does. See [channels](channels.md) § "Searching" for the filters.
