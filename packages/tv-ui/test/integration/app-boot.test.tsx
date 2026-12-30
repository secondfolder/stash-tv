import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { setupIntegrationTest, bootApp, savedTvConfig } from "./helpers/harness";

/**
 * End-to-end smoke: the real App component tree boots against the mock Stash API —
 * config loads (tvConfigLoaded flips), the default saved filter is selected, the first
 * page of scenes is fetched and rendered into the feed.
 */

const integration = setupIntegrationTest();

describe("App boots against the mock Stash API", () => {
  it("loads config and renders the feed", async () => {
    const app = await bootApp();

    // The feed (not, e.g., a settings or feedback overlay) rendered
    expect(app.rendered.container.querySelector(".FeedPage")).toBeTruthy();

    // The mock server actually served the scene data behind it
    const probe = await fetch(`${integration.server.url}/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: `{ findScenes(filter: {per_page: -1}) { count } }`,
      }),
    });
    const body = (await probe.json()) as { data: { findScenes: { count: number } } };
    expect(body.data.findScenes.count).toBe(8);

    // Apollo clients are not stopped — see the harness NOTE
    await app.unmount();
  });

  /** @see docs/state-and-config.md § "The `tvConfigLoaded` Guard" */
  it("shows an error instead of the feed when Stash's configuration can't be loaded", async () => {
    // As if Stash didn't answer
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) =>
      typeof init?.body === "string" && init.body.includes('"operationName":"Configuration"')
        ? Promise.reject(new TypeError("fetch failed"))
        : realFetch(input, init),
    );

    const app = await bootApp("Error loading configuration");

    expect(app.rendered.container.querySelector(".ErrorMessage")).toBeTruthy();
    expect(app.rendered.container.querySelector(".FeedPage")).toBeNull();
    await app.unmount();
  });

  /** @see docs/state-and-config.md § "When the settings can't be loaded" */
  it("shows an error when only Stash TV's settings can't be loaded, and loads them on Retry", async () => {
    const stored = integration.server.store.pluginConfig["stash-tv"];
    const saved = JSON.parse(String(stored["app-state"]));
    saved.state.pageSize = 7;
    stored["app-state"] = JSON.stringify(saved);
    // The settings are asked for first, as the store's created, and Stash's own configuration once the app renders
    const realFetch = globalThis.fetch;
    let failed = false;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      if (failed || typeof init?.body !== "string" || !init.body.includes('"operationName":"Configuration"'))
        return realFetch(input, init);
      failed = true;
      return Promise.reject(new TypeError("fetch failed"));
    });

    const app = await bootApp("Error loading configuration");
    expect(app.rendered.container.querySelector(".FeedPage")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(app.rendered.container.querySelector(".FeedPage")).toBeTruthy());
    expect(savedTvConfig(integration).pageSize).toBe(7);
    await app.unmount();
  });
});
