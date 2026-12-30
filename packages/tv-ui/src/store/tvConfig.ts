import type { LogLevel } from "@logtape/logtape";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { defaultLogLevel } from "../helpers/logging";
import { StashConfigRequestError, stashConfigStorage } from "../helpers/stash-config-storage";
import { useGlobalState } from "./globalState";
import type { ActionButtonStackConfig } from "../components/action-buttons/ActionButtonStack";
import type { ChannelConfig, StartupChannel } from "../components/channels/channel-config";
import { generateConfigId } from "../helpers/config-ids";
import {
  type END_POSITION_OPTIONS,
  type START_POSITION_OPTIONS,
  TV_CONFIG_STORAGE_KEY,
  TV_CONFIG_VERSION,
} from "../constants";
import type { RecentSearch } from "../components/SearchPalette/search-history";
import { defaultSceneInfoLayout } from "../components/slide/SceneInfo/default-layout";
import type { SceneInfoFieldOptionsConfig, SceneInfoLayout } from "../components/slide/SceneInfo/scene-info-config";
import type { ShortcutBindingOverrides } from "../helpers/keyboard-shortcuts/definitions";
import { keepOldPreset, standardPresetBeforeV10 } from "../helpers/gamepad/preset-changes";
import type { GamepadMapping } from "../helpers/gamepad/bindings";
import type { ControllerLayout } from "../helpers/gamepad/controls";
import { DEFAULT_VIDEO_ZOOM_LEVEL, type VideoZoomLevel } from "../helpers/video-zoom";
import type { Rotation } from "../helpers/viewport-rotation";
export type DebuggingInfo = "render-debugging" | "onscreen-info" | "virtualizer-debugging";

type TvConfig = {
  volume: number;
  showSubtitles: boolean;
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

type AppAction = {
  set: <PropName extends keyof TvConfig>(
    propName: PropName,
    value: TvConfig[PropName] | ((prev: TvConfig[PropName]) => TvConfig[PropName]),
  ) => void;
  get: <PropName extends keyof TvConfig>(propName: PropName) => TvConfig[PropName];
  setToDefault: <PropName extends keyof typeof defaults>(propName: PropName) => void;
  getDefault: <PropName extends keyof typeof defaults>(propName: PropName) => (typeof defaults)[PropName];
};

const defaults = {
  volume: 0,
  showSubtitles: false,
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

// Keys that should be stored in localStorage (device-specific)
const localStorageKeys: (keyof TvConfig)[] = [
  "viewportRotation",
  "fakeGamepad",
  // The thumbnail panels' sliders: what suits a phone doesn't suit a desktop
  "feedOverviewThumbnailWidth",
  "timelineFrameWidth",
  "timelineFrameStep",
];

type SavedConfig = { state?: Record<string, unknown>; version?: number };

/** What's saved, throwing if it isn't a config, so it isn't mistaken for having none and saved over */
function parseSaved(saved: string): SavedConfig {
  const parsed: unknown = JSON.parse(saved);
  const state = typeof parsed === "object" && parsed !== null && "state" in parsed ? parsed.state : null;
  if (typeof state !== "object" || state === null || Array.isArray(state))
    throw new Error("The saved settings aren't in a form Stash TV can read");
  return parsed as SavedConfig;
}

/** The few settings kept on the device aren't worth keeping the app from loading for, so ones that can't be read are lost */
function parseSavedOnDevice(saved: string): SavedConfig {
  try {
    return parseSaved(saved);
  } catch (error) {
    console.error("Ignoring the settings saved on this device, as they can't be read", error);
    return {};
  }
}

// Custom storage that routes keys to different storage backends
const createHybridStorage = () => {
  const stashStorage = stashConfigStorage;
  const browserStorage = localStorage;

  return {
    getItem: async (name: string) => {
      // Try to get from both storages and merge
      const [stashData, localData] = await Promise.all([
        stashStorage.getItem(name),
        Promise.resolve(browserStorage.getItem(`${name}-local`)),
      ]);

      if (!stashData && !localData) return null;

      const stash = stashData ? parseSaved(stashData) : {};
      const local = localData ? parseSavedOnDevice(localData) : {};

      return JSON.stringify({
        state: { ...stash.state, ...local.state },
        // The version is saved beside the state, not in it. Reading it from the state once made every migration run
        // on every load.
        version: stash.version ?? local.version ?? 0,
      });
    },
    setItem: async (name: string, value: string) => {
      const parsed = JSON.parse(value);
      const state = parsed.state;

      // Split state into stash and local storage portions
      const stashState: Record<string, any> = {};
      const localState: Record<string, any> = {};

      for (const [key, val] of Object.entries(state)) {
        if (localStorageKeys.includes(key as keyof TvConfig)) {
          localState[key] = val;
        } else {
          stashState[key] = val;
        }
      }

      // Save to respective storages in parallel
      const promises: Promise<any>[] = [];
      if (Object.keys(stashState).length > 0) {
        promises.push(stashStorage.setItem(name, JSON.stringify({ ...parsed, state: stashState })));
      }
      if (Object.keys(localState).length > 0) {
        promises.push(
          Promise.resolve(browserStorage.setItem(`${name}-local`, JSON.stringify({ ...parsed, state: localState }))),
        );
      }
      await Promise.all(promises);
    },
    removeItem: async (name: string) => {
      await Promise.all([stashStorage.removeItem(name), Promise.resolve(browserStorage.removeItem(`${name}-local`))]);
    },
  };
};

export const useTvConfig = create<TvConfig & AppAction>()(
  persist(
    (set, get) => ({
      ...defaults,
      set: <PropName extends keyof TvConfig>(
        propName: PropName,
        value: TvConfig[PropName] | ((prev: TvConfig[PropName]) => TvConfig[PropName]),
      ) => {
        if (!useGlobalState.getState().tvConfigLoaded) {
          console.warn(`Tried to set ${propName} to "${value}" before config was loaded`);
          return;
        }
        const previousValue = get()[propName];
        const resolvedValue = typeof value === "function" ? value(previousValue) : value;
        // For enableRenderDebugging we also save the enableRenderDebugging option separately in localStorage
        // so so that it can be read by renderDebugger.ts at the very start of the app before we've received the store
        // state from stash.
        if (propName === "showDebuggingInfo") {
          const enableRenderDebugging = (resolvedValue as TvConfig["showDebuggingInfo"]).includes("render-debugging");
          const previousEnableRenderDebugging = localStorage.getItem("enableRenderDebugging") === "true";
          // We reload since renderDebugger.ts must be initialised at app start
          if (previousEnableRenderDebugging !== enableRenderDebugging) {
            // Allow time for zustand to save new state
            setTimeout(() => {
              localStorage.setItem("enableRenderDebugging", JSON.stringify(enableRenderDebugging));
              window.location.reload();
            }, 300);
          }
        }
        // Every `set` of zustand's saves the whole config to Stash, changed or not
        if (Object.is(resolvedValue, previousValue)) return;
        set({ [propName]: resolvedValue });
      },
      setToDefault: <PropName extends keyof typeof defaults>(propName: PropName) => {
        if (!useGlobalState.getState().tvConfigLoaded) {
          console.warn(`Tried to set ${propName} to default before store was loaded`);
          return;
        }
        if (Object.is(get()[propName], defaults[propName])) return;
        set({ [propName]: defaults[propName] });
      },
      getDefault: <PropName extends keyof typeof defaults>(propName: PropName) => {
        return defaults[propName];
      },
      get: <PropName extends keyof TvConfig>(propName: PropName) => {
        return get()[propName];
      },
    }),
    {
      name: TV_CONFIG_STORAGE_KEY,
      storage: createJSONStorage(() => createHybridStorage()),
      onRehydrateStorage: () => (_state, error) => {
        if (!error) {
          useGlobalState.setState({ tvConfigLoaded: true, tvConfigError: null });
          return;
        }
        // Left unloaded, so that nothing can be saved: it would replace the settings in Stash with the defaults
        console.error("Couldn't load Stash TV's settings", error);
        useGlobalState.setState({
          tvConfigError: {
            message: error instanceof Error ? error.message : String(error),
            kind: error instanceof StashConfigRequestError ? "request" : "unreadable",
          },
        });
      },
      version: TV_CONFIG_VERSION,
      migrate: (persistedState, version) => {
        if (version === 0 && persistedState && typeof persistedState === "object") {
          if ("audioMuted" in persistedState) {
            // @ts-expect-error -- we're going to add the volume property
            persistedState.volume = persistedState.audioMuted ? 0 : 1;
            delete persistedState.audioMuted;
          }
          if ("actionButtonsConfig" in persistedState && Array.isArray(persistedState.actionButtonsConfig)) {
            for (const button of persistedState.actionButtonsConfig) {
              if (button.type === "mute") {
                button.type = "volume";
              }
            }
          }
        }
        if (version < 2 && persistedState && typeof persistedState === "object") {
          if ("actionButtonsConfig" in persistedState && Array.isArray(persistedState.actionButtonsConfig)) {
            const actionButtonStackConfig = persistedState.actionButtonsConfig;
            // @ts-expect-error -- we know actionButtonStackConfig doesn't exist in the type, we're trying to add it
            persistedState.actionButtonStackConfig = actionButtonStackConfig;
            delete persistedState.actionButtonsConfig;
            for (const config of actionButtonStackConfig) {
              config.buttonType = config.type;
              config.type = "button";
            }
          }
        }
        if (version < 3 && persistedState && typeof persistedState === "object") {
          // The single selected filter and global randomise option became a list of channels with a per-source
          // randomise option (since gone: see version 8)
          const state = persistedState as Record<string, unknown>;
          if (typeof state.currentFilterId === "string" && state.currentFilterId) {
            const channel: ChannelConfig = {
              id: generateConfigId(),
              sources: [{ type: "stash-saved-filter", savedFilterId: state.currentFilterId }],
            };
            state.channels = [channel];
            state.lastViewedChannelId = channel.id;
          }
          delete state.currentFilterId;
          delete state.isRandomised;
        }
        if (version < 4 && persistedState && typeof persistedState === "object") {
          // The letterboxing toggle became five zoom levels, and its button the zoom button
          const state = persistedState as Record<string, unknown>;
          if ("letterboxing" in state) {
            state.videoZoomLevel = state.letterboxing ? 3 : 5;
            delete state.letterboxing;
          }
          const renameButtons = (items: unknown) => {
            if (!Array.isArray(items)) return;
            for (const item of items) {
              if (item?.buttonType === "letterboxing") item.buttonType = "zoom";
              renameButtons(item?.contents);
            }
          };
          renameButtons(state.actionButtonStackConfig);
        }
        if (version < 5 && persistedState && typeof persistedState === "object") {
          // The feed overview's thumbnail size, a fraction of the screen's shorter side, became a width in px: worked
          // out on the screen it's first loaded on, so that device keeps the size it had
          const state = persistedState as Record<string, unknown>;
          if (typeof state.feedOverviewThumbnailSize === "number") {
            state.feedOverviewThumbnailWidth = Math.round(
              state.feedOverviewThumbnailSize * Math.min(window.innerWidth, window.innerHeight),
            );
          }
          delete state.feedOverviewThumbnailSize;
        }
        if (version < 6 && persistedState && typeof persistedState === "object") {
          // Forced landscape became the viewport rotation, which can turn the page either way: forced landscape was a
          // turn of 90° anticlockwise. Its button became the rotate button, and its shortcut action was renamed.
          const state = persistedState as Record<string, unknown>;
          if ("forceLandscape" in state) {
            state.viewportRotation = state.forceLandscape ? 270 : 0;
            delete state.forceLandscape;
          }
          const renameButtons = (items: unknown) => {
            if (!Array.isArray(items)) return;
            for (const item of items) {
              if (item?.buttonType === "force-landscape") item.buttonType = "rotate";
              renameButtons(item?.contents);
            }
          };
          renameButtons(state.actionButtonStackConfig);
          const shortcuts = state.keyboardShortcuts as Record<string, unknown> | undefined;
          if (shortcuts && typeof shortcuts === "object" && "toggle-landscape" in shortcuts) {
            shortcuts["toggle-viewport-rotation"] = shortcuts["toggle-landscape"];
            delete shortcuts["toggle-landscape"];
          }
          const gamepadButtons = (
            state.gamepadMapping as { custom?: { buttons?: Record<string, unknown> } } | undefined
          )?.custom?.buttons;
          if (gamepadButtons && typeof gamepadButtons === "object") {
            for (const [control, actions] of Object.entries(gamepadButtons)) {
              if (Array.isArray(actions)) {
                gamepadButtons[control] = actions.map((action) =>
                  action === "toggle-landscape" ? "toggle-viewport-rotation" : action,
                );
              }
            }
          }
        }
        if (version < 7 && persistedState && typeof persistedState === "object") {
          // A UI auto-hide delay of 0, which was off, became hiding as soon as the mouse stops, with -1 off
          const state = persistedState as Record<string, unknown>;
          if (state.uiAutoHideDelay === 0) state.uiAutoHideDelay = -1;
        }
        if (version < 8 && persistedState && typeof persistedState === "object") {
          // A source's "randomise" option went, now that a channel's filter can be edited (and sorted randomly) itself.
          // An "all" source's became its sort, in its filter override; a Stash filter's is dropped, as keeping it would
          // mean changing the filter in Stash: the channel's in the filter's own order.
          const state = persistedState as Record<string, unknown>;
          if (Array.isArray(state.channels)) {
            for (const channel of state.channels) {
              for (const source of Array.isArray(channel?.sources) ? channel.sources : []) {
                if (source?.type === "all" && source.randomise) {
                  source.filterOverride = { find_filter: { sort: "random" } };
                }
                delete source?.randomise;
              }
            }
          }
        }
        if (version < 9 && persistedState && typeof persistedState === "object") {
          // The channel settings' "Add channel from filter" section, which could be collapsed, became the "Add channel"
          // dialog
          delete (persistedState as Record<string, unknown>).otherFiltersExpanded;
        }

        if (version < 10 && persistedState && typeof persistedState === "object") {
          const state = persistedState as Record<string, unknown>;
          // LB became the standard gamepad preset's jump list, moving mute to RB. Someone used to it keeps it as it
          // was, with playback rates on the right stick, which did nothing before.
          keepOldPreset(state, "standard", standardPresetBeforeV10);
        }
        if (version < 11 && persistedState && typeof persistedState === "object") {
          // The pie that holding the video could open instead of the hold list went, and the option choosing it
          delete (persistedState as Record<string, unknown>).holdMenu;
        }
        return persistedState;
      },
    },
  ),
);

/** Try again to load the settings after they couldn't be, resolving once they have or haven't (see `tvConfigError`) */
export async function reloadTvConfig() {
  await useTvConfig.persist.rehydrate();
}
