/**
 * Config persistence integration tests.
 *
 * Tests the hybrid storage system where config keys are split between
 * localStorage and Stash config via ConfigurePlugin mutation: config set through
 * the app's store is rehydrated on a fresh boot (cross-"device" persistence).
 * (That mock-stash serves back what ConfigurePlugin saves is tested in mock-stash.)
 *
 * @see docs/state-and-config.md § "Hybrid Storage"
 */

import { describe, expect, it, onTestFinished, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { setupIntegrationTest, bootApp, savedTvConfig } from "./helpers/harness";

const integration = setupIntegrationTest();

describe("Config persistence integration", () => {
  it("rehydrates config set through the app store on a fresh boot", async () => {
    // First boot: set a Stash-persisted config value through the app's store
    const first = await bootApp();
    const { useTvConfig } = await import("../../src/config/tvConfig");
    const { set: setTvConfig } = useTvConfig.getState();

    await act(async () => {
      setTvConfig("volume", 0.75);
    });

    // Wait for the hybrid storage write to land on the server
    await waitFor(
      () => {
        const stored = integration.server.store.pluginConfig["stash-tv"];
        expect(stored).toBeDefined();
        expect(String(stored["app-state"])).toContain('"volume":0.75');
      },
      { timeout: 5000 },
    );
    await first.unmount();

    // Second boot (fresh modules): the store hydrates from the server config
    const second = await bootApp();
    const { useTvConfig: freshTvConfig } = await import("../../src/config/tvConfig");
    await waitFor(
      () => {
        expect(freshTvConfig.getState().get("volume")).toBe(0.75);
      },
      { timeout: 5000 },
    );

    await second.unmount();
  });

  /** @see docs/state-and-config.md § "Saving to Stash" */
  describe("Saving to Stash", () => {
    async function settings() {
      const { useTvConfig } = await import("../../src/config/tvConfig");
      const { pluginConfigSettled } = await import("../../src/config/plugin-config");
      return {
        change: async (change: (config: ReturnType<typeof useTvConfig.getState>) => void) => {
          await act(async () => {
            change(useTvConfig.getState());
            await pluginConfigSettled();
          });
        },
      };
    }

    /** Answer the app's saves with this instead, or pass them on */
    function interceptSaves(answer: (saveNumber: number, save: () => Promise<Response>) => Promise<Response>) {
      const realFetch = globalThis.fetch;
      let saves = 0;
      const spy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation((input, init) =>
          typeof init?.body === "string" && init.body.includes("ConfigurePlugin")
            ? answer(++saves, () => realFetch(input, init))
            : realFetch(input, init),
        );
      onTestFinished(() => spy.mockRestore());
      return { count: () => saves };
    }

    it("keeps what another device has changed since", async () => {
      const app = await bootApp();
      const { change } = await settings();
      const stored = integration.server.store.pluginConfig["stash-tv"];
      const saved = JSON.parse(String(stored["app-state"]));
      saved.state.playbackRate = 2;
      integration.server.store.pluginConfig["stash-tv"] = { ...stored, "app-state": JSON.stringify(saved) };

      await change((config) => config.set("looping", true));

      expect(savedTvConfig(integration)).toMatchObject({ playbackRate: 2, looping: true });
      await app.unmount();
    });

    it("keeps the subtitle language, which is saved apart, and the other settings when either changes", async () => {
      const app = await bootApp();
      const { change } = await settings();

      await change((config) => config.set("crtEffect", true));
      await change((config) => config.set("subtitleLanguage", "fr"));
      await change((config) => config.set("looping", true));

      expect(integration.server.store.pluginConfig["stash-tv"].subtitleLanguage).toBe("fr");
      const saved = savedTvConfig(integration);
      expect(saved).toMatchObject({ crtEffect: true, looping: true });
      expect(saved).not.toHaveProperty("subtitleLanguage");
      await app.unmount();
    });

    it("ends with the latest value however slow a save is, saving those made during it together", async () => {
      const app = await bootApp();
      const { change } = await settings();
      const saves = interceptSaves(async (number, save) => {
        if (number === 1) await new Promise((resolve) => setTimeout(resolve, 200));
        return save();
      });

      await change(async (config) => {
        config.set("crtEffectStrength", 0.3);
        await waitFor(() => expect(saves.count()).toBe(1));
        for (const strength of [0.4, 0.5, 0.6, 0.8]) config.set("crtEffectStrength", strength);
      });
      await change(() => {});

      expect(savedTvConfig(integration).crtEffectStrength).toBe(0.8);
      expect(saves.count()).toBe(2);
      await app.unmount();
    });

    it("says when a save fails, and saves its changes with the next", async () => {
      const app = await bootApp();
      const { change } = await settings();
      vi.spyOn(console, "error").mockImplementation(() => {});
      interceptSaves((number, save) => (number === 1 ? Promise.reject(new TypeError("fetch failed")) : save()));

      await change((config) => config.set("crtEffect", true));
      expect(await screen.findByText(/Couldn't save your settings: fetch failed/)).toBeInTheDocument();
      expect(savedTvConfig(integration).crtEffect).not.toBe(true);

      await change((config) => config.set("looping", true));
      expect(savedTvConfig(integration)).toMatchObject({ crtEffect: true, looping: true });
      const { useGlobalState } = await import("../../src/base/globalState");
      expect(useGlobalState.getState().configSaveError).toBeNull();
      await app.unmount();
    });
  });
});
