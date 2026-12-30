import type { LogLevel } from "@logtape/logtape";
import { defaultLogLevel } from "../base/logging";
import type { END_POSITION_OPTIONS, START_POSITION_OPTIONS } from "../base/constants";
import type { ActionButtonStackConfig } from "../components/action-buttons/ActionButtonStack";
import type { ChannelConfig, StartupChannel } from "../components/channels/channel-config";
import type { RecentSearch } from "../components/SearchPalette/search-history";
import { defaultSceneInfoLayout } from "../components/slide/SceneInfo/default-layout";
import type { SceneInfoFieldOptionsConfig, SceneInfoLayout } from "../components/slide/SceneInfo/scene-info-config";
import type { ShortcutBindingOverrides } from "../helpers/keyboard-shortcuts/definitions";
import type { GamepadMapping } from "../helpers/gamepad/bindings";
import type { ControllerLayout } from "../helpers/gamepad/controls";
import { DEFAULT_VIDEO_ZOOM_LEVEL, type VideoZoomLevel } from "../helpers/video-zoom";
import type { Rotation } from "../helpers/viewport-rotation";

export type DebuggingInfo = "render-debugging" | "onscreen-info" | "virtualizer-debugging";

/** Every setting, whichever of its homes it's saved in (see docs/state-and-config.md § "Hybrid Storage") */
export type TvConfig = {
  volume: number;
  showSubtitles: boolean;
  /** The language (an ISO 639-1 code) a scene's subtitles are shown in, or undefined if none's been chosen */
  subtitleLanguage?: string;
  /** The zoom level the user picked, which each video uses if it suits it (see docs/video-player.md § "Zoom") */
  videoZoomLevel: VideoZoomLevel;
  looping: boolean;
  uiVisible: boolean;
  /** Seconds a mouse user must be idle before the UI fades out (see `useUiAutoHide`): 0 as soon as the mouse stops, -1 off */
  uiAutoHideDelay: number;
  /** How wide the feed overview's thumbnails are, in px, the same on every device (see docs/thumbnail-panels.md § "Feed overview") */
  feedOverviewThumbnailWidth: number;
  /** How wide the timeline's frames are, in px, the same on every device (see docs/thumbnail-panels.md § "Timeline frames") */
  timelineFrameWidth: number;
  /** How many of the video's frames the timeline shows: all (1), or one for every two, three... */
  timelineFrameStep: number;
  crtEffect: boolean;
  crtEffectStrength: number;
  scenePreviewOnly: boolean;
  markerPreviewOnly: boolean;
  // Label of the stream Stash TV should prefer playing, matching Stash's stream labels
  // (e.g. "HLS Full HD (1080p)"). Undefined means the default (direct) stream.
  preferredStreamLabel?: string;
  onlyShowMatchingOrientation: boolean;
  maxMedia: undefined | number;
  autoPlay: boolean;
  startPosition: (typeof START_POSITION_OPTIONS)[number]["value"];
  endPosition: (typeof END_POSITION_OPTIONS)[number]["value"];
  playLength?: number;
  pageSize: number;
  mediaItemsModifierFunction?: string;
  minPlayLength?: number;
  maxPlayLength?: number;
  showGuideOverlay?: boolean;
  leftHandedUi?: boolean;
  actionButtonStackConfig: ActionButtonStackConfig[];
  /** Which fields the scene info panel shows, on which lines */
  sceneInfoLayout: SceneInfoLayout;
  /** How the scene info panel shows the fields that can be shown more than one way, where they've been set */
  sceneInfoFieldOptions: SceneInfoFieldOptionsConfig;
  /** The saved channels. Temporary ones, never persisted, are globalState's `temporaryChannels` (see docs/channels.md) */
  channels: ChannelConfig[];
  /** Which channel the feed shows when Stash TV loads */
  startupChannel: StartupChannel;
  lastViewedChannelId?: string;
  /** What was last picked in the search, the latest first (see docs/search.md § "Recent searches") */
  recentSearches: RecentSearch[];
  /** The keyboard shortcuts the user has changed from their defaults (see docs/keyboard-shortcuts.md) */
  keyboardShortcuts: ShortcutBindingOverrides;
  /** What a gamepad's controls do: a preset's mapping, or the user's own (see docs/gamepad.md) */
  gamepadMapping: GamepadMapping;
  /**
   * Whether a gamepad has ever been connected, so a preset changed later stays as it was for someone used to it (see
   * docs/gamepad.md § "Changing a preset")
   */
  gamepadUsed: boolean;
  // Device specific state
  /** How far the whole page is turned, in degrees clockwise (see docs/state-and-config.md § "Viewport rotation") */
  viewportRotation: Rotation;
  /** A pretend gamepad connected for trying gamepad support without one (see `useFakeGamepad`), or null for none */
  fakeGamepad: ControllerLayout | null;
  // Developer options
  showDevOptions: boolean;
  renderedMediaItemsBuffer: number;
  logLevel: LogLevel;
  loggersToShow: (readonly string[])[];
  loggersToHide: (readonly string[])[];
  showDebuggingInfo: DebuggingInfo[];
  videoJsEventsToLog: readonly string[];
  playbackRate: number;
};

export const defaults = {
  volume: 0,
  showSubtitles: false,
  subtitleLanguage: undefined,
  videoZoomLevel: DEFAULT_VIDEO_ZOOM_LEVEL,
  viewportRotation: 0,
  fakeGamepad: null,
  looping: false,
  uiVisible: true,
  uiAutoHideDelay: 3,
  feedOverviewThumbnailWidth: 200,
  timelineFrameWidth: 120,
  timelineFrameStep: 1,
  crtEffect: false,
  crtEffectStrength: 1,
  scenePreviewOnly: false,
  markerPreviewOnly: false,
  preferredStreamLabel: undefined,
  onlyShowMatchingOrientation: false,
  maxMedia: undefined,
  autoPlay: true,
  startPosition: "resume",
  endPosition: "video-end",
  showGuideOverlay: true,
  showDevOptions: false,
  logLevel: defaultLogLevel,
  pageSize: 5,
  loggersToShow: [],
  loggersToHide: [],
  showDebuggingInfo: [],
  renderedMediaItemsBuffer: 2,
  videoJsEventsToLog: [],
  actionButtonStackConfig: [
    { id: "1", type: "button", buttonType: "ui-visibility", pinned: true },
    { id: "2", type: "button", buttonType: "settings", pinned: false },
    { id: "3", type: "button", buttonType: "show-scene-info", pinned: false },
    {
      id: "12",
      type: "folder",
      pinned: false,
      contents: [
        { id: "12.1", type: "button", buttonType: "rate-scene", pinned: false },
        { id: "12.2", type: "button", buttonType: "o-counter", pinned: false },
        { id: "12.3", type: "button", buttonType: "set-organized", pinned: false },
        { id: "12.4", type: "button", buttonType: "edit-tags", pinned: false, pinnedTagIds: [] },
        { id: "12.5", type: "button", buttonType: "delete-media-item", pinned: false },
      ],
    },
    { id: "6", type: "button", buttonType: "rotate", pinned: false },
    { id: "8", type: "button", buttonType: "volume", pinned: false },
    { id: "9", type: "button", buttonType: "zoom", pinned: false },
    { id: "14", type: "button", buttonType: "change-channel", pinned: false },
    { id: "15", type: "button", buttonType: "search", pinned: false },
    {
      id: "13",
      type: "folder",
      pinned: false,
      contents: [
        { id: "13.1", type: "button", buttonType: "loop", pinned: false },
        { id: "13.2", type: "button", buttonType: "playback-rate", pinned: false },
        { id: "13.3", type: "button", buttonType: "subtitles", pinned: false },
        { id: "13.4", type: "button", buttonType: "fullscreen", pinned: false },
        { id: "13.5", type: "button", buttonType: "resolution", pinned: false },
        { id: "13.6", type: "button", buttonType: "timeline-frames", pinned: false },
      ],
    },
  ],
  sceneInfoLayout: defaultSceneInfoLayout,
  sceneInfoFieldOptions: {},
  // New users start with one channel showing every scene
  channels: [{ id: "all-scenes", sources: [{ type: "all", entityType: "scene" }] }],
  startupChannel: "last-viewed",
  recentSearches: [],
  keyboardShortcuts: {},
  gamepadMapping: { preset: "standard", custom: null },
  gamepadUsed: false,
  playbackRate: 1,
} satisfies TvConfig;

/** The settings kept on the device rather than in Stash, as they suit only it */
export const deviceSettings: readonly (keyof TvConfig)[] = [
  "viewportRotation",
  "fakeGamepad",
  // The thumbnail panels' sliders: what suits a phone doesn't suit a desktop
  "feedOverviewThumbnailWidth",
  "timelineFrameWidth",
  "timelineFrameStep",
];

/**
 * The settings with a key of their own in the plugin's config in Stash, beside the one the rest are saved together in:
 * they're from before there was one
 */
export const separatelySavedSettings: readonly (keyof TvConfig)[] = ["subtitleLanguage"];
