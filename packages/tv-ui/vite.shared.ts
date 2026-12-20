import type { RollupLog, LoggingFunction } from "rollup";

/**
 * Rollup's warnings, less the ones a build of tv-ui always prints. Shared by tv-ui's build and the website's
 * (`packages/website/vite.config.ts`), which builds tv-ui for the demo.
 */
export function onRollupWarning(warning: RollupLog, warn: LoggingFunction) {
  // framer-motion and Radix mark their modules "use client", for React Server Components, which a client-only
  // bundle ignores. Each would otherwise print a warning, burying any that matter.
  if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes('"use client"')) return;
  // Rollup's attempt to point those warnings at the original source
  if (warning.code === "SOURCEMAP_ERROR") return;
  warn(warning);
}
