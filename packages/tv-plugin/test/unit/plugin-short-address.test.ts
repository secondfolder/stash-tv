import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importPlugin } from "./test-harness";

const configuredPlugin = { plugins: { "stash-tv": { initialSetupComplete: true } } };

/** @see docs/plugin.md § "The short address" */
describe("The short address", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { documentElement: { style: {} } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["/tv", "/tv/"])("sends the browser on from %s to the app", async (path) => {
    const { locationReplace } = await importPlugin(configuredPlugin, `http://stash.local${path}`);
    expect(locationReplace).toHaveBeenCalledExactlyOnceWith("/plugin/stash-tv/assets/app/");
  });

  it("keeps the params it was opened with", async () => {
    const { locationReplace } = await importPlugin(configuredPlugin, "http://stash.local/tv?qs=1&qs=2&scene=2#x");
    expect(locationReplace).toHaveBeenCalledExactlyOnceWith("/plugin/stash-tv/assets/app/?qs=1&qs=2&scene=2#x");
  });

  it.each(["/", "/scenes", "/tvs", "/tv/other", "/tags/tv"])("leaves Stash's page at %s alone", async (path) => {
    const { locationReplace } = await importPlugin(configuredPlugin, `http://stash.local${path}`);
    expect(locationReplace).not.toHaveBeenCalled();
  });
});
