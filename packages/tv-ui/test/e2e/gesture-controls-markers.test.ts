import { setTvConfig } from "./helpers/stash";
import {
  bootFeed,
  expectFeedback,
  expectFeedbackGone,
  feedbackShownDuring,
  holdList,
  mousePointer,
  openJumps,
  skim,
  videoState,
  waitForPlayback,
  type Pointer,
} from "./helpers/gestures";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { currentIndex, currentSlide } from "./helpers/feed";
import { allMarkersChannel } from "../helpers/all-media";

/**
 * E2E: gestures on markers, which play a clip of their scene (the offset plugin), have no end timestamp of their own,
 * and are looped by their own `ended` handler.
 *
 * @see docs/video-player.md § "Gestures"
 */

const markersChannel = {
  channels: [allMarkersChannel],
  lastViewedChannelId: "all-markers",
};

let pointer: Pointer;

/**
 * Watch the current slide's video for looping round, which `hasLooped` then tells. Every frame is checked for its time
 * having gone back: polling the time from the test instead can miss a loop, as after one the time is back below where
 * it was for only a moment.
 */
async function watchForLoop(page: Page) {
  await currentSlide(page)
    .locator("video")
    .first()
    .evaluate((video: HTMLVideoElement) => {
      const record = window as unknown as { looped: boolean };
      record.looped = false;
      let last = video.currentTime;
      const sample = () => {
        if (video.currentTime < last) record.looped = true;
        last = video.currentTime;
        if (!record.looped) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
}

const hasLooped = (page: Page) => page.evaluate(() => (window as unknown as { looped: boolean }).looped);

test.afterEach(async ({ request }) => setTvConfig(request, null));

test.describe("Gestures on a marker", () => {
  test.beforeEach(async ({ page, request }) => {
    await bootFeed(page, request, markersChannel);
    pointer = mousePointer(page);
  });

  test("skims at 1.5x until released", async ({ page }) => {
    await skim(page, pointer, "middle", "1.5x");
    expect((await videoState(currentSlide(page))).playbackRate).toBe(1.5);

    await pointer.up();
    await expectFeedbackGone(page);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
  });

  // It's a marker already: only a scene has others to go to
  test("offers no marker to jump to", async ({ page }) => {
    await openJumps(page, pointer);

    await expect(holdList(page).locator(".option")).not.toHaveCount(0);
    await expect(holdList(page).locator(".marker-target")).toHaveCount(0);
  });
});

test.describe("Gestures on a looping marker", () => {
  test.beforeEach(async ({ page, request }) => {
    await bootFeed(page, request, { ...markersChannel, looping: true });
    pointer = mousePointer(page);
  });

  test("holding at 1.5x through the end of its clip loops round, still holding", async ({ page }) => {
    await skim(page, pointer, "middle", "1.5x");

    // The first marker's clip is the last 4s of its scene: at 1.5x it loops within 3s
    await watchForLoop(page);
    await expect.poll(() => hasLooped(page), { timeout: 8000 }).toBe(true);
    expect(await currentIndex(page)).toBe(0);
    await expectFeedback(page, "1.5x", "play");
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1.5 });

    await pointer.up();
    await expectFeedbackGone(page);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
  });

  test("holding at 1.5x carries on when the clip ends before it's looped, as on a slow device", async ({ page }) => {
    await skim(page, pointer, "middle", "1.5x");

    const feedback = await feedbackShownDuring(page, async () => {
      // Whether it ends or loops first is down to timing, so have it say it's ended
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.dispatchEvent(new Event("ended")));
      await page.waitForTimeout(300);
    });
    expect(feedback, "the speed shown never changes").toEqual([]);
    await expectFeedback(page, "1.5x", "play");
    // (It's paused for a moment as it loops)
    await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1.5 });

    await pointer.up();
    await expectFeedbackGone(page);
    await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
  });
});

/** @see docs/video-player.md § "Looping" */
test.describe("A looping marker", () => {
  // Stash's player turned looping off again after it had been turned on, if it was slow to start
  test("loops on a slow device", async ({ page, request }) => {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await bootFeed(page, request, { ...markersChannel, looping: true });

    await expect(currentSlide(page).locator("video").first()).toHaveJSProperty("loop", true);
    await watchForLoop(page);
    await expect.poll(() => hasLooped(page), { timeout: 8000 }).toBe(true);
    await waitForPlayback(page);
    expect(await currentIndex(page)).toBe(0);
  });
});
