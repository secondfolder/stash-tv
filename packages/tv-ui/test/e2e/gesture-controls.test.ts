import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import {
  areaPoint,
  bootFeed,
  changeSlideWithKeyboard,
  expectCurrentSlide,
  expectFeedback,
  expectSkimming,
  expectFeedbackGone,
  feedbackShownDuring,
  holdList,
  holdListPoint,
  mousePointer,
  openJumps,
  openHoldList,
  pauseCurrentVideo,
  playbackRates,
  seekCurrentVideo,
  shownFeedback,
  skim,
  tap,
  thumbnailShowing,
  timeMovedOver,
  toSide,
  videoState,
  type Pointer,
} from "./helpers/gestures";
import { expect, test } from "./helpers/test";
import { currentIndex, currentSlide, slideAt } from "./helpers/feed";

/**
 * E2E: tapping a slide's video to play/pause and skip, and holding it to open the hold list, to jump or skim, with the
 * feedback overlay showing what it's doing. Each is checked on the first slide and on slides reached later, as
 * every slide has its own gesture handling.
 *
 * @see docs/video-player.md § "Gestures"
 * @see docs/video-player.md § "The hold list"
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

const startingSlides = [
  { name: "the first slide", reach: async () => {} },
  {
    name: "a slide moved to with the keyboard",
    reach: async (page: Page) => {
      await changeSlideWithKeyboard(page, "next");
      await changeSlideWithKeyboard(page, "next");
    },
  },
  {
    name: "a slide the feed moved to when the last video ended",
    reach: async (page: Page) => {
      const index = await currentIndex(page);
      await seekCurrentVideo(page, -0.3);
      await expectCurrentSlide(page, index + 1);
    },
  },
];

for (const start of startingSlides) {
  test.describe(`Gestures on ${start.name}`, () => {
    let pointer: Pointer;

    test.beforeEach(async ({ page, request }) => {
      await bootFeed(page, request);
      await start.reach(page);
      pointer = mousePointer(page);
      await seekCurrentVideo(page, 2);
    });

    test.describe("tapping", () => {
      test("the middle pauses the video, and again plays it, without any feedback", async ({ page }) => {
        const middle = await areaPoint(page, "middle");

        expect(await feedbackShownDuring(page, () => tap(pointer, middle))).toEqual([]);
        expect((await videoState(currentSlide(page))).paused).toBe(true);
        expect(await timeMovedOver(page, 300)).toBe(0);

        expect(await feedbackShownDuring(page, () => tap(pointer, middle))).toEqual([]);
        expect((await videoState(currentSlide(page))).paused).toBe(false);
      });

      // A third of these short videos, or less to land on a marker if there's one just past that
      test("the right skips forwards", async ({ page }) => {
        const before = (await videoState(currentSlide(page))).currentTime;

        expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, "right")))).toEqual([]);

        const after = await videoState(currentSlide(page));
        expect(after.currentTime - before).toBeGreaterThan(3.5);
        expect(after.currentTime - before).toBeLessThan(6);
        expect(after.paused).toBe(false);
      });

      test("the right near the end moves on to the next slide", async ({ page }) => {
        const index = await currentIndex(page);
        await seekCurrentVideo(page, -3);

        expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, "right")))).toEqual([]);

        await expectCurrentSlide(page, index + 1);
      });

      test("the left skips backwards", async ({ page }) => {
        await seekCurrentVideo(page, 9);

        expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, "left")))).toEqual([]);

        const after = await videoState(currentSlide(page));
        expect(after.currentTime).toBeGreaterThan(4.5);
        expect(after.currentTime).toBeLessThan(7.6);
        expect(after.paused).toBe(false);
      });

      test("the left less than a skip from the start goes back to the start", async ({ page }) => {
        const index = await currentIndex(page);
        await seekCurrentVideo(page, 3);

        expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, "left")))).toEqual([]);

        expect(await currentIndex(page)).toBe(index);
        expect((await videoState(currentSlide(page))).currentTime).toBeLessThan(0.8);
      });
    });

    test.describe("holding", () => {
      test("opens the hold list, playing on, and closes it when let go of without dragging", async ({ page }) => {
        const startedAt = Date.now();
        const before = (await videoState(currentSlide(page))).currentTime;
        await openHoldList(page, pointer);

        expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
        await pointer.up();

        await expect(holdList(page)).toHaveCount(0);
        const after = await videoState(currentSlide(page));
        expect(after.paused).toBe(false);
        // Only played on, without skipping
        expect(after.currentTime - before).toBeLessThan((Date.now() - startedAt) / 1000 + 0.3);
      });

      test("and dragging to a rate skims at it until released", async ({ page }) => {
        const dragTo = await skim(page, pointer, "middle", "1.5x");
        expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1.5 });

        await dragTo("4x");
        await expectSkimming(page, "4x");
        expect((await videoState(currentSlide(page))).playbackRate).toBe(4);

        const beforeRelease = (await videoState(currentSlide(page))).currentTime;
        await pointer.up();
        await expectFeedbackGone(page);
        await expect(holdList(page)).toHaveCount(0);
        const released = await videoState(currentSlide(page));
        expect(released).toMatchObject({ paused: false, playbackRate: 1 });
        // Letting go isn't a tap: it doesn't skip
        expect(released.currentTime - beforeRelease).toBeLessThan(2);
      });

      test("and dragging to a rate on the left rewinds, showing a thumbnail of where it is past 2x", async ({
        page,
      }) => {
        await seekCurrentVideo(page, 10);
        const dragTo = await skim(page, pointer, "middle", "1.5x", "backwards");
        expect((await videoState(currentSlide(page))).paused).toBe(true);
        expect(await timeMovedOver(page, 1000)).toBeLessThan(-0.8);
        expect(await thumbnailShowing(page)).toBe(false);

        await dragTo("4x", "backwards");
        await expectSkimming(page, "4x", "backwards");
        await expect.poll(() => thumbnailShowing(page)).toBe(true);

        await pointer.up();
        await expectFeedbackGone(page);
        await expect.poll(() => thumbnailShowing(page)).toBe(false);
        expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
      });

      test("and changing to jumps, then holding one says where it goes, and letting go makes it", async ({ page }) => {
        await openJumps(page, pointer);
        await pointer.down(await holdListPoint(page, "5s"));
        await expect
          .poll(() => shownFeedback(page).then((feedback) => feedback?.text))
          .toMatch(/^Let go to jump 5s → 0:\d\d$/);

        const before = (await videoState(currentSlide(page))).currentTime;
        await pointer.up();

        await expect.poll(async () => (await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(4.5);
        await expectFeedbackGone(page);
        expect((await videoState(currentSlide(page))).paused).toBe(false);
      });
    });
  });
}

test.describe("Gestures", () => {
  let pointer: Pointer;

  test.describe("on the first slide", () => {
    test.beforeEach(async ({ page, request }) => {
      await bootFeed(page, request);
      pointer = mousePointer(page);
    });

    test("tapping the left near the start stays at the start, with no slide before it", async ({ page }) => {
      await seekCurrentVideo(page, 1);

      await tap(pointer, await areaPoint(page, "left"));

      await page.waitForTimeout(300);
      expect(await currentIndex(page)).toBe(0);
      expect((await videoState(currentSlide(page))).currentTime).toBeLessThan(0.8);
    });

    test("tapping the left near the start of a later slide goes back to the slide before", async ({ page }) => {
      await changeSlideWithKeyboard(page, "next");
      await seekCurrentVideo(page, 1);

      await tap(pointer, await areaPoint(page, "left"));

      await expectCurrentSlide(page, 0);
    });

    // Its big play button lets presses through to the video
    test("tapping the middle of a paused video plays it", async ({ page }) => {
      await pauseCurrentVideo(page);
      const box = await currentSlide(page).boundingBox();
      if (!box) throw new Error("The current slide has no box");

      const middle = { x: box.x + box.width / 2, y: box.y + box.height * 0.4 };
      expect(await feedbackShownDuring(page, () => tap(pointer, middle))).toEqual([]);

      expect((await videoState(currentSlide(page))).paused).toBe(false);
    });

    for (const area of ["left", "right"] as const) {
      test(`tapping the ${area} of a paused video skips without playing it`, async ({ page }) => {
        await pauseCurrentVideo(page);
        await seekCurrentVideo(page, 6);

        await tap(pointer, await areaPoint(page, area));

        await expect
          .poll(async () => Math.abs((await videoState(currentSlide(page))).currentTime - 6))
          .toBeGreaterThan(2);
        expect(await timeMovedOver(page, 300)).toBe(0);
        expect((await videoState(currentSlide(page))).paused).toBe(true);
      });
    }

    test("skimming a paused video plays it, and pauses it again when released", async ({ page }) => {
      await pauseCurrentVideo(page);

      await skim(page, pointer, "middle", "1.5x");
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1.5 });

      await pointer.up();
      await expectFeedbackGone(page);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, playbackRate: 1 });
    });

    test("rewinding to the start stays there until released, without going to the slide before", async ({ page }) => {
      await seekCurrentVideo(page, 1);

      await skim(page, pointer, "middle", "4x", "backwards");
      // Polled rather than waited for a fixed time: under load the rewind's 100ms ticks come late
      await expect.poll(async () => (await videoState(currentSlide(page))).currentTime).toBe(0);
      await page.waitForTimeout(1000);
      expect((await videoState(currentSlide(page))).currentTime).toBe(0);
      expect(await currentIndex(page)).toBe(0);
      await pointer.up();
      await expectFeedbackGone(page);
    });

    test("a press during which the feed scrolls is not a tap, even if it doesn't leave the slide", async ({ page }) => {
      await pointer.down(await areaPoint(page, "middle"));
      await page.mouse.wheel(0, 40);
      await page.waitForTimeout(300);
      await pointer.up();

      expect(await currentIndex(page)).toBe(0);
      expect((await videoState(currentSlide(page))).paused).toBe(false);
      await expectFeedbackGone(page, { for: 300 });

      // ...and the gestures after it work
      expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, "middle")))).toEqual([]);
      expect((await videoState(currentSlide(page))).paused).toBe(true);
      await skim(page, pointer, "middle", "1.5x");
      await pointer.up();
      await expectFeedbackGone(page);
    });

    test("a press the feed scrolls away from during is not a tap", async ({ page }) => {
      await pointer.down(await areaPoint(page, "middle"));
      await page.mouse.wheel(0, 720);
      await expectCurrentSlide(page, 1);
      await pointer.up();

      await expectFeedbackGone(page);
      // A tap would have played it again
      expect((await videoState(slideAt(page, 0))).paused).toBe(true);
    });
  });

  test("restore the playback rate the user chose, without changing it on other slides", async ({ page, request }) => {
    await bootFeed(page, request, { playbackRate: 1.25 });
    pointer = mousePointer(page);
    expect(Object.values(await playbackRates(page))).toEqual([1.25, 1.25, 1.25]);

    await skim(page, pointer, "middle", "1.5x");
    await expect.poll(() => playbackRates(page)).toEqual({ 0: 1.5, 1: 1.25, 2: 1.25 });

    await pointer.up();
    await expectFeedbackGone(page);
    expect(await playbackRates(page)).toEqual({ 0: 1.25, 1: 1.25, 2: 1.25 });
    await changeSlideWithKeyboard(page, "next");
    expect((await videoState(currentSlide(page))).playbackRate).toBe(1.25);
  });

  test("leave the video muted if it was muted during a hold", async ({ page, request }) => {
    await bootFeed(page, request, { volume: 1 });
    pointer = mousePointer(page);

    await skim(page, pointer, "middle", "1.5x");
    await page.keyboard.press("m");
    await expect.poll(async () => (await videoState(currentSlide(page))).muted).toBe(true);
    await pointer.up();

    await expectFeedbackGone(page);
    expect((await videoState(currentSlide(page))).muted).toBe(true);
  });

  test("leave the video's sound as it was", async ({ page, request }) => {
    await bootFeed(page, request, { volume: 1 });
    pointer = mousePointer(page);
    await seekCurrentVideo(page, 6);
    expect((await videoState(currentSlide(page))).muted).toBe(false);

    for (const direction of ["forwards", "backwards"] as const) {
      await skim(page, pointer, "middle", "1.5x", direction);
      await pointer.up();
      await expectFeedbackGone(page, { for: 0 });
      expect((await videoState(currentSlide(page))).muted).toBe(false);
    }
  });
});

// Scene 1's markers are at 1s and 8s
test.describe("Jumping between markers", () => {
  test.beforeEach(async ({ page, request }) => {
    await bootFeed(page, request, {
      channels: [
        { id: "one-scene", sources: [{ type: "item-list", entityType: "scene", name: "One scene", ids: ["scene-1"] }] },
      ],
      lastViewedChannelId: "one-scene",
    });
    await seekCurrentVideo(page, 5);
  });

  test("the hold list says which marker a jump would go to, and goes to it", async ({ page }) => {
    const pointer = mousePointer(page);
    await openJumps(page, pointer);
    const box = await holdList(page).locator(".marker-target").boundingBox();
    if (!box) throw new Error("The hold list has no marker's row");
    const marker = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await pointer.down(marker);
    await expect.poll(() => shownFeedback(page).then((feedback) => feedback?.text)).toMatch(/^Next: ./);
    await pointer.moveTo(toSide(marker, -100));
    await expect.poll(() => shownFeedback(page).then((feedback) => feedback?.text)).toMatch(/^Previous: ./);

    await pointer.up();

    await expect.poll(async () => (await videoState(currentSlide(page))).currentTime).toBeLessThan(3);
  });

  test("the jump list names the markers either side", async ({ page }) => {
    await page.keyboard.down("Shift");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    const targets = currentSlide(page).locator(".JumpList .marker-target");
    await expect(targets).toHaveCount(2);

    const next = await targets.last().textContent();
    await page.keyboard.press("ArrowRight");

    await expectFeedback(page, next ?? "", null);
    expect((await videoState(currentSlide(page))).currentTime).toBeGreaterThanOrEqual(8);
    // There's none after it
    await expect(targets.last()).toHaveText("End");
    await page.keyboard.up("Shift");
  });
});
