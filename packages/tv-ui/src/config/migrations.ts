import { TV_CONFIG_VERSION } from "../base/constants";
import { generateConfigId } from "../base/config-ids";
import type { ChannelConfig } from "../components/channels/channel-config";
import { keepOldPreset, standardPresetBeforeV10 } from "../helpers/gamepad/preset-changes";

type SavedState = Record<string, unknown>;

/** What brings settings saved by the version before up to each version, by changing them in place */
const migrations: Record<number, (state: SavedState) => void> = {
  1: (state) => {
    if ("audioMuted" in state) {
      state.volume = state.audioMuted ? 0 : 1;
      delete state.audioMuted;
    }
    if ("actionButtonsConfig" in state && Array.isArray(state.actionButtonsConfig)) {
      for (const button of state.actionButtonsConfig) {
        if (button.type === "mute") {
          button.type = "volume";
        }
      }
    }
  },
  2: (state) => {
    if ("actionButtonsConfig" in state && Array.isArray(state.actionButtonsConfig)) {
      const actionButtonStackConfig = state.actionButtonsConfig;
      state.actionButtonStackConfig = actionButtonStackConfig;
      delete state.actionButtonsConfig;
      for (const config of actionButtonStackConfig) {
        config.buttonType = config.type;
        config.type = "button";
      }
    }
  },
  3: (state) => {
    // The single selected filter and global randomise option became a list of channels with a per-source
    // randomise option (since gone: see version 8)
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
  },
  4: (state) => {
    // The letterboxing toggle became five zoom levels, and its button the zoom button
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
  },
  5: (state) => {
    // The feed overview's thumbnail size, a fraction of the screen's shorter side, became a width in px: worked
    // out on the screen it's first loaded on, so that device keeps the size it had
    if (typeof state.feedOverviewThumbnailSize === "number") {
      state.feedOverviewThumbnailWidth = Math.round(
        state.feedOverviewThumbnailSize * Math.min(window.innerWidth, window.innerHeight),
      );
    }
    delete state.feedOverviewThumbnailSize;
  },
  6: (state) => {
    // Forced landscape became the viewport rotation, which can turn the page either way: forced landscape was a
    // turn of 90° anticlockwise. Its button became the rotate button, and its shortcut action was renamed.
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
    const gamepadButtons = (state.gamepadMapping as { custom?: { buttons?: Record<string, unknown> } } | undefined)
      ?.custom?.buttons;
    if (gamepadButtons && typeof gamepadButtons === "object") {
      for (const [control, actions] of Object.entries(gamepadButtons)) {
        if (Array.isArray(actions)) {
          gamepadButtons[control] = actions.map((action) =>
            action === "toggle-landscape" ? "toggle-viewport-rotation" : action,
          );
        }
      }
    }
  },
  7: (state) => {
    // A UI auto-hide delay of 0, which was off, became hiding as soon as the mouse stops, with -1 off
    if (state.uiAutoHideDelay === 0) state.uiAutoHideDelay = -1;
  },
  8: (state) => {
    // A source's "randomise" option went, now that a channel's filter can be edited (and sorted randomly) itself.
    // An "all" source's became its sort, in its filter override; a Stash filter's is dropped, as keeping it would
    // mean changing the filter in Stash: the channel's in the filter's own order.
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
  },
  9: (state) => {
    // The channel settings' "Add channel from filter" section, which could be collapsed, became the "Add channel"
    // dialog
    delete state.otherFiltersExpanded;
  },
  10: (state) => {
    // LB became the standard gamepad preset's jump list, moving mute to RB. Someone used to it keeps it as it
    // was, with playback rates on the right stick, which did nothing before.
    keepOldPreset(state, "standard", standardPresetBeforeV10);
  },
  11: (state) => {
    // The pie that holding the video could open instead of the hold list went, and the option choosing it
    delete state.holdMenu;
  },
};

/**
 * Bring saved settings up to the current version, changing them in place.
 *
 * @see docs/state-and-config.md § "Migrations"
 */
export function migrateSettings(state: SavedState, savedVersion: number): SavedState {
  for (let version = savedVersion + 1; version <= TV_CONFIG_VERSION; version++) migrations[version]?.(state);
  return state;
}
