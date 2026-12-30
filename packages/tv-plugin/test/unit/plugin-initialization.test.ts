/**
 * Plugin initialization tests
 *
 * Exercises the real main.tsx against a mocked PluginApi: patch registration
 * and first-run setup (ConfigureInterface menu-items injection gated on
 * initialSetupComplete).
 */

import { describe, it, expect, vi } from "vitest";
import { flatten } from "./plugin-api-mock";
import { importPlugin } from "./test-harness";

// Modules the plugin must not load: see the test below
const loadedForbiddenModules = vi.hoisted(() => new Set<string>());
vi.mock("stash-ui/dist/src/core/StashService", () => {
  loadedForbiddenModules.add("stash-ui StashService");
  return {};
});
vi.mock("../../../tv-ui/src/config/tvConfig", () => {
  loadedForbiddenModules.add("tv-ui tvConfig store");
  return {};
});

describe("Plugin initialization", () => {
  // The plugin runs in every Stash page. Anything it imports is bundled into it, so importing tv-ui's tvConfig store
  // started the store up there, along with a second copy of Stash's StashService and its own Apollo client. Use Stash's
  // client from PluginApi instead, and keep anything the plugin needs from tv-ui in modules without side effects
  // (e.g. tv-ui's constants).
  it("doesn't load tv-ui's tvConfig store or its own copy of Stash's StashService", async () => {
    await importPlugin({ plugins: { "stash-tv": { initialSetupComplete: true } } });

    expect([...loadedForbiddenModules]).toEqual([]);
  });

  it("registers patches for PluginSettings, MainNavBar.MenuItems, CheckboxGroup, ScenePage and SceneList", async () => {
    const mock = await importPlugin({ plugins: { "stash-tv": { initialSetupComplete: true } } });

    const targets = mock.patches.map((p) => `${p.type}:${p.target}`).sort();
    expect(targets).toEqual([
      "before:CheckboxGroup",
      "instead:MainNavBar.MenuItems",
      "instead:PluginSettings",
      "instead:SceneList",
      "instead:ScenePage",
    ]);
  });

  // Stash passes an "instead" patch the component's arguments followed by the next in the chain (`Original`). React
  // calls a component with two, but another plugin's "before" patch can change how many there are: AI Overhaul's on
  // MainNavBar.MenuItems returns only the props. Taking Original as the third argument got undefined, and rendering
  // that blanked all of Stash's UI (issue #9).
  describe.each([
    ["React's two arguments", [{}, undefined]],
    ["only the props, as AI Overhaul's before patch leaves", [{}]],
    ["an extra argument", [{}, undefined, "extra"]],
  ])("with %s before Original", (_, componentArgs) => {
    it.each(["PluginSettings", "MainNavBar.MenuItems", "ScenePage", "SceneList"])(
      "%s renders Original",
      async (target) => {
        const mock = await importPlugin({ plugins: { "stash-tv": { initialSetupComplete: true } } });
        mock.useConfigurationQuery.mockReturnValue({ data: undefined, loading: false });
        const Original = () => "original";

        mock.react.beginRender();
        const result = mock.patchFor(target).implementation(...componentArgs, Original);

        expect(flatten(result).some((element) => element.type === Original)).toBe(true);
      },
    );
  });

  it("adds tv to menu items via ConfigureInterface on first run", async () => {
    const mock = await importPlugin({ plugins: { "stash-tv": {} } });

    await vi.waitFor(() => {
      expect(mock.mutate).toHaveBeenCalledWith(
        expect.objectContaining({
          mutation: "ConfigureInterfaceDocument",
          variables: expect.objectContaining({
            input: expect.objectContaining({ menuItems: expect.arrayContaining(["tv"]) }),
          }),
        }),
      );
    });
  });

  it("marks initialSetupComplete in the plugin config on first run", async () => {
    const mock = await importPlugin({ plugins: { "stash-tv": { volume: 50 } } });

    await vi.waitFor(() => {
      expect(mock.mutate).toHaveBeenCalledWith(
        expect.objectContaining({
          mutation: "ConfigurePluginDocument",
          variables: expect.objectContaining({
            plugin_id: "stash-tv",
            input: expect.objectContaining({ initialSetupComplete: true, volume: 50 }),
          }),
        }),
      );
    });
  });

  it("does not run setup when initialSetupComplete is already true", async () => {
    const mock = await importPlugin({
      plugins: { "stash-tv": { initialSetupComplete: true } },
      interface: { menuItems: ["scenes"] },
    });

    // Give any (incorrectly started) setup chain a chance to run.
    await new Promise((resolve) => setTimeout(resolve, 20));

    const interfaceMutations = mock.mutate.mock.calls.filter(
      (call) => call[0]?.mutation === "ConfigureInterfaceDocument",
    );
    expect(interfaceMutations).toHaveLength(0);
  });

  it("setupPlugin does not duplicate tv in existing menu items", async () => {
    const mock = await importPlugin({ plugins: { "stash-tv": { initialSetupComplete: true } } });
    const { setupPlugin } = await import("../../main");
    mock.mutate.mockClear();

    mock.query.mockResolvedValue({
      data: {
        configuration: {
          plugins: { "stash-tv": { initialSetupComplete: true } },
          interface: { menuItems: ["tv", "scenes"], soundOnPreview: true },
        },
      },
    });

    await setupPlugin();
    await setupPlugin();

    await vi.waitFor(() => {
      expect(mock.mutate).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: expect.objectContaining({
            input: expect.objectContaining({
              menuItems: ["tv", "scenes"],
              soundOnPreview: true,
            }),
          }),
        }),
      );
    });
    const interfaceMutations = mock.mutate.mock.calls.filter(
      (call) => call[0]?.mutation === "ConfigureInterfaceDocument",
    );
    expect(interfaceMutations).toHaveLength(2);
  });
});
