# Website

**Read this when:** touching `packages/website` (the site at stashtv.lewd.toys and its demo), the demo's library or media, its deploys, or the app's demo mode (`isDemo`).

The website is a static site on Cloudflare with three pages: the demo (`/demo/`, which `/` redirects to), the credits for the demo's videos (`/credits/`), and `/in-stash/`, where the demo sends links that would go into Stash. The demo is the real app, with mock-stash running in the visitor's own browser tab in place of a Stash server. So there's no backend to run, and each visitor has a library of their own to change.

```bash
yarn website:media      # Download the films and build the demo's clips (needs ffmpeg; slow the first time)
yarn website:dev        # The site on http://localhost:5180, the demo at /demo/
yarn website:build      # The media, then the site, into packages/website/dist
yarn website:preview    # The built site on http://localhost:4180, with the Worker's routes
yarn website:test       # Unit tests
yarn website:test:e2e   # Playwright, against the built site (build first)
yarn website:deploy     # Deploy dist/ (CI does this: see "Deploying")
```

## How the demo works

`src/demo/index.ts` starts mock-stash's browser entry (`startBrowserMockStash()`, see [mock-stash tests](testing-mock-stash.md) § "The browser entry") with the demo's library, then installs shims (`src/demo/shims.ts`) on `window.fetch` and `window.WebSocket`, and only then imports the app. The shims send the page's own `/graphql` to the mock: HTTP requests to its Yoga server's `fetch`, and the subscriptions' WebSocket to an in-memory socket on graphql-ws's server. Every other request, including the videos, goes to the network as usual.

- ⚠️ **The shims must be installed before the app is imported.** Stash's Apollo client is made as its module loads, and keeps the `fetch` and `WebSocket` it found then.
- The app is built with `VITE_STASH_TV_DEMO=true` (in `vite.config.ts`), which turns on its demo mode (see "Demo mode in the app").
- In `vite dev`, Stash's code works out the server's address from `VITE_APP_PLATFORM_PORT`, so the config sets it to the dev server's own port (5180). Otherwise requests would go to port 9999.

## Media

Stash serves a scene's media from routes like `/scene/<id>/stream`, and the mock gives the app those URLs, on the site's own origin. The site's files are laid out by kind instead (`/media/scenes/<id>/stream.mp4`, `/media/sprites/<oshash>_thumbs.vtt`…). `routes.ts` maps one onto the other, and the Worker (`worker/index.ts`) and the local servers (`vite-plugin-site.ts`) both use it:

- A marker's stream, preview and screenshot are its scene's. That way, markers a visitor creates have media too.
- A tag's, performer's or studio's image falls back to a stand-in (`media-library/defaults/`), as Stash's does.
- ⚠️ **Cloudflare's static assets don't answer byte ranges**, and browsers seek in a video with them. So the Worker runs first for the media routes only (`assets.runWorkerFirst`, from `MEDIA_ROUTE_PREFIXES`). It fetches the whole file from the assets and answers the range itself (`mediaResponse()`: 206, or 416 past the end). Everything else is served as static assets, without running the Worker.
- Pages are `no-cache`, so a deploy shows straight away. Hashed assets are immutable, and media is cached for a day (`_headers`, written by `vite-plugin-site.ts` along with `_redirects`).

**Where the media lives:** not in the repo. `media-library/sources.json` names the films, each with its download URL, sha256 and licence, and the part of each to cut for every clip. `scripts/build-media.ts` downloads the films into `media-library/.cache/` (gitignored, about 1 GB) and builds into `media-library/build/` (gitignored, about 160 MB). For each clip it makes:

- the stream: H.264, at most 720 px on its short side, cropped to the clip's shape
- a screenshot
- a preview, of short pieces from through the clip
- a sprite and VTT named by the file's oshash, as Stash names them

It also writes `media-facts.json`, each file's size, oshash, duration, dimensions and codecs, which the library's records are built from. The media is deployed with the site as the Worker's static assets. Cloudflare keeps the files it already has, so a deploy uploads only the files that changed.

- Each clip has a stamp (`build/stamps/<id>.json`) of what it was built from. A clip is built again only when its stamp changes, and a film is downloaded only when one of its clips is built. Raise `BUILD_VERSION` to build every clip again.
- ⚠️ **Cloudflare refuses static assets over 25 MiB**, so the build fails if any file is bigger. The largest clip is about 14 MB.
- A film's download is checked against its sha256. To use a new film, leave its `sha256` empty: the build prints the download's hash for you to fill in.

## The demo library

`media-library/fixtures.ts` makes the records the demo starts with (`demoFixtures()`): one scene per clip, by the same ids as `sources.json`, and made-up studios (some with a parent), performers, a tag tree, markers, play and o histories, saved filters, and a starting set of channels with a list among them. Only the clips are real. As with mock-stash's own fixtures, they're kept as a real Stash would have them (`""` for unset text, play counts matching their histories).

- **Every clip is credited in its scene's info.** The films are under Creative Commons licences, which ask for the title, author, licence and source wherever they're used. A scene's details end with its film's credit (`clipCredit()`), and its URLs are the film's Commons page and licence. The demo's starting layout of the scene info panel (`DEMO_SCENE_INFO_LAYOUT`) shows the URLs under the details. `/credits/` lists the films too, generated from `sources.json`.
- The starting channels and the scene info layout are in the plugin's config, as the app saves its settings in Stash.
- ⚠️ **Saved filters' criteria are in Stash's UI's shape**, as in mock-stash's fixtures (see [mock-stash tests](testing-mock-stash.md) § "Gotchas").
- ⚠️ **`fixtures.ts` must stay free of Node APIs:** the demo's page builds it. It reads `media-facts.json` with `import.meta.glob`, so that a site built without the media fails with a message (from `demoFixtures()`) rather than an import error.

## Saving and resetting

A visitor's library is theirs: whatever they change (ratings, markers, channels, filters) is kept in their browser and is there next time. `src/demo/saved-store.ts` saves the mock's store to `localStorage` (`serializeStore()`), half a second after the last change and when the page is hidden. Each mutation the mock executes counts as a change (`onOperation`). The app's own settings are saved in the plugin's config, which is in the store too.

- The saved store's key includes a hash of the starting fixtures. When a new version of the site changes the library, visitors start afresh, and old saves are dropped.
- A save that can't be read is dropped, and the visitor starts afresh.
- **Resetting the demo** (Settings → Help, `resetDemo()`): waits for the app's config to finish saving, dispatches `DEMO_RESET_EVENT` (which stops the saved store saving again), clears `localStorage` and `sessionStorage`, and reloads. The visitor gets the library and the first-run guide as on their first visit.

## Demo mode in the app

`isDemo` (`src/base/constants/demo.ts`, apart from the other constants as tv-ui's Vite config imports those) is true only in the website's build, so all of this is left out of the plugin's:

- Settings → Help says it's a demo, with links to Stash, installing Stash TV and the credits, and a "Reset Demo" button.
- Links into Stash (a scene's title, a performer's name…) go to `/in-stash/?path=<Stash's path>` instead (`getStashUrl()`), which says what Stash would show there and how to get it.

## Testing

- **Unit tests** (`test/*.test.ts`, Vitest): the routes and byte ranges, the Worker (with a fake `ASSETS`), the shims, the saved store, and the library. The library tests check every clip has a scene and is credited, markers fall within their clips, records refer only to what exists, channels pass the app's schema, and the library runs in the mock. With the media built, they also check every clip's files are there.
- **E2E tests** (`test/e2e/`, Playwright): the built site in `vite preview`, which serves the same routes as the Worker. They check:
  - the redirect to the demo
  - videos playing without errors, and seeking
  - the credits in a scene's info
  - changes kept across a reload, until a reset
  - the credits and in-stash pages
- **After each deploy**, `scripts/smoke-check.ts <url>` checks the deployed site: the redirect, the pages, the app's code, and a video's byte ranges. It's run on production and on each preview. ⚠️ Cloudflare doesn't serve all of a new deploy's files at once: the new demo's page was served a second after a deploy while its code was still a 404. So a check that fails is retried, for up to a minute in all.

## Deploying

The Worker and its config are in a package of their own, `packages/website/worker` (`cloudflare.config.ts`, `wrangler.config.ts`).

- ⚠️ **`cf` builds with Vite in any package that has Vite.** In `packages/website` it would run the site's own Vite build, which isn't one it can deploy. In `worker/`, which has no Vite, it builds with Wrangler instead: Wrangler bundles `index.ts` and takes the static assets from `../dist`. So build the site first, then deploy from `worker/`, as `yarn website:deploy` does.
- **Production:** on every push to main, the `website` job in `verify-and-publish-if-needed.yml` builds and tests the site. Once every test job has passed, `deploy-website` deploys that build to stashtv.lewd.toys and smoke-checks it. It runs in the `website` GitHub environment, whose secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) only main can use.
- **Previews:** each pull request gets a preview, `cf previews deploy --preview-name pr-<number>`, once someone approves it. It's on a workers.dev URL, which is commented on the pull request and updated with each approved push. The preview is deleted, without approval, when the pull request is closed. All of it is in `website-preview.yml`, deploying with the `website-preview` environment's secrets.
- **Approving a preview:** after each push, the `Approve preview` job waits in the `website-preview-approval` environment, which has required reviewers. Approve it from the run's page (its summary links to what the pull request changes). A newer push replaces a run still waiting. The approval is in an environment of its own so that deleting a preview, which needs `website-preview`'s secrets, doesn't wait for approval too. ⚠️ GitHub makes an environment that a job names but doesn't exist yet with no protection, so the job fails unless the environment has required reviewers, rather than let previews through unapproved.
- **A closed pull request's preview stays deleted.** A preview approved after its pull request was closed isn't deployed: `Approve preview` checks the pull request is still open once it's approved. And deleting a preview runs in the deploy's `concurrency` group (`preview-website-<number>`), cancelling a deploy still running when the pull request closes. Either way the preview would otherwise go up after it was deleted, and stay up.
- ⚠️ **Forks' pull requests never get secrets in a `pull_request` run, approved or not.** So the preview isn't a job of `verify-pull-request.yml`: `website-preview.yml` runs on `workflow_run` (when that workflow finishes) and `pull_request_target` (when a pull request is closed). Both run main's copy of the workflow, with secrets, so they must never check out or run the pull request's code: it only deploys static files, with main's Worker (a pull request's changes to the Worker aren't in its preview), and values the pull request controls reach scripts only through environment variables. Being on `workflow_run`, a change to the preview workflow only takes effect once it's on main.
- ⚠️ **GitHub blocks `pull_request_target` in public repositories by default**, so the repository has an Actions policy (Settings → Actions → Policies, `Allow PR cleanup workflow for public PRs`) allowing it for `website-preview.yml`. Without it, closing a pull request fails to start the workflow ("startup failure") and its preview is never deleted. A policy's events are an allowlist for the workflows it targets, so it allows `workflow_run` too, and targets only that workflow so other workflows' events aren't restricted.
- ⚠️ **`cf previews delete <name>` also needs `--worker <name>`**, though its help doesn't list it (`cf schema previews delete` shows it), and `--force` in CI, where there's no one to confirm it.
- **The site is built once per push.** The preview job doesn't build: for a branch of this repository, it waits for the push's own run of the Website job, then deploys the build that job uploaded (the `website` artifact). A fork's pushes don't run here, so a fork's site is built by the `Build website` job of its pull request's `verify-pull-request.yml` run, without secrets, and the preview deploys the `website` artifact of that run. Building in the pull request's workflow as well meant building the media twice. A `pull_request` run can't restore the branch's caches either, only the pull request's own and `main`'s.
- **The build is kept only for main and for branches with a pull request open** (it's about 190 MB, kept 3 days). The Website job looks for an open pull request from the branch when it finishes. If there wasn't one then (the pull request was opened afterwards), or the build has expired, the preview job runs the push's Website job again (`gh run rerun --job`, hence its `actions: write`), which keeps it this time; its media is cached by then, so that's quick. GitHub only allows that once the whole run has finished, so the preview job keeps trying until then.
- **A branch's Website jobs run one at a time** (a `concurrency` group per ref, not cancelling the one in progress). A push made while the last one's still building waits, then finds the media that one cached rather than building it too. Only the newest waiting run is kept: GitHub cancels any older one still waiting.
- **CI caches `media-library/build`** by what it's built from. On a partial match it restores the closest build, and only the changed clips are built again. It's saved as soon as the media's built, not at the end of the job, so it's kept if a test fails. Saving it early also lets a run started while this one's testing find it. A branch can't restore another branch's cache, only its own and main's, so main's own first build downloads the films even when a branch has them cached. After that, every branch starts from main's.
- The site's version (`VITE_STASH_TV_VERSION`) is the package's version, or `demo (<commit>)`.
