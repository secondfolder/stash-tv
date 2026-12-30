import { create } from "zustand";
import { persist } from "zustand/middleware";
import { TV_CONFIG_STORAGE_KEY, TV_CONFIG_VERSION } from "../base/constants";
import { useGlobalState } from "../base/globalState";
import { type TypedActions, typedActions } from "../base/typed-actions";
import { migrateSettings } from "./migrations";
import { PluginConfigRequestError, pluginConfigSettled } from "./plugin-config";
import { type DebuggingInfo, defaults, type TvConfig } from "./settings";
import { createSettingsStorage } from "./storage";

/**
 * The user's settings.
 *
 * @see docs/state-and-config.md
 */
export const useTvConfig = create<TvConfig & TypedActions<TvConfig, typeof defaults>>()(
  persist(
    (set, get) => ({
      ...defaults,
      ...typedActions<TvConfig, typeof defaults>({
        set,
        get,
        defaults,
        canSet: () => useGlobalState.getState().tvConfigLoaded,
        onChange: (propName, value) => {
          if (propName === "showDebuggingInfo") updateRenderDebugging(value as DebuggingInfo[]);
        },
      }),
    }),
    {
      name: TV_CONFIG_STORAGE_KEY,
      storage: createSettingsStorage(),
      version: TV_CONFIG_VERSION,
      migrate: (state, version) => migrateSettings(state as Record<string, unknown>, version),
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
            kind: error instanceof PluginConfigRequestError ? "request" : "unreadable",
          },
        });
      },
    },
  ),
);

/**
 * Whether render debugging is on is also kept on the device, for `renderDebugger.ts` to read as the app starts, before
 * the settings have loaded. It can only be turned on or off then, so a change reloads.
 */
async function updateRenderDebugging(showDebuggingInfo: DebuggingInfo[]) {
  const enabled = showDebuggingInfo.includes("render-debugging");
  if ((localStorage.getItem("enableRenderDebugging") === "true") === enabled) return;
  await pluginConfigSettled();
  localStorage.setItem("enableRenderDebugging", JSON.stringify(enabled));
  window.location.reload();
}

/** Try again to load the settings after they couldn't be, resolving once they have or haven't (see `tvConfigError`) */
export async function reloadTvConfig() {
  await useTvConfig.persist.rehydrate();
}
