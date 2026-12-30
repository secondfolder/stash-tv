# Architecture

How the code is laid out, what may import what, and how the app is put together.

**Read this when:** adding a file and deciding where it goes, moving one, a lint error says a folder can't import from another, or you're new to the code.

---

## Packages

- **`packages/tv-ui`**: the app (React, TypeScript, Vite, Zustand).
- **`packages/tv-plugin`**: packages the app as a Stash plugin, and adds what opens it to Stash's own pages ([plugin](plugin.md)).
- **`packages/stash-ui`**: Stash's frontend, for the app to reuse: a copy of the Stash repo (`stash/`), our `patches/` to it, the build of it (`dist/`), and `wrappers/` around its components ([stash-ui package](stash-ui-package.md)).
- **`packages/mock-stash`**: the mock Stash server the tests and the website's demo use ([mock-stash tests](testing-mock-stash.md)).
- **`packages/website`**: the site at stashtv.lewd.toys, and its Cloudflare Worker ([website](website.md)).
- **`packages/repo`**: tests of the repo itself: its docs, its CI, and what imports what.

## Folders

`packages/tv-ui/src` is laid out by what the code is for, not by whether it's a hook, a component or a store. Everything one feature needs is in its folder, with its styles beside each component.

| Folder                     | What's in it                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`                     | What puts the features together: `App`, `FeedPage`, `VideoScroller`, `MediaSlide`, and hooks that need several features at once               |
| `features/feed/`           | What the feed lists, where it is in it, loading it, and the feed overview                                                                     |
| `features/channels/`       | The user's channels, unsaved changes to them, choosing which one's shown, and the filter and list editors                                     |
| `features/playback/`       | The player, seeking, jumps, looping, zoom, casting, picture-in-picture and timeline frames                                                    |
| `features/scene-info/`     | The info panel, its editor, and the popovers of tags, performers and studios                                                                  |
| `features/action-buttons/` | The buttons, their stack and folders, and their settings                                                                                      |
| `features/input/`          | Shortcut actions, the keyboard and gamepads that send them, and their settings                                                                |
| `features/search/`         | The search palette                                                                                                                            |
| `features/guide/`          | The guide                                                                                                                                     |
| `features/settings/`       | The settings drawer, its section picker, and the sections no feature owns                                                                     |
| `shared/`                  | Components, hooks, helpers and state that several features use                                                                                |
| `config/`                  | The user's settings: their types, defaults and migrations, and the only code that saves them to Stash ([state & config](state-and-config.md)) |
| `base/`                    | What everything else builds on: constants, logging, `globalState`, the Apollo client                                                          |

Start a new thing in the feature it's for, and move it to `shared/` once a second feature needs it, rather than guessing that one will.

## What may import what

`app` → `features` → `shared` → `config` → `base`, only downwards.

- **A feature may import another, but no two may import each other**, directly or through others. If that's needed, what they both use belongs in `shared/`, or what joins them in `app/`.
- **`config/` may import types from features**, as a setting's type is often best kept with what uses it. Only types: they're gone by the time the code runs, so nothing's loaded in a circle. If the config needs a value, such as a default, it lives in `config/` even when only one feature uses it (the info panel's default layout, the zoom levels).

`yarn lint` checks the direction (`noRestrictedImports` in `biome.json`), and `packages/repo/test/layers.test.ts` checks the two rules above, which Biome can't express. CI runs both. Fix a failure by moving code, not by adding an exception.

This is what stopped modules loading in a circle, which had broken type inference and made what a change could affect hard to see.

## How the app is put together

```
App                          Stash's config and ours loaded, errors and toasts
└── FeedPage                 which channel, and what's open over the feed
    ├── VideoScroller        the feed: only the slides near the current one are rendered
    │   └── MediaSlide       one scene or marker, with a store of its own (mediaItemState)
    │       ├── ScenePlayer        Stash's player, wrapped
    │       ├── SlideControlBar    with ProgressBarPins and TimelineFrames
    │       ├── ActionButtonStack
    │       ├── SceneInfo
    │       ├── HoldList, JumpList
    │       └── SlideShortcuts
    ├── FeedOverview         the handle on the screen's edge, and its thumbnails
    ├── SettingsPanel        a SideDrawer showing one section, a channel's filter or a list
    ├── SearchPalette
    └── GuideOverlay         the app scaled down with notes around it, and the list of shortcuts
```

What a slide needs of its player it gets with `usePlayer()`, and in an event handler with `useGetPlayer()` ([video player](video-player.md)).

## Shared hooks worth knowing

Look here before writing one. The rest of `shared/hooks/` is described in the doc for what it's about.

- `useResizeObserver()`: measure again as elements change size. Use it rather than a `ResizeObserver` effect of your own.
- `useStableCallback()`: a function an effect can call without running again whenever something it reads changes ([state & config](state-and-config.md) § "Effects and their dependencies").
- `useDraftValue()`: a setting that's dragged or pinched, saved once it's still. Every `set` of the config writes to Stash.
- `useUiVisible()`: whether the UI is shown, for hiding anything with it.
- `useSafeInsets()`: the screen's `--safe-inset-*` in px, for layout worked out in JavaScript.
- `useEasedValue()`: 0 to 1, eased, for a shape drawn in JavaScript, which CSS can't transition.
- `useMorphTransition()`: animates a change to what's shown, each `data-morph-key` element moving and morphing into its counterpart.
- `useHoverTooltip()`: says what something is while a mouse or pen rests on it, and never for touch.
- `useOverflowIndicators()`: fades the edges of a list that has more to scroll to.

## Performance

- `VideoScroller` renders only the slides near the current one, and lays out at most 200 positions, so a big channel isn't taller than browsers allow ([media loading](media-loading.md) § "The feed's window").
- Slides read their data with `useLiveMediaItem()`, so a change to one item re-renders only its slide.
- What a component reads of a store decides how often it renders ([state & config](state-and-config.md) § "Reading a store: always with a selector").
- ⚠️ Every rendered slide has its own `CrtEffect`, so its per-frame animations (the noise, the glitch filter) run only while the effect is on or changing. They used to run with it off, repainting every slide on every frame.
