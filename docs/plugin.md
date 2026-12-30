# The Plugin

`packages/tv-plugin` packages the app as a Stash plugin, and adds what opens it to Stash's own pages.

**Read this when:** touching `packages/tv-plugin`, what the plugin adds to Stash's pages, or how it's bundled.

---

## What it does

- Bundles its script as a UMD library, `stash-tv.umd.js`. That's the name `source.yml` loads, set in `vite.config.ts`: by default it follows the package's module type, and tv-plugin is an ES module package.
- Copies the built app and `source.yml` (the plugin's manifest) beside it.
- Adds to Stash's pages: the nav bar's TV link, a button in a scene page's queue controls opening the queue in Stash TV, and an item in a scene list's "…" menu opening the list in it ([channels](channels.md) § "Opening Stash's queue" and § "Opening a scene list").
- Sets the plugin up in Stash's config on its first run.

The app itself is a page of its own, with its own React. What's added to Stash's pages renders with Stash's React, whatever its version ([Stash compatibility](stash-compatibility.md) § "React"). It gets at Stash through `window.PluginApi`. Some browser features may be restricted there.

## Things to watch for

⚠️ **`main.tsx` runs in every Stash page, so import only side-effect-free modules from tv-ui** (e.g. `src/base/constants`, types). Everything it imports is bundled into the plugin. Importing the tvConfig store once pulled in the store, Apollo and a second copy of Stash's `StashService`, and started them up inside Stash's own UI. Use `PluginApi` for Stash's client and components. A tv-plugin test fails if the store or `StashService` gets loaded.

⚠️ **After changing Stash's config, evict its cached `Configuration` query** (`PluginApi.utils.StashService.evictQueries`, as `evictConfiguration()` in `main.tsx` does), as Stash's own settings do. Otherwise what shows it, like the nav bar, keeps the old config until the page reloads: the TV link the plugin adds on its first run didn't appear until then.

⚠️ **A `PluginApi.patch.instead` must return a single element, never an array.** Wrap several in a Fragment (its type in `packages/tv-ui/types/stashPlugin.d.ts` rules arrays out). Stash hands the result to `after` patches as `args.concat(result)`, which spreads an array, so another plugin's after patch reading its last argument gets only the last element (role-tagger's on `ScenePage` dropped the whole scene page this way).

⚠️ **Stash runs the plugin's script again in a page that's already running** (it fetches its plugins again after a scan finishes, as it resets its Apollo store), so everything `main.tsx` does at load must be safe to run twice.

- Its patches are registered only the first time (`isFirstScriptRun`, a flag on `window`). Registered again, each is applied on top of the first, and every component rendered twice. Two copies of the scene page's queue button each moved their container first in the controls whenever the other had moved it, an endless loop of DOM changes that froze the tab and used gigabytes of memory.
- `useContainerIn()` also leaves a container of the same class already in its place alone. See [channels](channels.md) § "Opening Stash's queue".

⚠️ **In a `PluginApi.patch.instead`, take `Original` with `originalFrom(args)`, never as the third parameter.** Stash passes it after the component's arguments, and another plugin's `before` patch can change how many of those there are. AI Overhaul's on `MainNavBar.MenuItems` returns only the props, so a fixed `(props, _, Original)` got `undefined` and blanked all of Stash's UI (issue #9). Its type in `stashPlugin.d.ts` (`InsteadArgs`) only promises that `Original` is last.

⚠️ **Don't leave `process.env` variables unreplaced:** the plugin's build fails on them.
