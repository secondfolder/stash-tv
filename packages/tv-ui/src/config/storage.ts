import type { PersistStorage, StorageValue } from "zustand/middleware";
import { TV_CONFIG_STORAGE_KEY, TV_CONFIG_VERSION } from "../base/constants";
import { migrateSettings } from "./migrations";
import { changePluginConfig, loadPluginConfig, type PluginConfig } from "./plugin-config";
import { defaults, deviceSettings, separatelySavedSettings } from "./settings";

type Settings = Record<string, unknown>;
type SavedSettings = { state: Settings; version?: number };

const deviceStorageKey = `${TV_CONFIG_STORAGE_KEY}-local`;

const isOneOf = (settings: readonly string[]) => (name: string) => settings.includes(name);
const isDeviceSetting = isOneOf(deviceSettings);
const isSeparatelySaved = isOneOf(separatelySavedSettings);

const pick = (settings: Settings, include: (name: string) => boolean): Settings =>
  Object.fromEntries(Object.entries(settings).filter(([name]) => include(name)));

/** What's saved, throwing if it isn't settings, so it isn't mistaken for having none and saved over */
function parseSaved(saved: string): SavedSettings {
  const parsed: unknown = JSON.parse(saved);
  const state = typeof parsed === "object" && parsed !== null && "state" in parsed ? parsed.state : null;
  if (typeof state !== "object" || state === null || Array.isArray(state))
    throw new Error("The saved settings aren't in a form Stash TV can read");
  return parsed as SavedSettings;
}

function savedInStash(config: PluginConfig): SavedSettings | null {
  const saved = config[TV_CONFIG_STORAGE_KEY];
  return saved ? parseSaved(String(saved)) : null;
}

/** The few settings kept on the device aren't worth keeping the app from loading for, so ones that can't be read are lost */
function savedOnDevice(): SavedSettings | null {
  const saved = localStorage.getItem(deviceStorageKey);
  if (!saved) return null;
  try {
    return parseSaved(saved);
  } catch (error) {
    console.error("Ignoring the settings saved on this device, as they can't be read", error);
    return null;
  }
}

/** The config in Stash with some settings changed, and the rest as they're saved there, whoever saved them */
function withSettingsChanged(config: PluginConfig, changed: Settings): PluginConfig {
  const saved = savedInStash(config);
  const savedVersion = saved?.version ?? 0;
  const settings = {
    ...defaults,
    ...(saved && migrateSettings(saved.state, savedVersion)),
    ...changed,
  };
  return {
    ...config,
    ...pick(changed, isSeparatelySaved),
    [TV_CONFIG_STORAGE_KEY]: JSON.stringify({
      state: pick(settings, (name) => !isDeviceSetting(name) && !isSeparatelySaved(name)),
      // Another device may be running a newer Stash TV than this one, whose migrations mustn't run again
      version: Math.max(savedVersion, TV_CONFIG_VERSION),
    }),
  };
}

/**
 * Where the tvConfig store keeps its settings, each in one of three homes: Stash (nearly all, together), a key of its
 * own in Stash, or the device. Zustand hands over every setting at each change, but only those changed are saved to
 * Stash, so another device's changes to the rest are kept.
 *
 * @see docs/state-and-config.md § "Hybrid Storage"
 */
export function createSettingsStorage(): PersistStorage<object> {
  // The settings as they were last loaded or handed over, or null if all are to be saved, as after a migration
  let known: Settings | null = null;

  return {
    getItem: async (): Promise<StorageValue<object> | null> => {
      const config = await loadPluginConfig();
      const inStash = savedInStash(config);
      const onDevice = savedOnDevice();
      const separate = pick(config, isSeparatelySaved);
      const state = { ...inStash?.state, ...separate, ...onDevice?.state };
      if (Object.keys(state).length === 0) {
        known = { ...defaults };
        return null;
      }
      // The version's saved beside the settings, not among them. Reading it from there once made every migration run on
      // every load.
      const version = inStash || onDevice ? (inStash?.version ?? onDevice?.version ?? 0) : TV_CONFIG_VERSION;
      known = version === TV_CONFIG_VERSION ? { ...defaults, ...state } : null;
      return { state, version };
    },

    setItem: (_, { state, version }) => {
      const settings = pick({ ...state }, (name) => typeof (state as Settings)[name] !== "function");
      const previous = known;
      known = settings;
      const onDevice = pick(settings, isDeviceSetting);
      localStorage.setItem(deviceStorageKey, JSON.stringify({ state: onDevice, version }));

      const changed = pick(
        settings,
        (name) => !isDeviceSetting(name) && !(previous && Object.is(previous[name], settings[name])),
      );
      if (Object.keys(changed).length) changePluginConfig((config) => withSettingsChanged(config, changed));
    },

    removeItem: () => {
      throw new Error("Reset the settings with resetPluginConfig() instead");
    },
  };
}
