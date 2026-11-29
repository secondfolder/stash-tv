import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { bootFeed, seekCurrentVideo, videoState } from './helpers/gestures';
import { setTvConfig } from './helpers/stash';
import { box, currentSlide } from './helpers/feed';

/**
 * The timeline frames: dragging up while scrubbing the progress bar raises a strip of frames from the video, then a
 * grid, and closing it without picking one goes back to where the video was.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */

const progressBar = (page: Page) => currentSlide(page).locator('.vjs-progress-control');
const frames = (page: Page) => currentSlide(page).getByTestId('TimelineFrames--frame');
const panel = (page: Page) => currentSlide(page).getByTestId('ThumbnailPanel');

/** Press the progress bar at `fraction` of the way along, scrub to `toFraction`, then drag up by `up`, leaving it held */
async function scrubThenDragUp(page: Page, fraction: number, toFraction: number, up: number) {
  // Moving the mouse shows the UI if it's auto-hidden, and the progress bar with it, which moves as it shows
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('No viewport');
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.move(viewport.width / 3, viewport.height / 2, { steps: 3 });
  await expect(currentSlide(page)).not.toHaveClass(/hide-controls/);
  await page.waitForTimeout(300);
  const bar = await box(progressBar(page));
  const y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x + bar.width * fraction, y);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width * toFraction, y, { steps: 5 });
  await page.mouse.move(bar.x + bar.width * toFraction, y - up, { steps: 10 });
}

async function currentTime(page: Page) {
  return currentSlide(page).locator('video').evaluate((video: HTMLVideoElement) => video.currentTime);
}

test.describe('Timeline frames', () => {
  test.beforeEach(async ({ page, request }) => {
    await bootFeed(page, request);
    await seekCurrentVideo(page, 2);
  });
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  test('dragging up while scrubbing raises a strip of the video\'s frames, each with its time, and keeps it paused', async ({ page }) => {
    // Past half the strip's height, so it settles on the strip (the mock's frames are portrait, so it's tall)
    await scrubThenDragUp(page, 0.2, 0.6, 250);
    await expect(panel(page)).toBeVisible();
    await expect(frames(page).first()).toBeVisible();
    // A strip: one row
    const tops = await frames(page).evaluateAll(elements => new Set(elements.map(element => Math.round(element.getBoundingClientRect().top))).size);
    expect(tops).toBe(1);
    await expect(currentSlide(page).locator('.timeline-frame.current')).toContainText(/^0:0\d$/);
    await page.mouse.up();

    await page.waitForTimeout(500);
    await expect(panel(page)).toBeVisible();
    expect((await videoState(currentSlide(page))).paused).toBe(true);
  });

  test('dragged along with a mouse, the strip scrolls', async ({ page }) => {
    await scrubThenDragUp(page, 0.5, 0.5, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const scroller = panel(page).locator('.thumbnail-panel-scroll');
    const before = await scroller.evaluate(element => element.scrollLeft);
    const strip = await box(panel(page));
    await page.mouse.move(strip.x + strip.width / 2, strip.y + strip.height / 2);
    await page.mouse.down();
    await page.mouse.move(strip.x + strip.width / 2 + 150, strip.y + strip.height / 2, { steps: 10 });
    await page.mouse.up();
    expect(await scroller.evaluate(element => element.scrollLeft)).toBeLessThan(before - 100);
    await expect(panel(page)).toBeVisible();
  });

  test('an ordinary scrub, not dragged up, plays from where it was let go, as before', async ({ page }) => {
    await scrubThenDragUp(page, 0.2, 0.6, 0);
    await page.mouse.up();

    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeGreaterThan(5);
  });

  test('closing without picking a frame goes back to where the video was, and plays on', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await scrubThenDragUp(page, 0.2, 0.7, viewport.height);
    await page.mouse.up();
    // Where the video was is marked on the progress bar
    await expect(progressBar(page).locator('.timeline-origin-tick')).toBeVisible();

    // Dragged back down, by its header, once it's settled at the top
    await expect.poll(async () => (await box(panel(page))).height).toBeGreaterThan(viewport.height / 2);
    await page.waitForTimeout(300);
    const grip = await box(panel(page).locator('.timeline-frames-header'));
    await page.mouse.move(grip.x + 20, grip.y + 6);
    await page.mouse.down();
    await page.mouse.move(grip.x + 20, viewport.height, { steps: 12 });
    await page.mouse.up();

    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeLessThan(4);
  });

  test('picking a frame plays from it', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await scrubThenDragUp(page, 0.2, 0.3, viewport.height);
    await page.mouse.up();
    await expect.poll(async () => (await box(panel(page))).height).toBeGreaterThan(viewport.height / 2);

    await currentSlide(page).getByRole('button', { name: /^0:09/ }).click();

    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeGreaterThanOrEqual(9);
  });

  test('looks right', async ({ page }, testInfo) => {
    const dir = process.env.E2E_SCREENSHOT_DIR;
    test.skip(!dir, 'Only for looking at the frames by eye');
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await scrubThenDragUp(page, 0.2, 0.5, 120);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-timeline-strip.png` });
    await page.mouse.move(viewport.width / 2, 20, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-timeline-grid.png` });
  });
});
