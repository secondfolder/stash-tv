import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLUGIN_NAMESPACE, TV_CONFIG_STORAGE_KEY, TV_CONFIG_VERSION } from "../../../src/base/constants";

/**
 * What tvConfig does when its settings can't be loaded: above all, that it never saves over them.
 *
 * @see docs/state-and-config.md § "When the settings can't be loaded"
 */

const { apolloQuery, apolloMutate } = vi.hoisted(() => ({
  apolloQuery: vi.fn<() => Promise<unknown>>(),
  apolloMutate: vi.fn(() => Promise.resolve({ data: {} })),
}));

vi.mock("../../../src/base/getApolloClient", () => ({
  getApolloClient: () => ({ query: apolloQuery, mutate: apolloMutate, stop: vi.fn() }),
}));

/** Stash's answer when the plugin's saved config is the given string, or it has none */
const stashHas = (saved?: string) => ({
  data: {
    configuration: { plugins: saved === undefined ? {} : { [PLUGIN_NAMESPACE]: { [TV_CONFIG_STORAGE_KEY]: saved } } },
  },
});
const savedState = (state: Record<string, unknown>, version = TV_CONFIG_VERSION) => JSON.stringify({ state, version });

/** Import the stores fresh, so tvConfig loads, and wait until it has or couldn't */
async function loadStores() {
  vi.resetModules();
  const { useTvConfig, reloadTvConfig } = await import("../../../src/config/tvConfig");
  const { useGlobalState } = await import("../../../src/base/globalState");
  await vi.waitFor(() => {
    const { tvConfigLoaded, tvConfigError } = useGlobalState.getState();
    expect(tvConfigLoaded || tvConfigError !== null).toBe(true);
  });
  return { useTvConfig, useGlobalState, reloadTvConfig };
}

/** Change settings as a swipe or a key press does, and give a save the chance to be sent */
async function changeSettings(useTvConfig: Awaited<ReturnType<typeof loadStores>>["useTvConfig"]) {
  useTvConfig.getState().set("volume", 0.4);
  useTvConfig.getState().setToDefault("pageSize");
  const { stashConfigWritesSettled } = await import("../../../src/config/stash-config-storage");
  await stashConfigWritesSettled();
  await Promise.resolve();
}

describe("loading tvConfig", () => {
  beforeEach(() => {
    localStorage.clear();
    apolloQuery.mockReset();
    apolloMutate.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    return () => vi.restoreAllMocks();
  });

  it("uses the defaults for a new user, with nothing saved, and saves their changes", async () => {
    apolloQuery.mockResolvedValue(stashHas());

    const { useTvConfig, useGlobalState } = await loadStores();

    expect(useGlobalState.getState()).toMatchObject({ tvConfigLoaded: true, tvConfigError: null });
    expect(useTvConfig.getState().showGuideOverlay).toBe(true);
    await changeSettings(useTvConfig);
    expect(apolloMutate).toHaveBeenCalled();
  });

  it.each([
    ["the request fails", "request", () => Promise.reject(new Error("Failed to fetch"))],
    ["what's saved isn't JSON", "unreadable", async () => stashHas('{"state":{"volume"')],
    ["what's saved has no settings in it", "unreadable", async () => stashHas("{}")],
    ["a migration throws", "unreadable", async () => stashHas(savedState({ actionButtonsConfig: [null] }, 0))],
  ] as const)("saves nothing when %s", async (_, kind, answer) => {
    apolloQuery.mockImplementation(answer);

    const { useTvConfig, useGlobalState } = await loadStores();
    await changeSettings(useTvConfig);

    expect(useGlobalState.getState().tvConfigLoaded).toBe(false);
    expect(useGlobalState.getState().tvConfigError?.kind).toBe(kind);
    expect(apolloMutate).not.toHaveBeenCalled();
  });

  it("loads the settings when tried again after a failed request", async () => {
    apolloQuery.mockRejectedValueOnce(new Error("Failed to fetch"));
    apolloQuery.mockResolvedValue(stashHas(savedState({ pageSize: 7 })));
    const { useTvConfig, useGlobalState, reloadTvConfig } = await loadStores();

    await reloadTvConfig();

    expect(useGlobalState.getState()).toMatchObject({ tvConfigLoaded: true, tvConfigError: null });
    expect(useTvConfig.getState().pageSize).toBe(7);
    expect(apolloMutate).not.toHaveBeenCalled();
  });

  it("still loads what's in Stash when what's saved on the device can't be read", async () => {
    localStorage.setItem(`${TV_CONFIG_STORAGE_KEY}-local`, "not JSON");
    apolloQuery.mockResolvedValue(stashHas(savedState({ pageSize: 7 })));

    const { useTvConfig, useGlobalState } = await loadStores();

    expect(useGlobalState.getState().tvConfigLoaded).toBe(true);
    expect(useTvConfig.getState()).toMatchObject({ pageSize: 7, viewportRotation: 0 });
  });

  it("saves nothing when a setting is set to what it is already", async () => {
    apolloQuery.mockResolvedValue(stashHas(savedState({ volume: 0.4 })));
    const { useTvConfig } = await loadStores();

    await changeSettings(useTvConfig);

    expect(apolloMutate).not.toHaveBeenCalled();
  });
});
