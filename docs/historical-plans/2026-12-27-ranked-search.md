> Frozen implementation plan, written 2026-12-27 before implementation, after a proposal with working mockups was reviewed. Deviations are marked inline.

# One ranked list for the search

## Context

The search palette listed what it found under a heading for each kind, each ranked by Stash's `sortByRelevance`. The user asked for one list ranked by how well everything matches, whatever its kind, each result making clear what it is; for scenes to be listed too; and for the ranking to use proven libraries where possible. The example that prompted it: `blu` put "Blue …" above someone whose whole last name is "Blu", when that should come slightly higher.

Decisions taken on review:

1. "Scenes matching" and "Markers matching" stay on top, outside the ranking, with how many match.
2. Enter picks "Scenes matching" unless it's known to match nothing.
3. One that matches nothing is greyed out and says so, rather than being hidden.
4. A tag's markers get a row of their own, "Markers tagged …", right under the tag.
5. A whole last name goes slightly ahead of the start of a first name (5 points).
6. uFuzzy does the matching, with a table of points of our own, rather than a matcher of our own or another library as it is.
7. While results are still arriving, what's arrived is shown ranked under an overlay with a spinner. The keyboard still works on it; clicks and taps are ignored.

**Turned down:** fetching bigger pages, or searching again more loosely for misspellings. The app shouldn't fight Stash's search, only rank a reasonable page of what it returns. That also made ranking misspellings by how close the keys are on a keyboard pointless.

## Plan

- **`rank-matches.ts`:** `rankMatches()` ranks any results by common fields, with uFuzzy (a new dependency of tv-ui), and `findTypedWords()` finds what to show in bold. Unit tested with a made-up library.
- **Queries:** scenes (`SearchScenesForTv`, a page of 25 and the total) and the number of markers (`SearchMarkerCountForTv`). The others are unchanged.
- **`CommandPalette`:** `pinnedItems` (above the rest, never covered) and `loading` (the overlay). Items' `group` goes, as only the search used it.
  - _Deviation (2026-12-27, Claude, after trying it out):_ typing more leaves the list as it was until the first query answers, rather than ranking what's left for the new text at once, which looked like new results. The panel's height animates at a constant speed, as it jumped with each lot of results. The two searches for the text stay greyed out until the new counts are in, and go altogether when nothing at all matches.
- **`SearchPalette`:** the two searches as pinned items, and everything else as suggestions with the fields they're ranked by. Picking a scene shows a list with only it in.
- **mock-stash:** scene and marker searches match what Stash's do (each word, in the columns it searches), with conformance cases, and operations can be held.
- **Docs:** `search.md`, `keyboard-shortcuts.md`, `channels.md`, `testing-mock-stash.md`, `AGENTS.md`.
