/**
 * Whether this is the website's demo of Stash TV (built by `packages/website` with `VITE_STASH_TV_DEMO`), talking to
 * the mock Stash running in the page rather than a real one. A constant, so the plugin's build drops what's only for
 * the demo. See docs/website.md § "Demo mode in the app".
 *
 * ⚠️ In a module of its own, not `./index.ts`: tv-ui's `vite.config.ts` imports that, and `import.meta.env` doesn't
 * exist when Vite loads its config.
 */
export const isDemo = import.meta.env.VITE_STASH_TV_DEMO === "true";
