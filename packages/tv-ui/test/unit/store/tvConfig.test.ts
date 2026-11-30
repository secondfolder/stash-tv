import { describe, expect, it, beforeEach, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { useTvConfig } from "../../../src/store/tvConfig";
import { resetStores, setTvConfigLoaded } from "../support/stores";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { ChannelConfig } from "../../../src/components/channels/channel-config";

/**
 * Unit tests for the tvConfig Zustand store.
 *
 * Only behavior tests live here — guards, persistence routing, and the
 * render-debugging side effect. Deliberately excluded: default-value
 * restatements and set/get round-trips (tautologies that mirror the source
 * without testing behavior).
 *
 * @see docs/state-and-config.md § "Hybrid Storage"
 */

// Mock the Apollo client to prevent connection attempts. A single hoisted
// mutate mock lets tests assert what was written to the Stash backend.
const { apolloMutate } = vi.hoisted(() => ({
  apolloMutate: vi.fn((_options: { variables: { input: Record<string, string> } }) => Promise.resolve({ data: {} })),
}));

vi.mock("../../../src/hooks/getApolloClient", () => ({
  getApolloClient: vi.fn(() => ({
    query: vi.fn(() => Promise.resolve({ data: { configuration: { plugins: {} } } })),
    mutate: apolloMutate,
    stop: vi.fn(),
  })),
}));

describe("tvConfig store", () => {
  beforeEach(() => {
    resetStores();
    localStorage.clear();
    apolloMutate.mockClear();
  });

  describe("set", () => {
    it("applies an updater function with the previous value", () => {
      const { set, get } = useTvConfig.getState();

      act(() => {
        set("volume", (prev) => prev + 0.3);
      });

      expect(get("volume")).toBe(0.3);
    });
  });

  describe("tvConfigLoaded gating", () => {
    it("does not set values when tvConfigLoaded is false", () => {
      setTvConfigLoaded(false);
      const { set, get } = useTvConfig.getState();

      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      act(() => {
        set("volume", 0.9);
      });

      expect(get("volume")).toBe(0); // Should remain at default
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("before config was loaded"));

      consoleSpy.mockRestore();
    });

    it("does not setToDefault when tvConfigLoaded is false", () => {
      setTvConfigLoaded(false);
      const { set, get, setToDefault } = useTvConfig.getState();

      // Set a value first
      act(() => {
        setTvConfigLoaded(true);
        set("volume", 0.7);
        setTvConfigLoaded(false);
      });

      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      act(() => {
        setToDefault("volume");
      });

      expect(get("volume")).toBe(0.7); // Should remain unchanged
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("before store was loaded")
      );

      consoleSpy.mockRestore();
    });
  });

  describe("hybrid storage routing", () => {
    it("stores viewportRotation in localStorage", () => {
      const { set } = useTvConfig.getState();

      act(() => {
        set("viewportRotation", 90);
      });

      const parsed = JSON.parse(localStorage.getItem("app-state-local") ?? "null");
      expect(parsed?.state.viewportRotation).toBe(90);
    });

    /** @see docs/thumbnail-panels.md § "Columns and grid" */
    it("stores the thumbnail panels' slider settings in localStorage, for each device, not in Stash", async () => {
      const { set } = useTvConfig.getState();

      act(() => {
        set("feedOverviewThumbnailWidth", 150);
        set("timelineFrameWidth", 140);
        set("timelineFrameStep", 3);
      });

      const parsed = JSON.parse(localStorage.getItem("app-state-local") ?? "null");
      expect(parsed?.state).toMatchObject({ feedOverviewThumbnailWidth: 150, timelineFrameWidth: 140, timelineFrameStep: 3 });
      await waitFor(() => expect(apolloMutate).toHaveBeenCalled());
      for (const call of apolloMutate.mock.calls) {
        const stashState = call[0].variables.input["app-state"] ?? "";
        expect(stashState).not.toMatch(/feedOverviewThumbnailWidth|timelineFrameWidth|timelineFrameStep/);
      }
    });

    it("routes non-localStorage keys to the Stash config backend", async () => {
      const { set } = useTvConfig.getState();

      act(() => {
        set("volume", 0.5);
      });

      // Written through ConfigurePlugin, not localStorage
      await waitFor(() => {
        expect(apolloMutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({
              plugin_id: "stash-tv",
              input: expect.objectContaining({
                "app-state": expect.stringContaining('"volume":0.5'),
              }),
            }),
          })
        );
      });
      const localParsed = JSON.parse(localStorage.getItem("app-state-local") ?? "null");
      expect(localParsed?.state.volume).toBeUndefined();
    });
  });

  /** @see docs/channels.md § "Temporary channel" */
  describe("temporary channel", () => {
    const savedChannel: ChannelConfig = {
      id: "saved",
      sources: [{ type: "all", entityType: "scene", randomise: false }],
    };
    const temporaryChannel = (name: string): ChannelConfig => ({
      id: "temporary",
      sources: [{ type: "temporary-filter", filter: { mode: GQL.FilterMode.Scenes, name }, randomise: false }],
    });

    it("keeps only the newest temporary channel, last in the list", () => {
      const { set, get } = useTvConfig.getState();

      act(() => {
        set("channels", [temporaryChannel("Old"), savedChannel, temporaryChannel("New")]);
      });

      expect(get("channels")).toEqual([savedChannel, temporaryChannel("New")]);
    });

    it("moves the temporary channel back to the end when the channels are reordered", () => {
      const { set, get } = useTvConfig.getState();

      act(() => {
        set("channels", [temporaryChannel("Tagged"), savedChannel]);
      });

      expect(get("channels")).toEqual([savedChannel, temporaryChannel("Tagged")]);
    });

    it("doesn't persist the temporary channel", async () => {
      const { set } = useTvConfig.getState();

      act(() => {
        set("channels", [savedChannel, temporaryChannel("Tagged")]);
      });

      await waitFor(() => expect(apolloMutate).toHaveBeenCalled());
      const persisted = apolloMutate.mock.calls.map(([{ variables: { input } }]) => JSON.parse(input["app-state"]).state.channels);
      expect(persisted.at(-1)).toEqual([savedChannel]);
    });
  });

  describe("showDebuggingInfo render-debugging side effect", () => {
    it("persists enableRenderDebugging and reloads when render-debugging is toggled", async () => {
      vi.useFakeTimers();
      try {
        const reloadSpy = vi.fn();
          Object.defineProperty(window, "location", {
          value: { ...window.location, reload: reloadSpy },
          writable: true,
        });

        const { set } = useTvConfig.getState();

        act(() => {
          set("showDebuggingInfo", ["render-debugging"]);
        });

        // The write + reload happen on a delay, after zustand persists
        await vi.advanceTimersByTimeAsync(400);

        expect(localStorage.getItem("enableRenderDebugging")).toBe("true");
        expect(reloadSpy).toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not reload when the render-debugging state is unchanged", async () => {
      localStorage.setItem("enableRenderDebugging", "false");
      vi.useFakeTimers();
      try {
        const reloadSpy = vi.fn();
        Object.defineProperty(window, "location", {
          value: { ...window.location, reload: reloadSpy },
          writable: true,
        });

        const { set } = useTvConfig.getState();

        act(() => {
          // Some other debugging option — render-debugging is still off
          set("showDebuggingInfo", ["onscreen-info"]);
        });

        await vi.advanceTimersByTimeAsync(400);

        expect(localStorage.getItem("enableRenderDebugging")).toBe("false");
        expect(reloadSpy).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
