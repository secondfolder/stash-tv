import type { Page } from "@playwright/test";
import { graphql, setTvConfig } from "./helpers/stash";
import { bootFeed, pauseCurrentVideo, seekCurrentVideo, touchPointer, videoState } from "./helpers/gestures";
import { box, currentSlide } from "./helpers/feed";
import { expect, test } from "./helpers/test";

/**
 * E2E: a finger on the progress bar. Tapping it seeks and dragging along it scrubs, but holding it still only shows the
 * markers. What the browser and Video.js make of a touch is what matters here, so jsdom can't test it.
 *
 * @see docs/video-player.md § "Touching the progress bar"
 */

const iPhoneUserAgent =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const devices = [
  {
    name: "a touch screen",
    use: { hasTouch: true, viewport: { width: 700, height: 800 } },
    marker: ".vjs-marker-range",
  },
  {
    name: "an iPhone",
    use: { hasTouch: true, isMobile: true, viewport: { width: 400, height: 700 }, userAgent: iPhoneUserAgent },
    marker: ".vjs-marker",
  },
];

/** The first slide (the newest scene), 12s long */
const scene = { id: "scene-7", duration: 12 };

/** What shows where on the bar the finger (or mouse) is, as if to go there: the time and the preview, besides the knob */
const timeThere = (page: Page) => currentSlide(page).locator(".vjs-mouse-display .vjs-time-tooltip");
const preview = (page: Page) => currentSlide(page).locator(".vjs-vtt-thumbnail-display");

/** Whether the knob at the finger is shown */
const knobShown = (page: Page) =>
  currentSlide(page)
    .locator(".vjs-mouse-display")
    .evaluate(
      (element) =>
        getComputedStyle(element).display !== "none" && getComputedStyle(element, "::before").display !== "none",
    );

const time = async (page: Page) => (await videoState(currentSlide(page))).currentTime;

for (const device of devices) {
  test.describe(`Touching the progress bar on ${device.name}`, () => {
    test.use(device.use);

    let markerId: string;
    let pointer: ReturnType<typeof touchPointer>;
    const marker = (page: Page) => currentSlide(page).locator(device.marker);

    /** The point `seconds` along the progress bar, `above` px above its middle */
    async function pointAt(page: Page, seconds: number, above = 0) {
      const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
      return { x: bar.x + (bar.width * seconds) / scene.duration, y: bar.y + bar.height / 2 - above };
    }

    test.beforeEach(async ({ page, request }) => {
      const data = await graphql(
        request,
        `mutation ($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }`,
        // Too short to be drawn at its real length
        { input: { title: "Tiny", seconds: 9, end_seconds: 9.01, scene_id: scene.id, primary_tag_id: "tag-alpha" } },
      );
      markerId = data.sceneMarkerCreate.id;
      await bootFeed(page, request, { uiAutoHideDelay: 1 });
      pointer = touchPointer(page);
      await pauseCurrentVideo(page);
      await seekCurrentVideo(page, 2);
      await expect(marker(page)).toHaveCount(1);
      await expect(marker(page)).toHaveCSS("opacity", "0");
    });
    test.afterEach(async ({ request }) => {
      await setTvConfig(request, null);
      await graphql(request, `mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }`, { id: markerId });
    });

    test("holding it only shows the markers, without seeking or looking as if it will", async ({ page }) => {
      const barHeight = async () => (await box(currentSlide(page).locator(".vjs-progress-holder"))).height;
      const heightBefore = await barHeight();
      await pointer.down(await pointAt(page, 6));
      await expect(marker(page)).toHaveCSS("opacity", "1");
      await expect.poll(barHeight).toBeGreaterThan(heightBefore);
      // The bar still shows the video where it was
      expect(await knobShown(page)).toBe(false);
      const played = await box(currentSlide(page).locator(".vjs-play-progress"));
      expect(played.x + played.width).toBeCloseTo((await pointAt(page, 2)).x, -1);
      await page.waitForTimeout(400);
      await expect(timeThere(page)).toBeHidden();
      await expect(preview(page)).toBeHidden();
      await pointer.up();
      await expect(timeThere(page)).toBeHidden();
      // They stay a while, then go, though nothing's touched since
      await expect(marker(page)).toHaveCSS("opacity", "1");
      await expect(marker(page)).toHaveCSS("opacity", "0");
      expect(await time(page)).toBeCloseTo(2, 1);
    });

    test("nothing stays shown for being hovered over after the finger lifts, as iOS has it, until a mouse moves there", async ({
      page,
    }) => {
      // A mouse left on the bar has it hovered over, as a finger does on iOS
      const { x, y } = await pointAt(page, 8);
      await page.mouse.move(x, y);
      await expect(marker(page)).toHaveCSS("opacity", "1");
      expect(await knobShown(page)).toBe(true);

      await pointer.down(await pointAt(page, 6));
      await page.waitForTimeout(400);
      expect(await knobShown(page)).toBe(false);
      await pointer.up();
      expect(
        await currentSlide(page)
          .locator(".vjs-progress-control")
          .evaluate((bar) => bar.matches(":hover")),
      ).toBe(true);
      expect(await knobShown(page)).toBe(false);
      await expect(marker(page)).toHaveCSS("opacity", "0");

      await page.mouse.move(x + 10, y);
      await expect(marker(page)).toHaveCSS("opacity", "1");
      expect(await knobShown(page)).toBe(true);
    });

    test("holding it while the UI is auto-hidden shows the markers without seeking", async ({ page }) => {
      const controlBar = currentSlide(page).locator(".vjs-control-bar");
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => {
          video.loop = true;
          return video.play();
        });
      await pointer.down(await pointAt(page, 6, 200));
      await pointer.moveTo(await pointAt(page, 6, 220), { steps: 3 });
      await page.waitForTimeout(200);
      await pointer.up();
      await expect(controlBar).toHaveCSS("opacity", "0");

      const before = await time(page);
      await pointer.down(await pointAt(page, 11));
      await expect(controlBar).toHaveCSS("opacity", "1");
      await expect(marker(page)).toHaveCSS("opacity", "1");
      expect(await knobShown(page)).toBe(false);
      await page.waitForTimeout(400);
      await pointer.up();
      expect(await knobShown(page)).toBe(false);
      const { currentTime, paused } = await videoState(currentSlide(page));
      expect(currentTime).toBeLessThan(before + 3);
      expect(paused).toBe(false);
    });

    test("a finger just above or below it is on it", async ({ page }) => {
      for (const above of [11, -11]) {
        await pointer.down(await pointAt(page, 6, above));
        await expect(currentSlide(page).locator(".video-js")).toHaveClass(/progress-bar-touched/);
        await page.waitForTimeout(400);
        await pointer.up();
        await expect(currentSlide(page).locator(".video-js")).not.toHaveClass(/progress-bar-touched/);
      }
      expect(await time(page)).toBeCloseTo(2, 1);
    });

    test("holding it doesn't pause a playing video", async ({ page }) => {
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.play());
      await pointer.down(await pointAt(page, 8));
      await page.waitForTimeout(400);
      expect((await videoState(currentSlide(page))).paused).toBe(false);
      await pointer.up();
      await page.waitForTimeout(300);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false });
      expect(await time(page)).toBeLessThan(5);
    });

    test("tapping it seeks there, once, and shows the markers", async ({ page }) => {
      await pointer.down(await pointAt(page, 6));
      await pointer.up();
      await expect(marker(page)).toHaveCSS("opacity", "1");
      await expect.poll(() => time(page)).toBeCloseTo(6, 0);
      // Neither the browser's mouse events nor anything else moves or plays it after
      await page.waitForTimeout(500);
      expect(await time(page)).toBeCloseTo(6, 0);
      expect((await videoState(currentSlide(page))).paused).toBe(true);
    });

    test("tapping it leaves a playing video playing", async ({ page }) => {
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.play());
      await pointer.down(await pointAt(page, 6));
      await pointer.up();
      await expect.poll(() => time(page)).toBeGreaterThan(5.5);
      await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    });

    test("dragging along it scrubs, even after holding it still", async ({ page }) => {
      await pointer.down(await pointAt(page, 6));
      await page.waitForTimeout(400);
      expect(await time(page)).toBeCloseTo(2, 1);
      await pointer.moveTo(await pointAt(page, 8), { steps: 8 });
      await expect.poll(() => time(page)).toBeCloseTo(8, 0);
      expect(await knobShown(page)).toBe(true);
      await expect(timeThere(page)).toBeVisible();
      await expect(timeThere(page)).toHaveText(/^0?0:0[78]$/);
      await expect(preview(page)).toBeVisible();
      await pointer.up();
      await expect(preview(page)).toBeHidden();
      await page.waitForTimeout(300);
      expect(await time(page)).toBeCloseTo(8, 0);

      // It's let go of: the next touch isn't part of it
      await pointer.down(await pointAt(page, 3));
      await page.waitForTimeout(400);
      await pointer.up();
      expect(await time(page)).toBeCloseTo(8, 0);
    });

    test("a scrub the browser cancels ends", async ({ page }) => {
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.play());
      await pointer.down(await pointAt(page, 5));
      await pointer.moveTo(await pointAt(page, 7), { steps: 5 });
      await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);
      await pointer.cancel();
      await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    });

    test("tapping a marker plays from its start, but holding it does nothing", async ({ page }) => {
      // Shows it, and moves it to where it's pressed
      await pointer.down(await pointAt(page, 6));
      await page.waitForTimeout(400);
      await pointer.up();
      await expect(marker(page)).toHaveCSS("opacity", "1");
      await page.waitForTimeout(400);
      const { x, y, width, height } = await box(marker(page));
      const end = { x: x + width - 1, y: y + height / 2 };
      await pointer.down(end);
      await page.waitForTimeout(400);
      await pointer.up();
      expect(await time(page)).toBeCloseTo(2, 1);

      await pointer.down(end);
      await pointer.up();
      await expect.poll(() => time(page)).toBeCloseTo(9, 2);
      await page.waitForTimeout(300);
      expect(await time(page)).toBeCloseTo(9, 2);
    });

    test("dragging straight up from it raises the timeline frames, pausing the video where it was", async ({
      page,
    }) => {
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.play());
      await expect.poll(() => time(page)).toBeGreaterThan(2);
      await pointer.down(await pointAt(page, 8));
      await pointer.moveTo(await pointAt(page, 8, 250), { steps: 10 });
      await expect(currentSlide(page).getByTestId("ThumbnailPanel")).toBeVisible();
      await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);
      expect(await time(page)).toBeLessThan(5);
      await pointer.up();
      await page.waitForTimeout(400);
      expect(await time(page)).toBeLessThan(5);
      await expect(currentSlide(page).getByTestId("ThumbnailPanel")).toBeVisible();
    });
  });
}
