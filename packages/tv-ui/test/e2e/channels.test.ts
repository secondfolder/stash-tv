import { type Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { setTvConfig } from './helpers/stash';
import { box, currentSlide } from './helpers/feed';
import { stoppedMoving } from './helpers/layout';

/**
 * E2E tests: reordering channels in the Settings tab, which needs pointer events and layout.
 *
 * @see docs/channels.md § "Settings UI"
 */

/** The channels listed in the settings panel, as their names (not the filters that aren't channels, below them) */
function listedChannels(page: Page) {
  return page.locator('.ChannelList .channel:not(.not-a-channel) .channel-name');
}

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

test("keeps the temporary channel last when a channel's dragged below it", async ({ page, request }) => {
  await setTvConfig(request, {
    channels: [
      { id: 'all-scenes', sources: [{ type: 'all', entityType: 'scene', randomise: false }] },
      { id: 'all-markers', sources: [{ type: 'all', entityType: 'marker', randomise: false }] },
    ],
    lastViewedChannelId: 'all-scenes',
  });
  await page.goto('/');
  // The temporary channel, from the first scene's tag's popover
  await currentSlide(page).getByRole('button', { name: 'Show scene info' }).click();
  await currentSlide(page).getByTestId('MediaSlide--sceneInfo').getByRole('link', { name: 'Beta' }).click();
  await page.getByRole('dialog', { name: 'Beta' }).getByRole('button', { name: 'Show scenes with this tag' }).click();
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  await expect(listedChannels(page)).toHaveText(['All scenes', 'All markers', 'Beta']);

  const handle = page.locator('.ChannelList .channel').filter({ hasText: 'All scenes' }).locator('.drag-handle svg');
  await stoppedMoving(page.locator('.ChannelList')); // The settings panel's finished sliding in
  const handleBox = await box(handle);
  const temporaryBox = await box(page.locator('.ChannelList .channel.temporary'));
  const x = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  const endY = temporaryBox.y + temporaryBox.height / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(x, startY + (endY - startY) * step / 20);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();

  await expect(listedChannels(page)).toHaveText(['All markers', 'All scenes', 'Beta']);
});

// @see docs/channels.md § "Other filters"
test('a filter added as a channel flies up from its row into the channels', async ({ page, request }) => {
  await setTvConfig(request, {
    channels: [{ id: 'all-scenes', sources: [{ type: 'all', entityType: 'scene', randomise: false }] }],
    lastViewedChannelId: 'all-scenes',
    otherFiltersExpanded: true,
  });
  await page.goto('/');
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  const filterRow = page.locator('.ChannelList .not-a-channel').filter({ hasText: 'Beta Markers' });
  await stoppedMoving(page.locator('.ChannelList'));
  const from = await box(filterRow);
  // Slowed down, to catch it on its way
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });

  await filterRow.getByRole('button', { name: 'Add as channel' }).click();

  const channelRow = page.locator('.ChannelList .channel:not(.not-a-channel)').filter({ hasText: 'Beta Markers' });
  // It starts where the filter's row was, below the list, and comes up into it
  expect(Math.abs((await box(channelRow)).y - from.y)).toBeLessThan(40);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await stoppedMoving(channelRow);
  const to = await box(channelRow);
  expect(to.y).toBeLessThan(from.y - 40);
  await expect(listedChannels(page)).toHaveText(['All scenes', 'Beta Markers']);
});
