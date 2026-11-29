/**
 * The developer options' "Reset All Settings": it empties Stash TV's config in Stash, as the plugin's own reset does,
 * then reloads so the app starts again with the defaults.
 *
 * @see docs/state-and-config.md § "Hybrid Storage"
 */

import { describe, expect, it, onTestFinished, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { savedTvConfig, setupIntegrationTest } from "./helpers/harness";
import { bootWithTvConfig } from "./helpers/feed";
import { openSettingsSection } from "../helpers/settingsPanel";

const integration = setupIntegrationTest();

describe("Reset All Settings", () => {
  it("empties Stash TV's config in Stash, then reloads", async () => {
    const reload = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", { value: { ...originalLocation, reload }, writable: true });
    onTestFinished(() => {
      Object.defineProperty(window, "location", { value: originalLocation, writable: true });
    });
    const app = await bootWithTvConfig((config) => {
      config.set("showDevOptions", true);
      config.set("otherFiltersExpanded", true);
    });
    await waitFor(() => expect(savedTvConfig(integration).otherFiltersExpanded).toBe(true));
    const { useGlobalState } = await import("../../src/store/globalState");
    await act(async () => useGlobalState.getState().set("showSettings", true));
    await openSettingsSection("Developer Options");

    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Reset All Settings" }));
    });

    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(integration.server.store.pluginConfig["stash-tv"]).toEqual({});

    await app.unmount();
  });
});
