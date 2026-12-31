import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import {
  areaPoint,
  bootFeed,
  expectFeedbackGone,
  feedbackShownDuring,
  holdList,
  mousePointer,
  seekCurrentVideo,
  skim,
  videoState,
  type Area,
  type Pointer,
} from "./helpers/gestures";
import { expect, test } from "./helpers/test";
import { currentSlide } from "./helpers/feed";

/**
 * E2E: only the primary mouse button makes gestures, and a press whose release may never come (a context menu was
 * opened, the window lost focus, or the pointer's capture was lost) ends without a tap rather than being left held.
 *
 * @see docs/video-player.md § "Gestures"
 */

let pointer: Pointer;

test.beforeEach(async ({ page, request }) => {
  await bootFeed(page, request);
  pointer = mousePointer(page);
  await seekCurrentVideo(page, 6);
});
test.afterEach(async ({ request }) => setTvConfig(request, null));

/** As a context menu opening would (a right-click, or Ctrl+click on macOS) */
const openContextMenu = (page: Page) =>
  currentSlide(page).locator("video").dispatchEvent("contextmenu", { bubbles: true, cancelable: true });

const blurWindow = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("blur")));

/** Record each press's pointer, so its capture can be released with {@link releasePointerCapture} */
const recordPresses = (page: Page) =>
  page.evaluate(() => {
    window.addEventListener(
      "pointerdown",
      (event) => {
        (window as { lastPress?: PointerEvent }).lastPress = event;
      },
      { capture: true },
    );
  });

/** As the browser releasing the pointer the last press captured, with the pointer still down */
const releasePointerCapture = (page: Page) =>
  page.evaluate(() => {
    const press = (window as { lastPress?: PointerEvent }).lastPress;
    if (!(press?.target instanceof Element) || !press.target.hasPointerCapture(press.pointerId)) {
      throw new Error("The last press has no pointer capture");
    }
    press.target.releasePointerCapture(press.pointerId);
  });

test.describe("Gestures with other mouse buttons", () => {
  for (const area of ["left", "right"] as Area[]) {
    test(`a right-click on the ${area} doesn't skip`, async ({ page }) => {
      const { x, y } = await areaPoint(page, area);
      await page.mouse.move(x, y);
      const before = (await videoState(currentSlide(page))).currentTime;
      await page.mouse.down({ button: "right" });
      await page.mouse.up({ button: "right" });

      await page.waitForTimeout(300);
      expect(Math.abs((await videoState(currentSlide(page))).currentTime - before)).toBeLessThan(1);
    });
  }

  test("holding the right button does nothing", async ({ page }) => {
    const { x, y } = await areaPoint(page, "right");
    await page.mouse.move(x, y);
    const shown = await feedbackShownDuring(page, async () => {
      await page.mouse.down({ button: "right" });
      await page.waitForTimeout(600);
    });
    expect(shown).toEqual([]);
    await expect(holdList(page)).toHaveCount(0);
    const held = await videoState(currentSlide(page));
    expect(held.playbackRate).toBe(1);
    expect(held.paused).toBe(false);
    await page.mouse.up({ button: "right" });
  });
});

test.describe("A press whose release may never come", () => {
  test("a context menu opened before the hold registers ends the press without a tap", async ({ page }) => {
    const before = (await videoState(currentSlide(page))).currentTime;
    const shown = await feedbackShownDuring(page, async () => {
      await pointer.down(await areaPoint(page, "right"));
      await openContextMenu(page);
      await page.waitForTimeout(600);
      await pointer.up();
    });

    expect(shown).toEqual([]);
    await expect(holdList(page)).toHaveCount(0);
    const after = await videoState(currentSlide(page));
    expect(after.playbackRate).toBe(1);
    // A tap would have skipped forwards
    expect(after.currentTime - before).toBeLessThan(2);
  });

  test("a context menu opened during a hold ends it", async ({ page }) => {
    await skim(page, pointer, "middle", "1.5x");

    await openContextMenu(page);
    await expectFeedbackGone(page);
    await expect(holdList(page)).toHaveCount(0);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    await pointer.up();
  });

  test("the window losing focus during a hold ends it", async ({ page }) => {
    await skim(page, pointer, "middle", "1.5x", "backwards");

    await blurWindow(page);
    await expectFeedbackGone(page);
    await expect(holdList(page)).toHaveCount(0);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    await pointer.up();
  });

  test("losing the pointer capture before the hold registers ends the press without a tap or a hold", async ({
    page,
  }) => {
    await recordPresses(page);
    const before = (await videoState(currentSlide(page))).currentTime;
    const shown = await feedbackShownDuring(page, async () => {
      const start = await areaPoint(page, "right");
      await pointer.down(start);
      // Capturing and releasing a pointer take effect with its next event
      await pointer.moveTo({ x: start.x, y: start.y + 1 }, { steps: 1 });
      await releasePointerCapture(page);
      await pointer.moveTo(start, { steps: 1 });
      await page.waitForTimeout(600);
    });

    expect(shown).toEqual([]);
    await expect(holdList(page)).toHaveCount(0);
    const after = await videoState(currentSlide(page));
    expect(after.playbackRate).toBe(1);
    // A tap would have skipped forwards
    expect(after.currentTime - before).toBeLessThan(2);
    await pointer.up();
  });

  test("gestures work again after a press is ended", async ({ page }) => {
    await skim(page, pointer, "middle", "1.5x");
    await blurWindow(page);
    await expectFeedbackGone(page);
    await pointer.up();

    // On a slow machine the first hold can take most of what's left of the video, which would end during the second
    await seekCurrentVideo(page, 1);
    await skim(page, pointer, "middle", "1.5x");
    await pointer.up();
    await expectFeedbackGone(page);
  });
});
