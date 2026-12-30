# Architecture review: plan

**Date:** 2026-12-29
**Status:** complete. It produced the [review](2026-12-29-architecture-review.md) and the [refactor plan](2026-12-29-refactor-plan.md)
**Surveyed at:** `8d03c1f96` (develop)

## Goal

Stash TV has grown feature by feature. This review asks whether its structure still fits what it has become, and where there's now a cleaner, more maintainable or more efficient way to do something. Architecture comes first; specific code is looked at where it shows an architectural problem, or is wrong or wasteful in itself.

It produces two documents:

1. **The review** (`docs/historical-plans/<date>-architecture-review.md`): every finding, with evidence and a recommendation, including what should stay as it is.
2. **The refactor plan** (`docs/historical-plans/<date>-refactor-plan.md`): the accepted findings as ordered steps that can each be merged on their own.

Both are frozen, point-in-time documents, so they go beside the other plans rather than in `docs/`.

**Not included:** changing any code, new features, visual design, a security audit, or reviewing Stash's own code in `packages/stash-ui/stash`. Bugs found on the way are recorded in the review, separately from the architectural findings.

## Where to look first

A quick survey turned up the leads below. They're **hypotheses to test, not findings**: size and churn show where to look, not that something's wrong. The review must say what became of each one, including those it rejects.

| #   | Lead                                  | Evidence so far                                                                                                                                                                                                                     | Question                                                                                                                                |
| --- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | `MediaSlide` does too much            | 992 lines, 55 local imports, and the most changed file in `tv-ui/src` (52 commits in 6 months). It holds player events, start and end points, looping, markers, shortcuts, tag editing, deletion and layout                         | What are its real responsibilities, and which can own their state rather than being passed refs and callbacks?                          |
| L2  | The player has no clear owner         | Hooks each take `playerRef`, often with `playerReady`. `MediaSlide` keeps state only to force renders when the player changes (`metadataLoaded`, `setTechElement`)                                                                  | Would one per-slide playback controller, which components subscribe to, replace these?                                                  |
| L3  | The feed's source logic is spread out | `useMediaItemFilters.ts` (628 lines) holds a private store, startup choice, previews, loading and filter conversion. It calls into `useMediaItems` for the feed's position                                                          | Should channel → filter → feed be a module of its own, mostly outside React?                                                            |
| L4  | Folders don't match layers            | Hooks and stores import from `components/`. `components/channels/` has seven files and no components. `tvConfig` imports its default scene info layout from a component's folder                                                    | Would feature folders (channels, playback, panels…) with a rule on what may import what fit better than `components`/`hooks`/`helpers`? |
| L5  | Import cycles                         | One cycle of about 51 of the 325 modules, through the action button registry, `FeedbackOverlay`, shortcut input and channel lists                                                                                                   | Which few edges, if cut, break it?                                                                                                      |
| L6  | The config store                      | Schema, defaults, storage routing, the debug reload and ten versions of migrations are in one 438-line file. `globalState` repeats its typed setters and has leftover persistence imports. Per the docs, each `set` writes to Stash | Split it up? Should writes be batched? What happens when two devices save at once?                                                      |
| L7  | The two thumbnail panels              | `FeedOverview` (652 lines) and `TimelineFrames` (757) sit on a shared `ThumbnailPanel` (623), and are the next most changed files                                                                                                   | Is the shared part drawn at the right line, or does each panel still repeat dragging, levels and layout?                                |
| L8  | Two hold menus                        | The pie (`JumpMenu`) is only reachable from a developer option, yet has its own hook, geometry and gamepad code                                                                                                                     | Is it worth keeping? (The user's decision)                                                                                              |
| L9  | Bundle size                           | The last local build's app is a single 11.0 MB script (2.1 MB gzipped), with `minify: false` and no code splitting                                                                                                                  | Is that deliberate? What's in it, and what does it cost at startup on a phone?                                                          |
| L10 | Overlapping libraries                 | `framer-motion` (10 files), `@react-spring/web` (1) and `@use-gesture/react`. FontAwesome is still in 26 files, though `react-bootstrap-icons` is the convention                                                                    | Which can go?                                                                                                                           |
| L11 | The Stash boundary                    | The rule is wrappers only for components, but some imports come from `stash-ui/dist/src/components/…` (e.g. `TagSelect`, `DeleteScenesDialog`, `ErrorBoundary`)                                                                     | Which break the rule, and which show it needs changing? How much does a Stash update cost?                                              |
| L12 | Conventions nothing enforces          | No linter. `useEffect(` is on 222 lines in 90 files, and some dependency lists leave things out on purpose                                                                                                                          | Would a small lint set (hook rules, import boundaries) catch real problems? Which effects should be derived values or event handlers?   |
| L13 | Storybook looks broken                | Its globs point at `src/` in the repo's root, which doesn't exist. Stories are left out of the typecheck, and it needs a webpack toolchain beside Vite                                                                              | Fix it or remove it?                                                                                                                    |
| L14 | Tests and docs                        | About 29,600 lines of tests for tv-ui, one E2E file at 1,837 lines. `AGENTS.md` is 461 lines, read in every session                                                                                                                 | Do the tests protect behaviour or implementation? Will they survive a refactor? Can `AGENTS.md` be shorter?                             |

The cycle and import counts came from a quick script. Phase 0 redoes them with a proper tool.

## Ground rules

- **Work from a pinned commit in a worktree of its own.** Other sessions work in the main checkout, which had uncommitted player and seeking changes during the survey. Record the commit in the review.
- **Know why it's like this before judging it.** Read the area's doc and historical plan first. Much of the odd-looking code works around Stash, Video.js or iOS.
- **Differences from the obvious are often about Stash.** Stash TV is built on Stash's UI so that it feels like Stash by default, except where it deliberately differs. For anything odd, first ask whether it's there to match or reuse Stash, and count losing that as a cost of changing it. (From the user, 2026-12-29. Nothing is off the table otherwise.)
- **Settled decisions need new evidence to reopen**, e.g. keeping pagination out of Apollo's cache, or reusing Stash's code through wrappers.
- **"Leave it" is a valid result.** Each recommendation is compared with doing nothing, counting the cost of the change.
- **Performance claims need a measurement.** Check the machine's load first, as other sessions run tests on it.
- **Read-only.** Experiments to test an idea stay in the worktree and are thrown away.

## Phases

### 0. Baseline

- Set up the worktree. Run the typecheck and the unit and integration tests, noting anything already failing or flaky.
- Map the imports with a dependency tool (e.g. `dependency-cruiser`), and look for unused exports and dependencies (e.g. `knip`). Run them without adding them to the repo.
- Measure, on a production build against mock-stash:
  - what's in the bundle, by package
  - startup time, with a throttled CPU
  - renders and long tasks while scrolling, playing, changing volume and opening a panel
  - how many writes go to Stash during the same actions

**Done when:** the numbers and the import map are in the review's appendix.

### 1. The system as it is

Trace these flows from end to end, noting who owns each piece of state, every copy of it, and what keeps the copies in step:

1. Startup: config loads → channel chosen → first video plays
2. Changing channel, and previewing an edited filter
3. Scrolling to the next slide: which player loads, plays and unloads
4. One seek, made by touch, keyboard and gamepad
5. A change to a scene (rating or tag) reaching every place it's shown
6. A setting changed, saved, and loaded on another device

**Done when:** the review has a one-page description of the current architecture, with a diagram, and L1–L6 each have a first answer.

### 2. Area by area

In this order, as the first four are where structural problems would cost most:

| Area                           | Covers                                                                                        | Leads             |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ----------------- |
| A. Slide and playback          | `MediaSlide`, `ScenePlayer`, its Video.js plugins, looping, zoom, casting, picture-in-picture | L1, L2            |
| B. Feed and channels           | `useMediaItems`, `useMediaItemFilters`, `VideoScroller`, `components/channels`, search        | L3, L4            |
| C. State and config            | The stores, storage, migrations                                                               | L6                |
| D. Input                       | Gestures, shortcuts, gamepad, seeking, jumps, hold menus                                      | L8                |
| E. Panels and overlays         | Feed overview, timeline frames, scene info, popovers, guide                                   | L7                |
| F. Settings and editors        | Settings sections, filter, list and line layout editors, action button registry               | L5                |
| G. Stash boundary              | `stash-ui`, schema compatibility, `tv-plugin`                                                 | L11               |
| H. Build, tests, tooling, docs | Vite, CI, Storybook, `mock-stash`, `website`, test structure, `AGENTS.md`                     | L9, L10, L13, L14 |

For each area, answer:

- **Boundaries:** can its job be said in a sentence? What does it need to know about others?
- **State:** is there one owner? Is anything stored that could be worked out?
- **Effects:** which synchronise with something outside React, and which stand in for an event or a calculation?
- **Reuse:** is anything done twice, or shared too early and now full of options?
- **Libraries:** does a dependency, a newer browser feature or Stash itself now do this?
- **Dead weight:** unused code, finished migrations, workarounds for versions no longer supported
- **Changeability:** take two recent features from the git log. How many files did each touch, and why?
- **Tests:** what would catch a mistake if this were restructured?

E to H are more self-contained, so they can be split between agents. A to D share state and should be read by one reviewer.

### 3. Across the areas

- Settle the target structure: folders, layers, and the rule for what may import what (L4, L5).
- Look for patterns repeated between areas: player access, dragging, "latest value" refs, stores used outside React, draft-then-save editing.
- Decide what tooling should enforce (L12).
- For each large recommendation, sketch **at least two designs** and compare them with leaving it alone. Try the riskiest one in the worktree on one real case.

### 4. Check the findings

Try to disprove each finding before it goes in: reread the code, look for the doc or commit explaining it, and check it still holds on current `develop`. Drop or downgrade what doesn't survive. For high-impact findings, get a second reading from a reviewer given the code and the question, but not the conclusion.

### 5. Write the review

### 6. Go through it with the user

The user accepts, rejects or defers each recommendation that's high-impact, changes behaviour or needs a product decision. **The refactor plan isn't written until this is done**, so it only holds work that's wanted.

### 7. Write the refactor plan

## Outcome 1: the review

1. **Summary**, one page: does the structure still make sense, the most important findings, and what to do first
2. **The architecture today**, from phase 1
3. **What works and should stay**, with reasons
4. **Findings**, most important first
5. **Target architecture**, with the alternatives considered
6. **Bugs found**
7. **What became of each lead**, L1–L14
8. **Appendix:** baseline numbers, method, and anything not covered

Each finding has:

| Field                  | Contents                                                                   |
| ---------------------- | -------------------------------------------------------------------------- |
| ID and title           | e.g. `A3`: says the problem, not the fix                                   |
| Evidence               | Files and lines, measurements, or commits that show the cost               |
| Why it matters         | What it makes slow, risky or hard, with an example                         |
| Why it's like this     | The original reason, and whether it still holds                            |
| Recommendation         | The change, the alternatives, and what happens if it's left                |
| Impact / effort / risk | High, medium or low for each. Effort is the size of the change, not a time |
| Confidence             | Confirmed, likely, or needs a trial                                        |

## Outcome 2: the refactor plan

It opens with the target structure and the accepted findings it covers, then lists the steps. It's ordered so that:

1. Quick, safe wins and safety nets come first: dead code, missing tests, lint rules that stop things getting worse.
2. Steps that make later ones easier come before those that need them.
3. High-impact, low-risk work comes before the rest.
4. Moving files is kept apart from changing them, so diffs can be reviewed and history followed.

Each step has:

- The findings it settles, and the files it touches
- What changes, and what must **not** change for users
- The tests that protect it, and any to write **before** starting
- How to tell it's done, with a number where there is one (e.g. "no import cycles")
- What it depends on, its risk, and how to back it out
- The docs to update

Rules for the plan:

- Every step leaves `develop` working and releasable. No long-lived refactor branch.
- Behaviour changes are steps of their own, never hidden in a refactor.
- A step touching an "ask first" area in `AGENTS.md` (dependencies, stash-ui patches, where config is stored, Apollo cache policies) is marked, and needs the user's go-ahead.
- Changes to saved config come with a migration and a test of it.
- It says what was deliberately left out, and why.

## The review is finished when

- [x] Every area and every lead has an answer, even if it's "fine as it is".
- [x] Every finding has evidence, and has survived phase 4.
- [x] Every performance finding has a measurement.
- [x] The user has decided on the recommendations.
- [x] Every accepted finding is in a step of the refactor plan, or listed as left out.
- [x] Someone who hasn't read the review could start step 1 of the refactor plan.

## Deviations during implementation

All 2026-12-29, by Claude:

- **L5 was mostly wrong.** The survey's script counted imports used only as types. At runtime there's one cycle, of two modules.
- **E to H were split between two agents.** Every claim of theirs that the review cites was then checked in the code.
- **No separate second reading of the high-impact findings.** C1, A1 and B1 were reproduced or trialled instead. A2's design wasn't trialled, and the review says so.
- **Integration tests ran against the latest Stash release only,** and the E2E suites weren't run.
