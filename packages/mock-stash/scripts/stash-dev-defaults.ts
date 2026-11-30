/**
 * Where `yarn stash:dev`'s Stash listens unless `--port` says otherwise: not 9999, Stash's own default, where a real
 * Stash on the same machine may be. Shared with `yarn dev:seeded` (scripts/dev-seeded.ts at the repo root).
 *
 * @see docs/testing-mock-stash.md § "A seeded Stash to develop against"
 */
export const STASH_DEV_DEFAULT_PORT = 9899;
