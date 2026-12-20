# Release Process

**Read this when:** writing commit messages, preparing a release, or touching versioning/deployment config.

---

## Commits

Commits follow **Conventional Commits**, enforced by Commitlint (`commitlint.config.ts`):

- Plain `wip` / `wip: ...` messages are allowed locally (ignored by commitlint except in PR CI and production release jobs)
- A Husky `commit-msg` hook (`.husky/commit-msg`) runs commitlint on every commit, amends included, so a bad message is caught before it's pushed. `yarn install` sets it up (the `prepare` script). CI's check runs before the build and tests, so a bad message pushed to `main` fails the whole run and nothing is released
- Releases are automated by Semantic Release on merge to `main` — release notes are generated from the commit history, so write commit messages accordingly

## Release Rules

Beyond the standard `feat` (minor) / `fix` + breaking (major/minor) behaviour, from `release.config.js`:

- `perf`, `ci`, `refactor`, `chore`, `style`, `wip`, and reverts also trigger **patch** releases
- `docs` triggers a release **only** when scoped `docs(in-app)` (i.e. changes to in-app documentation shown to users)
- `test` commits and anything scoped `no-release` never trigger a release

## Release Flow

1. Commit merged to `main` triggers Semantic Release
2. Version bumped in `package.json` and `packages/tv-plugin/source.yml` (by `scripts/update-version-number.ts`, run in CI before the build)
3. A version mismatch check runs in `prepareCmd` — the build fails if `package.json` doesn't match the release version
4. Plugin built to `packages/tv-plugin/dist/`
5. `scripts/deploy-to-stash-plugins.sh` deploys the built plugin to the `secondfolder/stash-plugins` repository (users install from there via Stash's plugin manager)

⚠️ The two versions must match: the running app compares its build-time version (from `package.json`) with the version Stash reports for the installed plugin (from `source.yml`) to tell the user an update is available (see [app updates](app-updates.md)).

CI's build job works out the next version before building, with a Semantic Release dry run (`scripts/update-version-number.ts`). Its separate release job runs once every test job has passed, and publishes the plugin exactly as the build job built it (passed along as the `plugin` artifact). If no commit since the last release triggers one (e.g. only `test` commits), CI still builds and tests, publishes nothing, and its release job notes "No publishable changes" in its summary rather than failing.

The website (stashtv.lewd.toys, with the demo) isn't released: it's deployed from main on every push once the tests pass, and each pull request gets a preview of it ([website](website.md) § "Deploying").

⚠️ Changing the release/versioning setup (`release.config.js`, version handling in `package.json` / `source.yml`) is an **ask first** area — releases are fully automated on merge to `main`.
