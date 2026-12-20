/** The React Select-formatted filter info used as a fallback if no saved
 * filters are available. */
export const DEFAULT_FILTER = {
  label: "Default",
  value: "default",
} as const;

/** The React Select-formatted filter info used as a fallback if no default
 * filter is available. */
export const FALLBACK_FILTER = {
  label: "All portrait scenes",
  value: "portrait",
} as const;

/** The number of items remaining in the queue before new item data is fetched.
 * */
export const ITEMS_BEFORE_END_ON_FETCH = 2 as const;

/**
 * How far past the start of a video, or of a looping video's loop, skipping back still goes past it rather than
 * stopping there: so a skip back made just after stopping there (or just after the video started) goes further.
 * @see docs/video-player.md § "Gestures"
 */
export const SKIP_BACK_GRACE_SECONDS = 2;

export const PLUGIN_CONFIG_PROPERTY = {
  DEFAULT_FILTER_ID: "defaultFilterID",
  SUBTITLE_LANGUAGE: "subtitleLanguage",
} as const;

export const PLUGIN_NAMESPACE = "stash-tv" as const;

/**
 * The key the tvConfig store is persisted under in Stash TV's plugin config. Kept here rather than in the store so the
 * plugin can read it without bundling the store, which would otherwise start up inside every Stash page.
 */
export const TV_CONFIG_STORAGE_KEY = "app-state";

/**
 * The version of the tvConfig store's persisted state, which its migrations bring older saves up to (see
 * docs/state-and-config.md § "Migrations"). Here rather than in the store so others can write a config the store will
 * read as current, without bundling the store: the website's demo does, for its pre-made channels.
 */
export const TV_CONFIG_VERSION = 9;

/**
 * Whether this is the website's demo of Stash TV (built by `packages/website` with `VITE_STASH_TV_DEMO`), talking to
 * the mock Stash running in the page rather than a real one. A constant, so the plugin's build drops what's only for
 * the demo. See docs/website.md § "Demo mode in the app".
 */
export const isDemo = import.meta.env.VITE_STASH_TV_DEMO === "true";

/**
 * Sent on `window` just before "Reset demo" clears the demo's saved data and reloads, so the demo's entry stops saving
 * its mock's data: a save landing after the clear would bring the old data back.
 */
export const DEMO_RESET_EVENT = "stash-tv-demo-reset";

/**
 * The URL params Stash describes a scene page's queue with: a filter's (sort, search, criteria and page), or
 * hand-picked scenes' ids. The plugin opens Stash TV with them to show the queue (see `getStashQueue`).
 */
export const STASH_QUEUE_PARAMS = ["qsort", "qsortd", "qfq", "qfc", "qfp", "qs"];

/** The URL param the plugin passes the scene Stash was playing from the queue in, for the feed to start at */
export const STASH_QUEUE_SCENE_PARAM = "scene";

/**
 * The URL params Stash's own filter query string is made of (the same ones a native Scenes or Scene Markers page URL
 * has). Another plugin can link into the feed with a filter in this format (see `getQueryStringFilter`).
 */
export const QUERY_STRING_FILTER_PARAMS = ["c", "sortby", "sortdir", "disp", "q", "p", "z", "perPage"];

/**
 * The URL param saying whether the query string filter is for scenes or scene markers, since Stash's own filter
 * query-string format doesn't say on its own. Scenes is the default.
 */
export const QUERY_STRING_FILTER_ENTITY_TYPE_PARAM = "tvEntityType";

export const proxyPrefix = "/stash";

/** Values a playback position option's `label` or `shortLabel` can be built
 * from when it's a function, so it can describe the current settings. */
export type PlaybackPositionLabelContext = {
  /** `tvConfig.playLength` formatted for display */
  formattedDuration: string,
};

/** The options for where scene playback starts (`tvConfig.startPosition`), in
 * the order they're offered in settings and cycled through by the start point
 * action button. `shortLabel` is shown beside that button. Read them through
 * `usePlaybackPositionOptions()`, which resolves function labels and short labels. */
export const START_POSITION_OPTIONS = [
  { value: 'resume', label: 'Resume from last played position', shortLabel: 'Resume' },
  { value: 'beginning', label: 'Play from the beginning', shortLabel: 'Beginning' },
  { value: 'random', label: 'Start at a random marker (or position if none)', shortLabel: 'Random marker/time' },
] as const;

/** The options for where scene playback ends (`tvConfig.endPosition`), in the
 * order they're offered in settings and cycled through by the end point action
 * button. `shortLabel` is shown beside that button. Read them through
 * `usePlaybackPositionOptions()`, which resolves function labels and short labels. */
export const END_POSITION_OPTIONS = [
  { value: 'video-end', label: 'Play till end', shortLabel: 'End' },
  { value: 'fixed-length', label: ({formattedDuration}: PlaybackPositionLabelContext) => `Play for ${formattedDuration}`, shortLabel: ({formattedDuration}: PlaybackPositionLabelContext) => `After ${formattedDuration}` },
  { value: 'random-length', label: 'Play for random length of time', shortLabel: 'Random end' },
] as const;

/** The UI controls (and the panels they open) that keep the UI showing while a mouse rests over them, and whose click
 * is swallowed when the press that made it woke the UI (see `useUiAutoHide`) */
export const UI_CONTROLS_SELECTOR = [
  ".hide-on-ui-hide",
  ".dim-on-ui-hide",
  ".vjs-control-bar",
  ".SceneInfo.active",
  ".folder-contents-popover",
  ".PopoverPanel",
  ".EntityPopover",
].join(", ");
