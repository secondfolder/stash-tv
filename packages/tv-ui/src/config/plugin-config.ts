import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { PLUGIN_NAMESPACE } from "../base/constants";
import { getApolloClient } from "../base/getApolloClient";
import { useGlobalState } from "../base/globalState";
import { PluginConfigDocument } from "./plugin-config-query";

/**
 * Stash TV's config in Stash: one object, which can only be saved as a whole. Everything that reads or changes it does
 * so through here, so that changes can't undo each other.
 *
 * @see docs/state-and-config.md § "Saving to Stash"
 */
export type PluginConfig = Record<string, unknown>;

/** A change to the config, given it as it is in Stash. Throwing leaves it unsaved */
type Change = (config: PluginConfig) => PluginConfig;

/** Stash couldn't be asked for the plugin's config (rather than having none, or some that can't be read) */
export class PluginConfigRequestError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "PluginConfigRequestError";
  }
}

/** The config as it is in Stash now: empty if there's none. ⚠️ Throws if Stash couldn't be asked: that isn't having none */
export async function loadPluginConfig(): Promise<PluginConfig> {
  try {
    const { data } = await getApolloClient().query({
      query: PluginConfigDocument,
      variables: { pluginIds: [PLUGIN_NAMESPACE] },
      // Another device may have changed it since. Kept out of the cache as nothing reads it from there.
      fetchPolicy: "no-cache",
    });
    return data.configuration.plugins[PLUGIN_NAMESPACE] ?? {};
  } catch (error) {
    throw new PluginConfigRequestError(error);
  }
}

// Changes not yet saved, in order: waiting for a save under way, or left by one that failed
let unsavedChanges: Change[] = [];
let saving: Promise<void> | null = null;

/**
 * Change the config in Stash. Changes are saved in order, one save at a time, those made during a save going together
 * in the next. If a save fails its changes are kept for the next one, and the user's told.
 */
export function changePluginConfig(change: Change) {
  unsavedChanges.push(change);
  saving ??= saveChanges();
}

async function saveChanges() {
  let triedChanges: Change[] = [];
  // Until there's nothing left to save, or nothing new since a save that failed
  while (unsavedChanges.some((change) => !triedChanges.includes(change))) {
    const changes = [...unsavedChanges];
    try {
      const config = await loadPluginConfig();
      await getApolloClient().mutate({
        mutation: GQL.ConfigurePluginDocument,
        variables: {
          plugin_id: PLUGIN_NAMESPACE,
          input: changes.reduce((changed, change) => change(changed), config),
        },
        fetchPolicy: "no-cache",
      });
      unsavedChanges = unsavedChanges.filter((change) => !changes.includes(change));
      useGlobalState.setState({ configSaveError: null });
    } catch (error) {
      console.error("Couldn't save Stash TV's settings", error);
      triedChanges = changes;
      useGlobalState.setState({ configSaveError: error instanceof Error ? error.message : String(error) });
    }
  }
  // Straight after finding nothing to save, so no change can come between and be left waiting
  saving = null;
}

/** Resolves once every change made so far has been saved, or has failed to be */
export async function pluginConfigSettled() {
  while (saving) await saving;
}

/**
 * Reset every Stash TV setting kept in Stash, emptying the plugin's config as the plugin's own "Reset all Stash TV
 * settings" (in Stash's plugin settings) does. Settings kept on the device aren't touched. The settings loaded in the
 * app are, so reload after it. Resolves to whether it worked.
 */
export async function resetPluginConfig() {
  // Nothing still waiting to be saved matters, and it mustn't be able to stop the reset
  const reset: Change = () => ({});
  unsavedChanges = [reset];
  saving ??= saveChanges();
  await pluginConfigSettled();
  return !unsavedChanges.includes(reset);
}
