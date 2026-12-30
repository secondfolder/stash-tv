import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { bootFeed, changeSlideWithKeyboard, waitForPlayback } from "./helpers/gestures";
import { expect, test } from "./helpers/test";
import { box, currentSlide } from "./helpers/feed";
import { allMarkersChannel } from "../helpers/all-media";

/**
 * E2E: a marker plays just its clip of the scene, never the scene from its beginning (issue #1).
 *
 * @see docs/video-player.md § "Marker clips"
 */

const markersChannel = {
  channels: [allMarkersChannel],
  lastViewedChannelId: "all-markers",
};

/**
 * Record, from before the app loads, the time in the scene's video (the `<video>` element's own, not the offset
 * plugin's) of every slide's video whenever it shows a frame or plays on.
 */
async function recordVideoTimes(page: Page) {
  await page.addInitScript(() => {
    const record = window as unknown as { videoTimes: Record<string, number[]> };
    record.videoTimes = {};
    for (const event of ["loadeddata", "playing", "timeupdate", "seeked"]) {
      document.addEventListener(
        event,
        ({ target }) => {
          if (!(target instanceof HTMLVideoElement) || !target.currentSrc) return;
          const slide = target.closest("[data-index]")?.getAttribute("data-index") ?? "unknown";
          (record.videoTimes[slide] ??= []).push(target.currentTime);
        },
        true,
      );
    }
  });
}

const videoTimes = (page: Page, slide: number) =>
  page.evaluate(
    (slide) => (window as unknown as { videoTimes: Record<string, number[]> }).videoTimes[slide] ?? [],
    slide,
  );

/** Where the current slide's clip starts in its scene, from the offset plugin */
const clipStart = (page: Page) =>
  currentSlide(page)
    .locator("video-js, .video-js")
    .first()
    .evaluate((element) => {
      const { videojs } = window as unknown as { videojs: { getPlayer(element: Element): { startOffset(): number } } };
      return videojs.getPlayer(element).startOffset();
    });

test.afterEach(async ({ request }) => setTvConfig(request, null));

test.describe("Marker clips", () => {
  test.beforeEach(async ({ page, request }) => {
    await recordVideoTimes(page);
    await bootFeed(page, request, markersChannel);
  });

  test("play from the start of the clip, never showing the scene before it", async ({ page }) => {
    const start = await clipStart(page);
    expect(start).toBeGreaterThan(0);
    await expect.poll(async () => (await videoTimes(page, 0)).length).toBeGreaterThan(3);

    const times = await videoTimes(page, 0);
    expect(Math.min(...times)).toBeGreaterThanOrEqual(start);
  });

  test("play the next marker, loaded while off screen, from the start of its clip too", async ({ page }) => {
    await changeSlideWithKeyboard(page, "next");
    await waitForPlayback(page);
    const start = await clipStart(page);
    expect(start).toBeGreaterThan(0);
    await expect.poll(async () => (await videoTimes(page, 1)).length).toBeGreaterThan(3);

    const times = await videoTimes(page, 1);
    expect(Math.min(...times)).toBeGreaterThanOrEqual(start);
  });

  /** @see docs/video-player.md § "Hiding the frames shown while loading" */
  test("show the video once it plays, and again once it plays after being unloaded", async ({ page }) => {
    const videoOpacity = () =>
      currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video) => getComputedStyle(video).opacity);
    await waitForPlayback(page);
    await expect.poll(videoOpacity).toBe("1");

    await changeSlideWithKeyboard(page, "next");
    // Wait for the first slide's video to be unloaded, as its slide is no longer current
    await expect(page.locator('[data-index="0"] video').first()).not.toHaveAttribute("src", /./);
    await changeSlideWithKeyboard(page, "previous");
    await waitForPlayback(page);
    await expect.poll(videoOpacity).toBe("1");
  });

  test("don't show their scene's markers on the progress bar", async ({ page }) => {
    // Let Stash's ScenePlayer add the scene's markers, as it does once the video's metadata has loaded
    await page.waitForTimeout(500);
    await expect(currentSlide(page).locator(".vjs-marker, .vjs-marker-range")).toHaveCount(0);
  });

  /** @see docs/video-player.md § "Playing on into the whole scene" */
  test.describe("playing on into the scene", () => {
    const playScene = (page: Page) =>
      currentSlide(page).getByRole("button", { name: "Play the whole scene from here" });
    const playMarker = (page: Page) => currentSlide(page).getByRole("button", { name: "Play just the marker" });
    /** The time and length the player has, and where the video itself is */
    const player = (page: Page) =>
      currentSlide(page)
        .locator("video-js, .video-js")
        .first()
        .evaluate((element) => {
          const { videojs } = window as unknown as {
            videojs: { getPlayer(element: Element): { currentTime(): number; duration(): number } };
          };
          const player = videojs.getPlayer(element);
          const video = element.querySelector("video")!;
          return {
            time: player.currentTime(),
            duration: player.duration(),
            videoTime: video.currentTime,
            videoDuration: video.duration,
            paused: video.paused,
          };
        });

    test("says which scene a marker is from, and plays on into it from the same moment", async ({ page }) => {
      await expect(currentSlide(page).locator(".MarkerScene .scene-name")).toHaveText(/./);
      const start = await clipStart(page);
      const before = await player(page);
      expect(before.duration).toBeLessThan(before.videoDuration);
      const src = await currentSlide(page).locator("video").first().getAttribute("src");

      await playScene(page).click();
      const after = await player(page);
      expect(after.duration).toBeCloseTo(after.videoDuration, 0);
      expect(after.videoTime).toBeGreaterThanOrEqual(before.videoTime);
      expect(after.time).toBeCloseTo(after.videoTime, 1);
      expect(after.time).toBeGreaterThanOrEqual(start);
      expect(after.paused).toBe(false);
      // Without loading it again
      expect(await currentSlide(page).locator("video").first().getAttribute("src")).toBe(src);
    });

    test("plays the scene outside the marker, then goes back to it", async ({ page }) => {
      const start = await clipStart(page);
      const { duration } = await player(page);
      await playScene(page).click();
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => {
          video.currentTime = 1;
        });
      await expect.poll(async () => (await player(page)).videoTime).toBeGreaterThan(1.3);
      expect((await player(page)).videoTime).toBeLessThan(start);

      await playMarker(page).click();
      const clip = await player(page);
      expect(clip.duration).toBeCloseTo(duration, 1);
      expect(clip.videoTime).toBeGreaterThanOrEqual(start);
      expect(clip.videoTime).toBeLessThan(start + duration);
      await expect(playScene(page)).toBeVisible();
    });

    test("shows the scene's markers on the progress bar only while it's the scene's", async ({ page }) => {
      const markers = currentSlide(page).locator(".vjs-marker, .vjs-marker-range");
      // So the test can tell it's still the same player
      const videoElement = await currentSlide(page).locator("video").first().elementHandle();
      const start = await clipStart(page);
      for (let round = 0; round < 2; round++) {
        await expect(markers).toHaveCount(0);
        await playScene(page).click();
        await expect(markers).not.toHaveCount(0);

        // Including the marker itself, where it is in the scene
        const { duration } = await player(page);
        const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
        const places = await markers.evaluateAll((elements) =>
          elements.map((element) => {
            const { left, width } = element.getBoundingClientRect();
            return left + (element.classList.contains("vjs-marker") ? width / 2 : 0);
          }),
        );
        const expected = bar.x + (bar.width * start) / duration;
        expect(Math.min(...places.map((place) => Math.abs(place - expected)))).toBeLessThan(2);

        await playMarker(page).click();
      }
      await expect(markers).toHaveCount(0);
      expect(await videoElement!.evaluate((element) => element.isConnected)).toBe(true);
    });
  });
});
