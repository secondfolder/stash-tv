import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { bootFeed, changeSlideWithKeyboard, videoState } from './helpers/gestures';
import { setTvConfig } from './helpers/stash';
import { box, currentIndex, currentSlide } from './helpers/feed';

/**
 * The feed overview: the handle showing where the feed is, jumping with it, and the strip and grid pulled out of the
 * screen's edge.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */

const handle = (page: Page) => page.getByTestId('FeedOverview--handle');
const panel = (page: Page) => page.getByTestId('ThumbnailPanel');
const tiles = (page: Page) => page.getByTestId('FeedOverview--tile');
const currentTile = (page: Page) => page.locator('[data-testid="FeedOverview--tile"].current');

/** Press the handle and drag it by the given amounts, in steps, leaving it held */
async function dragHandle(page: Page, dx: number, dy: number) {
  const { x, y, width, height } = await box(handle(page));
  const start = { x: x + width / 2, y: y + height / 2 };
  // Moving the mouse shows the UI if it's auto-hidden, and the handle with it
  await page.mouse.move(start.x, start.y);
  await expect(page.getByTestId('FeedOverview')).not.toHaveClass(/ui-hidden/);
  await expect(handle(page)).toHaveCSS('opacity', '1');
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 12 });
}

/** Pull the panel out from the handle to `width`, and let go */
async function pullTo(page: Page, width: number) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('No viewport');
  const { x, width: handleWidth } = await box(handle(page));
  await dragHandle(page, viewport.width - width - (x + handleWidth / 2), 0);
  await page.mouse.up();
}

test.describe('Feed overview', () => {
  // Pages of 2 leave the default fixtures' 8 scenes with parts of the feed not loaded
  test.beforeEach(async ({ page, request }) => bootFeed(page, request, { pageSize: 2 }));
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  test('the page has no scroll bar', async ({ page }) => {
    expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBe(0);
  });

  test('the handle moves down the edge as the feed moves on', async ({ page }) => {
    const before = await box(handle(page));
    await changeSlideWithKeyboard(page, 'next');
    await expect(handle(page)).toHaveAttribute('aria-valuenow', '2');
    expect((await box(handle(page))).y).toBeGreaterThan(before.y);
  });

  test('the handle is shorter the more items there are: an eighth of the way for 8 is about a third of its track', async ({ page }) => {
    const track = await box(page.locator('.feed-track'));
    const bar = await box(handle(page).locator('.handle-bar'));
    // Half the track for 2 items, then shorter on a log scale: 2 / (1 + log2(8)) of the way from the minimum to half
    expect(bar.height).toBeGreaterThan(track.height / 4);
    expect(bar.height).toBeLessThan(track.height / 2);
  });

  test('hovering over the handle slides it out with a chevron pointing in', async ({ page }) => {
    const before = await box(handle(page).locator('.handle-bar'));
    const { x, y, width, height } = await box(handle(page));
    await page.mouse.move(x + width / 2, y + height / 2);
    await expect.poll(async () => (await box(handle(page).locator('.handle-bar'))).width).toBeGreaterThan(before.width + 10);
    await expect(handle(page).locator('.handle-bar svg')).toHaveCSS('opacity', '1');
  });

  test('dragging the handle down shows where it would go, then jumps there, loaded or not', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await dragHandle(page, 0, viewport.height);
    const bubble = page.getByTestId('FeedOverview--jump-bubble');
    await expect(bubble).toContainText('8 of 8');
    await page.mouse.up();

    await expect.poll(() => currentIndex(page)).toBe(7);
    await expect(currentSlide(page)).toContainText('Horizon Hush');
    await expect(bubble).toHaveCount(0);
  });

  test('pulling the handle in opens the strip, centred on what\'s playing, and further the grid', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');

    await pullTo(page, 140);
    await expect(panel(page)).toBeVisible();
    // A strip one thumbnail wide, the playing item's outlined
    const strip = await box(panel(page));
    expect(strip.width).toBeLessThan(viewport.width / 2);
    await expect(currentTile(page)).toBeVisible();
    const stripTiles = await tiles(page).evaluateAll(elements => new Set(elements.map(element => element.getBoundingClientRect().left)).size);
    expect(stripTiles).toBe(1);

    await pullTo(page, viewport.width - 20);
    await expect.poll(async () => (await box(panel(page))).width).toBeGreaterThan(viewport.width - 2);
    await expect(page.getByRole('slider', { name: 'Thumbnail size' })).toBeVisible();
    const gridColumns = await tiles(page).evaluateAll(elements => new Set(elements.map(element => Math.round(element.getBoundingClientRect().left))).size);
    expect(gridColumns).toBeGreaterThan(1);
  });

  test('widens the strip into more columns as it\'s pulled further', async ({ page }) => {
    await pullTo(page, 140);
    await expect(currentTile(page)).toBeVisible();

    // Held part way between the strip and the grid: wide enough for two columns (the strip is about 210px)
    await dragHandle(page, -300, 0);
    await expect.poll(async () => tiles(page).evaluateAll(elements => new Set(elements.map(element => Math.round(element.getBoundingClientRect().left))).size)).toBe(2);
    await page.mouse.up();
  });

  test('the tab on the strip\'s edge opens the grid when tapped', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await pullTo(page, 140);
    const tab = page.getByTestId('FeedOverview--tab');
    await expect(tab).toBeVisible();
    // On the strip's inner edge, in the middle
    await expect.poll(async () => {
      const [tabBox, panelBox] = [await box(tab), await box(panel(page))];
      return Math.round(tabBox.x + tabBox.width - panelBox.x);
    }).toBe(0);
    const tabBox = await box(tab);
    expect(Math.abs(tabBox.y + tabBox.height / 2 - viewport.height / 2)).toBeLessThan(2);

    await tab.click();
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    await expect(tab).toHaveCount(0);
  });

  test('pinching the grid makes the thumbnails bigger, fitting fewer columns', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await pullTo(page, viewport.width - 20);
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    const columns = () => tiles(page).evaluateAll(elements => new Set(elements.map(element => Math.round(element.getBoundingClientRect().left))).size);
    const before = await columns();

    // A trackpad's pinch comes as a wheel with Ctrl held
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -60);
    await page.keyboard.up('Control');

    await expect.poll(columns).toBeLessThan(before);
  });

  test('tapping a thumbnail plays it and closes the panel', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await pullTo(page, viewport.width - 20);
    const third = tiles(page).nth(2);
    await expect(third).not.toHaveClass(/loading/);
    await third.click();

    await expect(panel(page)).toHaveCount(0);
    await expect.poll(() => currentIndex(page)).toBe(2);
  });

  test('holding a thumbnail plays its preview in place, without playing the item', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await pullTo(page, viewport.width - 20);
    // Settled, so the thumbnail doesn't move from under the pointer
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    const third = tiles(page).nth(2);
    await expect(third).toHaveAttribute('aria-label', /.+/);
    const { x, y, width, height } = await box(third);

    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect(page.getByTestId('FeedOverview--preview')).toBeVisible();
    expect(await page.getByTestId('FeedOverview--preview').evaluate((video: HTMLVideoElement) => video.muted)).toBe(true);
    await page.mouse.up();

    await expect(page.getByTestId('FeedOverview--preview')).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    expect(await currentIndex(page)).toBe(0);
  });

  test('the grid pauses the video it covers, and closing it plays it again', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await pullTo(page, viewport.width - 20);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);

    await panel(page).getByRole('button', { name: 'Close' }).click();
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  });

  test('looks right', async ({ page }, testInfo) => {
    const dir = process.env.E2E_SCREENSHOT_DIR;
    test.skip(!dir, 'Only for looking at the overview by eye');
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport');
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-closed.png` });
    await dragHandle(page, 0, viewport.height / 2);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-jump.png` });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await pullTo(page, 140);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-strip.png` });
    await pullTo(page, viewport.width - 20);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-grid.png` });
  });
});
