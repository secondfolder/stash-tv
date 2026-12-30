import { create } from "zustand";
import { type TypedActions, typedActions } from "./typed-actions";
import { RatingSystemType } from "stash-ui/dist/src/utils/rating";

/** The sections of the settings panel, each a tab (see `SETTINGS_SECTIONS`) */
export type SettingsSection =
  "channels" | "media-player" | "ui" | "keyboard-shortcuts" | "gamepad" | "help" | "developer-options";

type GlobalState = {
  showSettings: boolean;
  /**
   * The settings panel's tab that's open. If it isn't shown (e.g. the game controller's, with none connected), the
   * first tab is open instead
   */
  settingsSection: SettingsSection;
  /**
   * Whether the feed's squeezed into the room beside the settings drawer, rather than covered by it (see SideDrawer's
   * `besideFeed`): only when there's room for it
   */
  feedBesideDrawer: boolean;
  sceneInfoOpen: boolean;
  /** Whether the search palette is open */
  searchOpen: boolean;
  /** Whether a keyboard shortcut's key is being recorded in the settings, when no shortcut may fire */
  recordingShortcut: boolean;
  /**
   * Stash's rating system, kept here (by `useSyncRatingSystem`, from Stash's configuration) for the keyboard shortcuts,
   * which are matched outside React
   */
  ratingSystem: RatingSystemType;
  /** The media item of the feed's current slide, set by `VideoScroller` */
  currentMediaItemId: string | null;
  /**
   * The media item whose slide's UI is faded out because the user went idle while it was current (see
   * `useUiAutoHide`), or null. Separate from tvConfig's `uiVisible`, the user's own choice: what's shown is
   * `useUiVisible().shown`
   */
  uiIdleMediaItemId: string | null;
  /** Whether the guide's closing: the app's growing back, with the guide (`tvConfig.showGuideOverlay`) open until it has */
  guideClosing: boolean;
  /** Whether the guide's hidden the app, for a list on a phone: shortcuts do nothing then, as it'd be out of sight */
  appHidden: boolean;
  /** A page the guide's been asked to go to, until it has (see `openGuide()`) */
  guidePageToOpen: GuideScreenId | null;
  /** Where the guide wants the scaled app, for the page of it that's shown (see `useGuideFrame()`) */
  guideLayout: GuideLayout;
  /**
   * Whether the last press (perhaps still under way) brought back an auto-hidden UI, so it does nothing to the control
   * it's on: set by `useUiAutoHide`
   */
  pressWokeUi: boolean;
  /**
   * The slide (by its media item) whose timeline is being moved through by seeking or jumping, or was a moment ago, and
   * whether it's still seeking: set by `useTimelineUse`, a new object each time it's used, or null. It keeps the UI from
   * auto-hiding
   */
  timelineUse: { mediaItemId: string; seeking: boolean } | null;
  /**
   * The thumbnail panel that's open, if any: the feed overview, as some number of columns or the grid filling the
   * screen, or the timeline frames. Only one is open at a time (see docs/thumbnail-panels.md § "Levels")
   */
  thumbnailPanel: ThumbnailPanelState;
  /** The volume before the last mute, which unmuting goes back to (see `toggleMute`) */
  volumeBeforeMute: number;
  tvConfigLoaded: boolean;
  /** Why tvConfig couldn't be loaded, if it couldn't: it stays unloaded, so nothing's saved over what's in Stash */
  tvConfigError: TvConfigError | null;
  /** Why the last save of tvConfig to Stash failed, or null if it didn't: what it was saving goes with the next */
  configSaveError: string | null;
};

export type GuideScreenId = "watching" | "gestures" | "channels" | "overview" | "settings" | "shortcuts";

/** @see docs/guide.md § "Layouts" */
export type GuideLayout = {
  /**
   * Beside or below the app, where its notes go: on both sides of it, all on the side the app's buttons and panels are
   * on (away from which it's moved), or all below it. With a `list` in place of notes, the app makes way for that,
   * smaller
   */
  notes: "both-sides" | "buttons-side" | "below" | "list";
  /** What's in a row right above the app: a line about it, or buttons for the page's steps */
  row?: "caption" | "steps";
  /** Whether any of its notes needs more room than most, where they're shown one at a time */
  longNotes?: boolean;
};

export type TvConfigError = {
  message: string;
  /** `request`: Stash couldn't be asked, so trying again may work. `unreadable`: what's saved can't be used as it is */
  kind: "request" | "unreadable";
};

export type ThumbnailPanelState = { kind: "feed"; columns: number | "grid" } | { kind: "timeline" } | null;

const defaults = {
  showSettings: false,
  settingsSection: "channels",
  feedBesideDrawer: false,
  sceneInfoOpen: false,
  searchOpen: false,
  recordingShortcut: false,
  ratingSystem: RatingSystemType.Stars,
  currentMediaItemId: null,
  uiIdleMediaItemId: null,
  guideClosing: false,
  appHidden: false,
  guidePageToOpen: null,
  guideLayout: { notes: "both-sides" },
  pressWokeUi: false,
  timelineUse: null,
  thumbnailPanel: null,
  volumeBeforeMute: 1,
  tvConfigLoaded: false,
  tvConfigError: null,
  configSaveError: null,
} satisfies GlobalState;

export const useGlobalState = create<GlobalState & TypedActions<GlobalState, typeof defaults>>()((set, get) => ({
  ...defaults,
  ...typedActions<GlobalState, typeof defaults>({
    set,
    get,
    defaults,
    canSet: (propName) => get().tvConfigLoaded || propName === "tvConfigLoaded",
  }),
}));
