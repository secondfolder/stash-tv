# Stash TV website, starting with a hosted demo, at stashtv.lewd.toys

**Date:** 2026-12-20
**Status:** spike done (2026-12-20), implementation not started

## Goal

- Anyone can try Stash TV at `https://stashtv.lewd.toys` without installing Stash or the plugin.
- For now the site is just the demo. It may grow into a general site for Stash TV, so it's built as **the website** (package, Worker, commands and docs are named for the website), with the demo as one part of it.
- The demo is the real app, built from the same source as the plugin. It talks to mock-stash, which runs **in the visitor's own browser tab**, so there's no server to run, pay for or keep secure.
- Each visitor gets their own copy of the data. What they change (channels, settings, ratings, markers, deletions) is kept in their browser across reloads, and a "Reset demo" puts it back.
- CI deploys the site on every push to `main`, and gives each pull request a preview site.
- The plugin build doesn't change: no website code or dependencies end up in `stash-tv.umd.js` or the app Stash serves.

## Non-goals

- A shared or multi-user demo. Nothing a visitor does reaches anyone else.
- Stash's own UI. The demo is only Stash TV. Links into Stash go to a page explaining Stash and how to install the plugin (see "Demo mode in the app").
- Transcoding. As in the tests, the demo serves direct streams only.
- The rest of a general website (a landing page, docs). This plan only leaves room for them.

## Decisions so far (from the user)

- **The mock runs in the page.** We considered a service worker, but the browser kills an idle one after about 30 seconds, taking the in-memory store with it. A service worker also can't answer WebSockets, and Safari has a history of problems playing video through one.
- **Hosted on Cloudflare at `stashtv.lewd.toys`.** `lewd.toys` is already an active zone on the user's Cloudflare account, and `stashtv` has no DNS record yet. Its other records (`stashplugins`, `send`, `rsend`, `boundup`, mail TXT records) aren't touched.
- **General names, not "demo".** Anything that would also belong to a wider site is named for the website (`packages/website`, `website:*` commands, `docs/website.md`, the `stash-tv-website` Worker). "Demo" is kept only for what really is the demo: its entry, the app's demo mode, and the "Reset demo" button.
- **Safe-for-work content only:** Creative-Commons or public-domain clips (Blender's open movies, Pexels, Wikimedia Commons). Because it's SFW, there's no age gate, and search engines may index the production site.
- **Serves Stash develop's schema,** the version the app is built against, so every feature shows.
- **Deployed by CI on every push to `main`,** once its tests pass, not only on releases. The user approved adding the jobs to the release workflow (normally ask-first in `AGENTS.md`).
- **A preview site for each pull request.**
- **CI secrets live in GitHub environments.** Production deploys use `website` (created by the user, deployments from `main` only, with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set).

## Decisions made while planning (accepted by the user)

- **The demo lives at `/demo/`, and `/` redirects there for now.** If the site grows, a landing page can take `/` without moving the app, so bookmarks and home-screen installs of the demo keep working. Vite already builds the app with relative paths (`base: "./"`), so it needs no base-path setting.
- **Pull request previews use a second environment, `website-preview`.** GitHub won't give a pull request's job the `website` environment's secrets when that environment is limited to `main`. `website-preview` allows any branch and has its own token, which only needs **Workers Scripts: Edit**, so it can be revoked separately. Pull requests from forks get no secrets and are skipped.

## Architecture

```
stashtv.lewd.toys (the stash-tv-website Worker: static assets, plus a small script for media)
├── /                             redirect to /demo/ (for now, in _redirects)
├── /demo/index.html, assets/…    the demo build of tv-ui
├── /media/<scene>.mp4 …          the demo library's videos, screenshots, previews, sprites, VTTs
├── /scene/*, /tag/*, …           Stash's media routes: the Worker script runs first (run_worker_first),
│                                 maps each to a file under /media/ and answers byte ranges
└── _headers                      content types, caching

In the visitor's tab:
  demo entry ─┬─ starts mock-stash (browser build): Yoga + graphql-ws makeServer over the visitor's store
              ├─ shims window.fetch for /graphql      → yoga.fetch()
              ├─ shims window.WebSocket for /graphql  → in-memory socket → graphql-ws makeServer
              └─ then imports tv-ui's normal entry (src/index.tsx)
  <video>/<img> requests for /scene/… go to the network → the Worker script → static media files
```

### Why these pieces

- **The shims have to be in place before the app's Apollo client exists.** Stash's `createClient()` (used by `getApolloClient()`) captures the URL and opens the `ScanComplete` WebSocket when it's created, and the WebSocket retries forever if nothing answers. Installing the shims first means no change to Stash's code, our stash-ui patches or tv-ui's client setup.
- **The app keeps using `location.origin`.** `getStashOrigin()` falls back to it when `STASH_ADDRESS` isn't set, and `getPlatformURL()` does the same when `VITE_APP_PLATFORM_URL` isn't set. So the app sends GraphQL to `/graphql` and the mock's URLs point at `/scene/…`, both at the site's root even though the app is under `/demo/`. Neither clashes with a future landing page.
- **Media isn't intercepted.** `<video>` and `<img>` don't go through `fetch`, so they can't be shimmed. The resolvers keep producing Stash's paths (`/scene/<id>/stream`, `/scene/<id>/scene_marker/<marker>/preview`, `/scene/<oshash>_thumbs.vtt`, `/tag/<id>/image`, …). A small Worker script, using one route table, serves each from a static file.
- **Why a Worker script, not `_redirects` rewrites.** ⚠️ Cloudflare's static assets never answer byte ranges: given `Range`, they send `200` with the whole file and no `Accept-Ranges` (documented under "Range requests" in Workers static assets' limitations). Safari won't play video without ranges, and no browser can seek far without them. So the script fetches the file from the `ASSETS` binding and answers the range itself with a `206`. Media files are at most 25 MiB (Cloudflare's per-file limit), so slicing in memory is fine. (Changed after the spike, 2026-12-20, Claude: the original plan used `_redirects` 200 rewrites for media.)
- **Markers a visitor creates still play.** Their paths have ids no build could know about, which is why the script matches patterns (`/scene/:scene/scene_marker/:any/stream` → `/media/:scene.mp4`) rather than one file per path.

## Work

### 0. Spike — done 2026-12-20

What was planned: on a throwaway deploy at a `*.workers.dev` address (`cf-spike`, deleted afterwards), check that rewrites answer ranges and that the mock runs in a page fast enough. Results:

- ❌ **Static assets don't answer ranges**, rewritten or requested directly: `200`, whole file. Cloudflare documents this. → Media goes through a Worker script (see "Why a Worker script").
- ✅ **The Worker script answers ranges.** A ~30-line script with `run_worker_first: ["/scene/*"]` gave correct `206`s for `bytes=a-b`, `bytes=-n` and `bytes=n-`, including for a marker id no build knew about. The video played and seeked to 9 s of 12 in Playwright's Chromium and WebKit, over `206`s. Firefox wouldn't launch in Playwright on the test Mac, and a real iPhone wasn't tried: check both on the first PR preview.
- ✅ **`_headers` and `_redirects` work** for the paths they match, rewritten ones included.
- ⚠️ **A deploy takes a few seconds to spread.** The first requests after it still got the old version, so the post-deploy smoke check retries for up to a minute.
- ✅ **The mock runs in a page, quickly.** Stash develop's whole schema, graphql-yoga, graphql-ws `makeServer` over an in-memory socket (the `ScanComplete` subscription delivered), the resolvers and the test fixtures, in Chromium:

  |                                 | Build schema | First query | `findScenes` | Ready (from script start) |
  | ------------------------------- | ------------ | ----------- | ------------ | ------------------------- |
  | Full speed                      | 34 ms        | 11 ms       | 6 ms         | 131 ms                    |
  | CPU slowed 4× (roughly a phone) | 126 ms       | 45 ms       | 26 ms        | 299 ms                    |

  All of it, schema included, is 122 KB gzipped once minified. Only `node:fs`, `node:path` and `node:url` needed stubbing, as step 1 expected.
- ⚠️ **graphql-ws's `onMessage` handler for `subscribe` doesn't return until the subscription ends.** The in-memory socket must pass messages in without awaiting them, or it stalls on the first subscription.
- **Cloudflare's own CLI, `cf`, is now its recommended tool** (1.0 since 2026-12-08), with `cf deploy` and `cf previews deploy`. Its config is `cloudflare.config.ts`, and it uses Wrangler (≥ 4.136) to bundle. Both are dev dependencies of the package. A Worker script needs a `package.json` with them installed. `cf migrate` converts a `wrangler.jsonc`.
- Not yet tried: Worker previews. The site now has a Worker script, so the question of whether previews work for a static-only Worker no longer applies. The first PR exercises previews.

### 1. A browser build of mock-stash (`packages/mock-stash`)

Make mock-stash run in a browser without forking its resolvers, so the tests and the demo keep sharing them and conformance still covers the demo.

- **Split out what uses Node.** Only `schema.ts`, `fixtures.ts`, `media.ts` and `server.ts` use Node APIs, plus `process.env` in `stashVersionFromEnv()`. The store, filtering, events and resolvers don't.
  - `schema.ts`: separate "build the schema from type definitions" from "read the `.graphql` files". The browser entry gets the type definitions from Vite's `import.meta.glob('…/graphql/schema/**/*.graphql', { query: '?raw', eager: true })`.
  - `fixtures.ts`: file sizes and oshashes are read with `fs`. Split the fixture _records_ from the _media facts_ (size, oshash, duration, dimensions), so a fixture set can be given its media facts as JSON worked out at build time.
  - `server.ts`: pull the Yoga set-up (plugins, context, operation logging) into a function both entries use. The Node entry keeps `http` + `ws`. The browser entry exposes `fetch` and graphql-ws's transport-agnostic `makeServer`.
- **New entry `src/browser.ts`:** `startBrowserMockStash({ fixtures, mediaFacts, stashVersion, baseUrl, store? })` returns `{ fetch, makeSocket, store }`.
- **A store that can be saved.** `createStore()` keeps its id counters (`nextMarkerId` and so on) in a closure, and its collections are `Map`s. Add `serializeStore()`/`restoreStore()` covering the collections, configs and counters, so the demo can save to and restore from `localStorage`.
- The `MockStashServer` API and the test helpers don't change.

### 2. The website package (`packages/website`, new)

A new workspace package, so nothing reaches the plugin's build.

```
packages/website/
├── src/demo/            the demo's entry and its in-page mock set-up
├── media-library/       the demo's library: clip sources, fixture records, media facts
├── scripts/             building media, _redirects and _headers
├── routes.ts            Stash's media routes → files under /media/
├── worker/              the Worker script serving those routes, with byte ranges
├── vite.config.ts
├── cloudflare.config.ts
└── wrangler.config.ts
```

- `src/demo/index.ts`, the demo's entry:
  1. Restore the store from `localStorage` (key versioned by a hash of the fixtures, so changed fixtures discard old saves), or create it fresh.
  2. Start the browser mock.
  3. Install the `fetch` and `WebSocket` shims for same-origin `/graphql` only. Anything else passes through to the real ones.
  4. Save the store, debounced, after each mutation (from a Yoga `onExecute` hook, for mutations only).
  5. `await import('tv-ui/src/index.tsx')`.
- `vite.config.ts`: reuse tv-ui's config (root, svgr, `onwarn`), with the demo entry built to `dist/demo/`, and `define` for `VITE_STASH_TV_DEMO=true`. More pages can become more Vite inputs later. Keep `minify` off like tv-ui, unless the bundle size needs it.
- `routes.ts`: **one route table** mapping each Stash media route to a file under `/media/`, with the range handling beside it. The Worker script (`worker/index.ts`) uses it, and a small Vite plugin serves the same routes in `vite dev`/`vite preview`. That way local runs, the E2E tests and Cloudflare all route media identically. `run_worker_first` lists the route table's prefixes (`/scene/*`, `/tag/*`, `/performer/*`, `/studio/*`), generated from it.
- `_headers`: `Content-Type` for extensionless routes, long caching for `assets/*` and `media/*` (content-hashed or versioned names), `no-cache` for HTML.
- `cloudflare.config.ts` (and the `wrangler.config.ts` `cf` uses to bundle): the `stash-tv-website` Worker, its script, its assets from `dist` with an `ASSETS` binding and `runWorkerFirst` for the media routes. It has `stashtv.lewd.toys` as a custom domain (Cloudflare creates the DNS record when it's first attached) and workers.dev preview URLs turned on for pull request previews. `cf` and Wrangler are dev dependencies of the package.
- Scripts: `yarn website:dev`, `yarn website:build`, `yarn website:preview`, plus `yarn website:deploy`, which CI calls.

### 3. The demo library (`packages/website/media-library`)

The test fixtures (eight silent `testsrc2` patterns) stay as they are. The demo gets its own fixture set.

- **Clips:** about 25–40 short, safe-for-work clips, 20–90 s, with a mix of landscape, portrait and square. All are Creative-Commons or public-domain (Blender's open movies, Pexels, Wikimedia Commons), with sound. `media-library/sources.json` lists each clip's URL, sha256, licence and attribution. Nothing large is committed.
- **Pipeline** (`scripts/build-media.ts`, ffmpeg): download (cached), check sha256, trim, then transcode to H.264/AAC MP4 at 720p or less, keeping each file under Cloudflare's 25 MiB per-file limit. Then make a screenshot, a preview, a sprite and a thumbnails VTT, and compute the media facts (size, oshash, duration, dimensions) into `media-facts.json`. CI caches the output by the hash of `sources.json` and the script.
- **Records:** `media-library/fixtures.ts` builds a `Fixtures` object with real titles, studios, performers (made-up names) and tags, a few markers per scene, some play and o-history, and saved filters that make good channels (for example "Portrait only", "Short clips", a tag, a studio). It also sets a pre-made channel list in the plugin config, so the first screen shows the channels feature.
- **Attribution:** a credits page (`/credits/`, generated from `sources.json`), linked from the demo banner. CC-BY requires it.
- Keep the records "as a real Stash would have them", per the mock-stash gotchas (oshash, play count matching history, `""` for unset text), so `seedRealStash()` could seed them if we ever want to check them against a real Stash.

### 4. Demo mode in the app (`packages/tv-ui`)

Kept small: one `isDemo` constant in `src/constants` (from `import.meta.env.VITE_STASH_TV_DEMO`), so the plugin build drops the branches.

- **Banner:** a small, dismissible "This is a demo of Stash TV, a plugin for Stash. Install it →" with Reset and Credits links. It shows with the UI and hides with it (`useUiVisible()`), and sits over the first-run guide's backdrop.
- **Links into Stash:** `getStashUrl()` (used by the info panel's title, performers, studio, tags and groups fields, and by `EntityPopover`) points at an explanation page in demo mode, rather than at Stash pages that don't exist. Changing that one function covers every caller.
- **Reset demo:** clears the saved store and the app's `localStorage` keys, then reloads. It's in the banner and in the settings drawer.
- **New-version notice:** nothing to do. The mock's `plugins` query returns `null`, so `useNewVersionCheck()` finds no installed version. A redeploy is picked up on the next load because HTML is `no-cache`.

### 5. Deploying (CI)

Both jobs build the site, restore the media cache, and use the package's own `cf` (authenticated by `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`), so there's no third-party action to pin. They run after the same test jobs the release job waits for, so nothing broken is deployed.

- **Production, `deploy-website`,** in `verify-and-publish-if-needed.yml`: on every push to `main`, once the tests pass, whether or not a release was published. It runs `cf deploy` in the `website` environment. Its token is account-owned with **Account → Workers Scripts: Edit** and **Zone → Workers Routes: Edit** on `lewd.toys`, the minimum Cloudflare lists for a deploy that sets a custom domain. So even the first deploy, which attaches `stashtv.lewd.toys`, needs no manual step. The site shows the commit it was built from, as a push without a release keeps the placeholder version.
- **Pull request previews, `preview-website`,** in `verify-pull-request.yml`:
  - On `opened`, `synchronize` and `reopened`, when the PR's head is in this repository (`github.event.pull_request.head.repo.full_name == github.repository`; forks get no secrets), it runs `cf previews deploy` for a preview named `pr-<number>` in the `website-preview` environment (Wrangler's equivalent is `wrangler preview --name pr-<number> --json`).
  - It comments the URL on the PR, updating the same comment on later pushes. The URL is `https://pr-<number>-stash-tv-website.<account subdomain>.workers.dev`, which always shows the PR's latest push. The job needs `pull-requests: write`.
  - On `closed`, it deletes the preview (`cf workers previews`, or `wrangler preview delete --name pr-<number> --skip-confirmation`).
  - Cloudflare adds `X-Robots-Tag: noindex` to workers.dev preview URLs, so previews aren't indexed. The free plan allows 100 previews per Worker and deletes the least recently deployed beyond that.
  - The workflow keeps its existing `workflow_call` trigger working: the preview job is skipped unless the event is `pull_request`.

### 6. Tests

- **mock-stash meta tests:** the browser entry builds the same schema as the Node one (compare the printed schemas), and `serializeStore`/`restoreStore` round-trip a store that's been changed, counters included.
- **Website unit tests:** the shims send only same-origin `/graphql` to the mock. The route table and the generated `_redirects` agree. Every fixture's media exists in `media-facts.json`.
- **Website E2E (Playwright, against `vite preview` with the route plugin):** `/` reaches the demo. The app loads, plays the first scene and seeks it (the `206` path). It switches channels, and a setting changed survives a reload. Reset puts it back. A created marker's stream plays. The fixture fails the test on any console error or failed request, as the real-Stash tests do.
- **Coverage stays honest.** The demo's operations go through the same resolvers, and the operations log check already requires a conformance case for each operation the app sends, so the demo adds no unchecked resolvers.
- **A smoke check after each deploy** (production and previews): fetch `/demo/`, one asset and one media route with a `Range` header, expecting a `206` with the right `Content-Range`. It retries for up to a minute, as a deploy takes a few seconds to spread.

### 7. Docs

- New `docs/website.md`, with its row in the AGENTS.md documentation table. It covers the site's layout, how the demo works (the in-page mock and shims, the route table, saving and resetting), how to run, build and deploy it, the preview sites, how to add a clip, and the gotchas the spike finds.
- `docs/testing-mock-stash.md`: the browser entry, and that resolvers must stay free of Node APIs.
- `docs/release-process.md`: that the website deploys on every push to `main`, separately from releases.
- `AGENTS.md`: the new package in "Package Organization", the `website:*` commands, and a ⚠️ that mock-stash's store, filtering and resolvers must not import Node modules.
- `README.md`: a "Try the demo" link.

## Order and estimate

| Step                                                          | Estimate                                    |
| ------------------------------------------------------------- | ------------------------------------------- |
| 0. Spike                                                      | done                                        |
| 1. Browser mock-stash                                         | 1 day                                       |
| 2. Website package, demo running locally on the test fixtures | 1 day                                       |
| 4. Demo mode in the app                                       | ½ day                                       |
| 6–7. Tests and docs                                           | 1 day                                       |
| 5. CI: production deploy and PR previews                      | ½–1 day                                     |
| 3. The demo library's real content                            | 1–2 days, mostly choosing and tagging clips |

Steps 1–2, 4 and 6 can be tried first with the test fixtures, on PR previews. Real content then replaces the fixtures before the first merge to `main` deploys to `stashtv.lewd.toys`.

## Open questions for the user

None left from planning. The user has created both GitHub environments (`website` and `website-preview`) and their secrets.

## Deviations during implementation

_Recorded during implementation, 2026-12-20, by Claude._

- **Media paths:** files are laid out by kind, `/media/scenes/<id>/{stream.mp4,preview.mp4,screenshot.jpg}`, `/media/sprites/<oshash>_{sprite.jpg,thumbs.vtt}`, and `/media/<kind>s/<id>.jpg` for entities' images (falling back to `/media/defaults/<kind>.svg`), rather than `/media/<scene>.mp4`.
- **Clips:** 23 clips from 7 Blender open movies on Wikimedia Commons (all CC BY), not 25–40 from mixed sources. They're cut from the 1080p or 720p VP9 versions, as crops of the 480p ones to portrait were too small. They're built at up to 720 px on the short side.
- **`_headers` and `_redirects`** are written by the site's Vite plugin (`vite-plugin-site.ts`), not by scripts.
- **An `/in-stash/` page:** links into Stash in the demo (a scene's title, a performer…) go there, as there's no Stash for them to open.
- **The Worker is a package of its own** (`packages/website/worker`, with `cloudflare.config.ts` and `wrangler.config.ts`). `cf` runs Vite's build in any package with Vite, and couldn't deploy the site's build. Without Vite, it builds with Wrangler.
- **No banner** (at the user's request): what the banner would have said, its links and "Reset Demo" are in Settings → Help when it's the demo.
- **Credits in each scene's info** (at the user's request): a scene's details end with its film's credit, and its URLs are the film's page and licence, which the demo's starting scene info layout shows. The credits page is still there.
- **The site's own pages** are `no-cache` rather than given a content type in `_headers`; the Worker gives media routes their content types.
- **The site is built once per push:** the push workflow's "Website" job builds and tests it and uploads the build as an artifact, which the production deploy and each pull request's preview deploy, rather than the preview job building it again. A `pull_request` run can't restore caches saved by the branch's push runs, so building there downloaded the films a second time. The media's cache is saved straight after building, before the tests. The build is kept only for main and for branches with a pull request open, and a branch's Website jobs run one at a time.
