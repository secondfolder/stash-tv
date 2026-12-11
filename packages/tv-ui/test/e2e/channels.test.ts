import { type Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { setTvConfig } from './helpers/stash';
import { box, currentSlide } from './helpers/feed';
import { stoppedMoving } from './helpers/layout';
import { allMarkersChannel, allScenesChannel } from '../helpers/all-media';

/**
 * E2E tests: reordering channels in the Settings tab, which needs pointer events and layout.
 *
 * @see docs/channels.md § "Settings UI"
 */

/** The channels listed in the settings panel, as their names (not the filters that aren't channels, below them) */
function listedChannels(page: Page) {
  return page.locator('.ChannelList .channel:not(.not-a-channel, .new-filter) .channel-name');
}

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

test("keeps the temporary channel last when a channel's dragged below it", async ({ page, request }) => {
  await setTvConfig(request, {
    channels: [
      allScenesChannel,
      allMarkersChannel,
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

// @see docs/channels.md § "Add channel from filter"
test('a filter added as a channel flies up from its row into the channels', async ({ page, request }) => {
  await setTvConfig(request, {
    channels: [allScenesChannel],
    lastViewedChannelId: 'all-scenes',
    otherFiltersExpanded: true,
  });
  await page.goto('/');
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  const filterRow = page.locator('.ChannelList .not-a-channel').filter({ hasText: 'Beta Markers' });
  await stoppedMoving(page.locator('.ChannelList'));
  const from = await box(filterRow);
  // Held at its start, to catch it there however slowly the box is read (slowed down instead, CI read it too late)
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });

  await filterRow.getByRole('button', { name: 'Add as channel' }).click();

  const channelRow = page.locator('.ChannelList .channel:not(.not-a-channel, .new-filter)').filter({ hasText: 'Beta Markers' });
  // It starts where the filter's row was, below the list, and comes up into it
  await expect.poll(async () => Math.abs((await box(channelRow)).y - from.y)).toBeLessThan(5);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await stoppedMoving(channelRow);
  const to = await box(channelRow);
  expect(to.y).toBeLessThan(from.y - 40);
  await expect(listedChannels(page)).toHaveText(['All scenes', 'Beta Markers']);
});
