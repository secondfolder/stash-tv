/**
 * With "Only Show Scenes Matching Orientation" on, resizing the window into another orientation changes which scenes
 * the feed shows, and the feedback overlay says which.
 *
 * @see docs/channels.md § "Limiting scenes to the window's orientation"
 */

import { afterEach, describe, expect, it } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { bootWithTvConfig, setChannel, tvConfig } from "./helpers/feed";
import { allMediaInFixedOrder } from "../helpers/all-media";

setupIntegrationTest();

const { innerWidth: initialWidth, innerHeight: initialHeight } = window;

/** Resize the window, waiting for the app to see it: react-use's `useWindowSize()` updates on the next frame */
async function resizeWindow(width: number, height: number) {
  await act(async () => {
    Object.assign(window, { innerWidth: width, innerHeight: height });
    window.dispatchEvent(new Event("resize"));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

function feedbackText() {
  return document.querySelector(".FeedbackOverlay:not(.fade-out)")?.textContent ?? "";
}

afterEach(async () => await resizeWindow(initialWidth, initialHeight));

describe("Orientation limit feedback", () => {
  it("says which scenes are shown when resizing changes the orientation they're limited to", async () => {
    await resizeWindow(1024, 768);
    const app = await bootWithTvConfig((config) => config.set("onlyShowMatchingOrientation", true));

    await resizeWindow(768, 1024);
    await waitFor(() => expect(feedbackText()).toBe("Showing portrait scenes"));

    await resizeWindow(800, 800);
    await waitFor(() => expect(feedbackText()).toBe("Showing scenes of any orientation"));

    await resizeWindow(1024, 768);
    await waitFor(() => expect(feedbackText()).toBe("Showing landscape scenes"));

    await app.unmount();
  });

  it("says nothing when resizing with the setting off, or when turning it on", async () => {
    await resizeWindow(1024, 768);
    const app = await bootApp();

    await resizeWindow(768, 1024);
    await act(async () => (await tvConfig()).set("onlyShowMatchingOrientation", true));
    // Give the feedback a chance to show before checking it didn't
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(feedbackText()).toBe("");

    await app.unmount();
  });

  it("says nothing for a channel of markers, which have no orientation", async () => {
    await resizeWindow(1024, 768);
    const app = await bootWithTvConfig((config) => {
      config.set("onlyShowMatchingOrientation", true);
      setChannel(config, allMediaInFixedOrder("marker"));
    });

    await resizeWindow(768, 1024);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(feedbackText()).toBe("");

    await app.unmount();
  });
});
