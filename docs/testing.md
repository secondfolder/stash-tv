# Testing

How Stash TV is tested: the tiers, where tests go, the standards every test follows, and gotchas that apply to all of them. Each tier has a doc of its own for how it works and its gotchas:

- [Unit & integration tests](testing-unit-integration.md): tv-ui's Vitest suites, in jsdom, the integration tests against mock-stash
- [E2E tests](testing-e2e.md): tv-ui in a real browser with Playwright
- [mock-stash tests](testing-mock-stash.md): the mock Stash server's own tests, its conformance tests against a real Stash, and the built plugin tested in a real Stash

## Tiers & commands

| Tier                         | Where                                 | Runner                                                                                                                                                                                                                                                                                                                                                                                                                      | Command                                                         |
| ---------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Unit                         | `packages/tv-ui/test/unit/`           | Vitest + RTL (jsdom)                                                                                                                                                                                                                                                                                                                                                                                                        | `yarn --cwd packages/tv-ui test`                                |
| Integration                  | `packages/tv-ui/test/integration/`    | Vitest + RTL against a real in-memory mock Stash API, once per tested Stash version (`integration-stash-<version>` projects, see [Stash compatibility](stash-compatibility.md))                                                                                                                                                                                                                                             | same command as unit                                            |
| Mock server meta/conformance | `packages/mock-stash/test/`           | Vitest (node env). Conformance runs every operation the mock implements on the mock and on a seeded real Stash in Docker, once per tested Stash version; it skips itself without Docker unless `REQUIRE_DOCKER` is set. A test in the meta suite fails on an operation without a conformance case, and so do tv-ui's integration and E2E runs on one the app sends ([mock-stash tests](testing-mock-stash.md) § "Coverage") | `yarn --cwd packages/mock-stash test` / `yarn test:conformance` |
| Plugin in a real Stash       | `packages/tv-plugin/test/real-stash/` | Playwright + Chromium against a real Stash in Docker, once per tested Stash version (`stash-<version>` projects). Needs the plugin built first (`yarn build`)                                                                                                                                                                                                                                                               | `yarn test:real-stash`                                          |
| Docs validation              | `packages/repo/test/`                 | Vitest                                                                                                                                                                                                                                                                                                                                                                                                                      | `yarn --cwd packages/repo test`                                 |
| Plugin                       | `packages/tv-plugin/test/unit/`       | Vitest (node env)                                                                                                                                                                                                                                                                                                                                                                                                           | `yarn --cwd packages/tv-plugin test`                            |
| E2E                          | `packages/tv-ui/test/e2e/`            | Playwright + Chromium, against mock-stash serving one Stash version (`E2E_STASH_VERSION`, the latest release by default)                                                                                                                                                                                                                                                                                                    | `yarn test:e2e`                                                 |

`yarn test` at the repo root runs repo + mock-stash + tv-ui + tv-plugin. CI (`.github/workflows/verify-and-publish-if-needed.yml`) splits the tests across parallel jobs so no one job takes long: the build job runs everything but the tests run per Stash version; the integration, conformance and plugin tests get a job per tested Stash version; and the E2E tests run against each release, split into 4 shards each (`yarn test:e2e --shard=N/4`, each on 2 workers, the runner having 4 cores). An E2E shard or plugin job that fails uploads Playwright's report and failures' screenshots, videos and traces as an artifact (`e2e-report-<version>-shard-N`, `plugin-report-<version>`). How the Stash versions are tested, and why develop's jobs can't block a release: [Stash compatibility](stash-compatibility.md) § "Tests". Every job sets itself up with `.github/actions/setup`, which caches `node_modules` (keyed on `yarn.lock`) and stash-ui's build (keyed on the fingerprint `ensure-ready` checks, so a restored build counts as up to date); the E2E jobs also cache Playwright's browsers. ⚠️ The build job lists the root `test` script's packages itself, so a package added there must be added to the job too. A failing test in any job blocks a release, except in develop's jobs.

From `packages/tv-ui` (or with `yarn --cwd packages/tv-ui`):

```bash
yarn test                                      # all tv-ui tests (unit + integration)
yarn test test/unit/                           # unit only
yarn test test/integration/                    # integration only
yarn test --project integration-stash-develop  # integration against one Stash version only (develop, latest-release, previous-release)
yarn test test/unit/base/globalState.test.ts  # one file
yarn test --watch                              # watch mode
yarn test --coverage                           # coverage report
yarn test:e2e                                  # E2E tests (servers are managed for you), against the latest release
E2E_STASH_VERSION=previous-release yarn test:e2e  # E2E tests against another Stash version
```

## Running only what's relevant

The whole suite takes a long time, so while working on a change run only the tests that cover it, and the whole suite once at the end (or leave that to CI).

**Finding them.** Tests are named after the feature they cover, in every tier, and nearly every Vitest test cites the doc of the feature it tests. From `packages/tv-ui`:

```bash
grep -rl '@see docs/thumbnail-panels.md' test   # every unit and integration test of a feature (the doc you'd read for it, see AGENTS.md § "Documentation")
ls test/integration test/e2e | grep -i overview  # by name, which also finds E2E tests (they rarely cite docs)
npx vitest related --run --project unit src/base/globalState.ts   # unit tests importing the changed files
```

⚠️ `vitest related` is no use for the integration tests: they all boot the whole app (`test/integration/helpers/harness.tsx` imports `App`), so the import graph says nothing about which of them matter. Find those by doc or name.

**Running them.**

```bash
yarn test test/unit/helpers/ test/integration/feed-overview.test.tsx      # the files, or folders, found
yarn test test/integration/feed-overview.test.tsx --project integration-stash-latest-release   # one Stash version, not all three
yarn test:e2e feed-overview timeline-frames                                # E2E files whose path matches
```

- ⚠️ Playwright matches against the file's absolute path, the checkout's folder included: `yarn test:e2e fullscreen` in a worktree called `fullscreen-state` runs every test. There, give more of the path (`e2e/fullscreen.test`).
- The integration tests run once per Stash version unless given a `--project`. Against one version is enough while working, unless the change touches what differs between versions (the Apollo links, the queries' fields: [Stash compatibility](stash-compatibility.md)).
- E2E is the slowest tier: run the files of the feature changed, and the rest only for a change to something every slide uses (the player, gestures, the feed).

**Other packages**, when the change touches what they test:

| Changed                                                       | Also run                                                                                                  |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Anything in `docs/`, `AGENTS.md`, or a test's `@see` citation | `yarn --cwd packages/repo test` (fast)                                                                    |
| `packages/mock-stash/`, or a GraphQL operation the app sends  | `yarn --cwd packages/mock-stash test`, and `yarn test:conformance` if Docker's available                  |
| `packages/tv-plugin/`, or what `main.tsx` imports from tv-ui  | `yarn --cwd packages/tv-plugin test` (and `yarn test:real-stash` after `yarn build`, for its injected UI) |
| `.github/workflows/`, `stash-versions.json`                   | `yarn --cwd packages/repo test`                                                                           |

**Always:** `yarn typecheck`, since running tests doesn't typecheck them (see [Gotchas](#gotchas)).

## Where tests and helpers go

- **tv-ui unit tests** go in `test/unit/<area>/`, mirroring `src/` (e.g. tests of `src/shared/helpers/` in `test/unit/helpers/`), and **integration tests** in `test/integration/`. Tests never live in `src/`. Import app code by relative path into `src/` (e.g. `../../../src/components/...`): there's no `src/` alias.
- **Helpers go with the tier that uses them:**
  - `test/unit/support/`: unit tests only (e.g. `renderOnSlide`, `resetStores`). Not `test/unit/helpers/`, which holds the tests of `src/shared/helpers/`.
  - `test/integration/helpers/`: integration tests only (the harness, feed helpers, one file per feature's helpers).
  - `test/e2e/helpers/`: E2E tests only.
  - `test/helpers/`: used by both the unit and integration tests (e.g. `sceneInfo.ts`, `actionButtons.tsx`).
- **E2E tests** go in `test/e2e/`.
- **mock-stash's tests** go in `packages/mock-stash/test/`, including any test that only exercises mock-stash (see [mock-stash tests](testing-mock-stash.md)).

## Parallelism

Each suite works out how many workers to run from the cores free when it starts (`packages/mock-stash/src/test-workers.ts`), so a run uses most of what's free but leaves some headroom. A fully saturated machine slows the app and the mock server enough that the timing-sensitive tests (the E2E gestures above all) fail for reasons unrelated to the code.

- **Cores counted:** on Apple silicon the performance cores, plus half for each efficiency core (`sysctl hw.perflevel0.physicalcpu` / `hw.perflevel1.physicalcpu`). The efficiency cores are far slower, and a test that lands on one runs late: 8 performance + 2 efficiency cores count as 9, and 6 + 4 as 8. Everywhere else (Linux, Intel Macs), every core Node can use (`os.availableParallelism()`).
- **Free cores:** those cores, less the share of the CPU kept busy by something else. On macOS that's an estimate of the last minute, from `ps`, needing no waiting: each process counts for the smaller of its CPU use now and its lifetime average, and one younger than a minute only for the share of it that it's been running. So a brief spike counts for little, and a suite that's just finished not at all, its processes having exited. ⚠️ A build of many short-lived processes (a compiler per file) is undercounted. Elsewhere it's the CPU use when the suite starts, sampled over a quarter of a second.
  - ⚠️ Not the load average: on macOS it counts runnable threads of every priority, not CPU time, and reads far higher than the CPU use (about 6 cores' worth with 10 cores 77% idle). Nor `%cpu` alone: on macOS it follows a process within a second or two, though `man ps` says up to a minute. macOS keeps CPU time only as totals since boot, which need two readings some time apart.
- **Vitest** (every package's suite): four workers for every five free cores, e.g. 7 for 9, 6 for 8. `--maxWorkers=<n>` overrides it.
- **E2E:** a worker for about every three free cores, e.g. 3 for 8 or 9, as each worker runs a Chromium decoding video and they share the dev server. `E2E_WORKERS=<n>` overrides it, as CI does. Worked out once when the run starts, as Playwright's workers evaluate its config again.
- Run the Vitest and E2E suites one after the other, not at once: each sizes itself as if it had the machine to itself.

## Standards (binding for all tests)

- **Test behavior, not implementation.** Every test must state an observable behavior: a guard firing, persistence landing in the right backend, a computed output, a conditional render, a callback receiving the right arguments. Heuristic: if you can describe the test as "when X happens, Y is the observable result", keep it; if you can only describe it as "the code contains X", delete it. Explicitly excluded: default-value restatements, `set(x); expect(get(x))` round-trips, `typeof` assertions, class-name-existence checks.
- **Query priority (RTL):** accessible queries (`getByRole`, `getByText`, `getByLabelText`) → `data-testid` (add to app code when needed — sanctioned) → class selectors only when the class _is_ the contract (styling components like `Tag`/`ClipTimestamp`).
- **Interactions:** prefer `userEvent` over `fireEvent` for realistic user interactions. `fireEvent` is acceptable for events users don't literally fire or jsdom workarounds — comment why.
- **TypeScript:** tests are typechecked and must be clean. No `as Foo` casts, `any`, or `@ts-expect-error` — narrow unions properly. If narrowing is needed repeatedly, put one cast inside a shared helper rather than scattering casts.
- **Shared helpers, no duplication:** store reset/gating lives in `tv-ui/test/unit/support/stores.ts` (`resetStores()`, `setTvConfigLoaded()`); RTL cleanup is centralized in `tv-ui/test/setup.ts`. Never add per-file `cleanupRtl()` boilerplate.
- **Unit test what doesn't need the app or Stash.** A test is an integration test only if what it checks depends on the app talking to (mock) Stash, or on the app as a whole (e.g. the feed moving on). A component that only needs Stash's data as props, or a hook, function or store, gets a unit test, which runs in a fraction of the time. `renderOnSlide(ui)` (`test/unit/support/render.tsx`) renders a component with the contexts it has on a slide (react-intl, the slide's own state, and an Apollo client that never answers), and `sceneMediaItem()` / `markerMediaItem()` (`test/unit/support/mediaItems.ts`) make stand-in media items with just the fields given. Helpers both tiers use go in `test/helpers/` (e.g. `sceneInfo.ts`, `actionButtons.tsx`). A test that boots the app only to borrow its Apollo client and talk to mock-stash is testing mock-stash: put it in `packages/mock-stash/test/`.
- **One behavior per test**, named after the behavior ("blocks sets and warns before tvConfigLoaded"), not the API.
- **Doc citations:** tests verifying documented behavior cite it with `@see docs/<file>.md § "<heading>"` (or `AGENTS.md § "<heading>"` for repo-wide behaviour). `packages/repo/test/docs.test.ts` checks every cited heading exists, matching exactly, case included. If behavior is worth testing but not documented, document it.

## Gotchas

⚠️ **Running tests doesn't typecheck them.** There is no pre-commit hook in this repo (no husky/lint-staged; commitlint covers commit messages in CI only), and **vitest does not typecheck** — esbuild strips types. Type errors have landed in `main` test files this way. Run `yarn typecheck` from the repo root as part of any test change. It checks the root tsconfig (tv-ui, tv-plugin, mock-stash) and `packages/repo`'s own tsconfig.

⚠️ **A bare `tsc` covers only one tsconfig.** `packages/repo` has its own `tsconfig.json`, which the root one doesn't include. Running `tsc` there skips everything else, and running it at the root skips `packages/repo`. `yarn typecheck` runs both, and so does CI.

## Known gaps & deferred improvements

Issues found in the 2026-09 test-suite review that were **not** fixed. Gaps specific to a tier are in its doc.

- **No lint enforcement of the standards.** The `any`/`as`-cast/`fireEvent` drift the review found could be caught by lint rules scoped to test files (Biome's `noExplicitAny`, and a rule of our own for `fireEvent`: see [linting](linting.md)). Until then, the standards are manual.
- **No coverage thresholds.** Coverage is scoped to `src/**` (stories excluded) but nothing prevents regressions. Consider `coverage.thresholds` once the numbers stabilise.

## History

The test suite was introduced via the plan in `docs/historical-plans/2026-08-30-testing-implementation-plan.md` (mock-stash package, conformance-vs-real-Stash, tiered strategy). That plan is frozen; this doc is the living reference.
