import path from "node:path";
import { fileURLToPath } from "node:url";

/** Where the demo library's media is built, and from (Node only: the build script, the Vite config and tests) */

export const MEDIA_LIBRARY_DIR = path.dirname(fileURLToPath(import.meta.url));
/** The downloaded films (gitignored) */
export const SOURCES_CACHE_DIR = path.join(MEDIA_LIBRARY_DIR, ".cache", "sources");
/** What `build-media.ts` makes (gitignored) */
export const MEDIA_BUILD_DIR = path.join(MEDIA_LIBRARY_DIR, "build");
/** The site's files from it: `media/…`, Vite's `publicDir` */
export const MEDIA_PUBLIC_DIR = path.join(MEDIA_BUILD_DIR, "public");
/** The clips' media facts, which the demo's fixtures are built from */
export const MEDIA_FACTS_FILE = path.join(MEDIA_BUILD_DIR, "media-facts.json");
