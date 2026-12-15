import { type Locator, type Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { setTvConfig } from './helpers/stash';
import { box, currentSlide } from './helpers/feed';
import { stoppedMoving } from './helpers/layout';
import { allScenesChannel } from '../helpers/all-media';

/**
 * E2E tests: reordering a list of scenes in the list editor, as rows and as a grid, which needs pointer events and
 * layout.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

const listChannel = {
  id: 'my-list',
  sources: [{ type: 'item-list', entityType: 'scene', name: 'My list', ids: ['scene-5', 'scene-8', 'scene-2'] }],
};

/** The list editor's items' titles, in order, as rows or tiles */
function listedItems(page: Page) {
  return page.locator('.ItemListEditorBody').locator('.list-item .item-title, .grid-item .item-title');
}

/** Drags by the handle to the middle of the target, in steps, calling `midway` halfway there */
async function drag(page: Page, handle: Locator, target: Locator, midway?: (pointer: { x: number, y: number }) => Promise<void>) {
  const from = await box(handle);
  const to = await box(target);
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(start.x + (end.x - start.x) * step / 20, start.y + (end.y - start.y) * step / 20);
    await page.waitForTimeout(20);
    if (step === 10) await midway?.({ x: start.x + (end.x - start.x) / 2, y: start.y + (end.y - start.y) / 2 });
  }
  await page.mouse.up();
}

async function openListEditor(page: Page) {
  await page.goto('/');
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  const row = page.locator('.ChannelList .channel').filter({ has: page.locator('.channel-name', { hasText: 'My list' }) });
  await row.getByRole('button', { name: 'Edit channel' }).click();
  await expect(listedItems(page)).toHaveText(['Ember Evening', 'Horizon Hush', 'Blueprint Boulevard']);
  await stoppedMoving(page.locator('.ItemListEditorBody')); // The settings panel's finished sliding in
}

test('reorders a list by dragging its rows', async ({ page, request }) => {
  await setTvConfig(request, { channels: [allScenesChannel, listChannel], lastViewedChannelId: 'my-list' });
  await openListEditor(page);

  const row = (title: string) => page.locator('.ItemListEditorBody .list-item').filter({ hasText: title });
  await drag(page, row('Ember Evening').locator('.drag-handle svg'), row('Blueprint Boulevard'));

  await expect(listedItems(page)).toHaveText(['Horizon Hush', 'Blueprint Boulevard', 'Ember Evening']);
  // The feed shows it in its new order
  await expect(currentSlide(page)).toHaveAttribute('data-scene-id', 'scene-8');
});

test('reorders a list by dragging its thumbnails in the grid, a ghost showing where one goes', async ({ page, request }) => {
  await setTvConfig(request, { channels: [allScenesChannel, listChannel], lastViewedChannelId: 'my-list' });
  await openListEditor(page);
  await page.getByRole('button', { name: 'Grid' }).click();
  await expect(page.locator('.ItemListEditorBody .grid-item')).toHaveCount(3);
  await stoppedMoving(page.locator('.ItemListEditorBody'));

  const tile = (title: string) => page.locator('.ItemListEditorBody .grid-item').filter({ hasText: title });
  // Dragged by its thumbnail: there's no handle
  await expect(page.locator('.ItemListEditorBody .grid-item .drag-handle')).toHaveCount(0);
  await drag(page, tile('Blueprint Boulevard').locator('.item-thumbnail'), tile('Ember Evening'), async (pointer) => {
    // The tile follows the pointer, and its faded ghost is in the place it'll go
    const dragged = await box(tile('Blueprint Boulevard'));
    expect(pointer.x).toBeGreaterThan(dragged.x);
    expect(pointer.x).toBeLessThan(dragged.x + dragged.width);
    const ghost = page.locator('.ItemListEditorBody .grid-ghost');
    await expect(ghost).toBeVisible();
    await expect(ghost).toHaveCSS('filter', /opacity/);
  });

  await expect(listedItems(page)).toHaveText(['Blueprint Boulevard', 'Ember Evening', 'Horizon Hush']);
  await expect(page.locator('.ItemListEditorBody .item-number')).toHaveText(['1', '2', '3']);
  // Once it's slid into its place, the ghost's gone
  await expect(page.locator('.ItemListEditorBody .grid-ghost')).toHaveCount(0);
  // Letting go wasn't a click on what it was let go over: the feed's still on the list's first scene, now Blueprint
  // Boulevard, rather than jumping
  await expect(currentSlide(page)).toHaveAttribute('data-scene-id', 'scene-2');
});

test('widens the drawer, as the filter editor does, for the grid to be seen without scrolling', async ({ page, request }) => {
  const longList = {
    ...listChannel,
    sources: [{ ...listChannel.sources[0], ids: ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5', 'scene-6', 'scene-7', 'scene-8'] }],
  };
  await setTvConfig(request, { channels: [allScenesChannel, longList], lastViewedChannelId: 'my-list' });
  await page.setViewportSize({ width: 1600, height: 500 });
  await page.goto('/');
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  const row = page.locator('.ChannelList .channel').filter({ has: page.locator('.channel-name', { hasText: 'My list' }) });
  await row.getByRole('button', { name: 'Edit channel' }).click();
  const drawer = page.locator('.SettingsPanel .content');
  const drawerWidth = async () => Math.round((await drawer.boundingBox())?.width ?? 0);

  // As rows, it's no shorter for being wider
  await expect(page.locator('.ItemListEditorBody .list-item')).toHaveCount(8);
  await expect.poll(drawerWidth).toBeLessThan(450);

  await page.getByRole('button', { name: 'Grid' }).click();
  // Two columns, as many as there's room for in two thirds of the screen
  await expect.poll(drawerWidth).toBeGreaterThan(800);
  await expect.poll(drawerWidth).toBeLessThan(850);

  await page.getByRole('button', { name: 'List' }).click();
  await expect.poll(drawerWidth).toBeLessThan(450);
});
