import { type Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { setTvConfig } from './helpers/stash';
import { currentSlide } from './helpers/feed';
import { openSettingsSection } from './helpers/settings';
import { allMarkersChannel } from '../helpers/all-media';

/**
 * E2E tests: the Media Player section's scene and marker settings, under Scenes and Markers tabs choosing
 * which it shows, opening on the type the current channel plays.
 *
 * @see docs/settings-panel.md § "Scene and marker settings"
 */

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

async function openMediaPlayerSettings(page: Page) {
  await page.goto('/');
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  await openSettingsSection(page, 'Media Player');
  return page.locator('.entity-type-settings');
}

const sceneSetting = (page: Page) => page.getByText('Play From…');
const markerSetting = (page: Page) => page.getByText('Play Low-res Preview');

test("opens on a channel of scenes' settings, and shows the markers' when asked", async ({ page, request }) => {
  await setTvConfig(request, {});
  const card = await openMediaPlayerSettings(page);

  await expect(card.getByRole('tab', { name: 'Scenes' })).toHaveAttribute('aria-selected', 'true');
  await expect(card).toContainText('The current channel plays scenes.');
  await expect(sceneSetting(page)).toBeVisible();
  await expect(markerSetting(page)).toHaveCount(0);

  await card.getByRole('tab', { name: 'Markers' }).click();

  await expect(markerSetting(page)).toBeVisible();
  await expect(sceneSetting(page)).toHaveCount(0);
  // Settings for both stay outside it
  await expect(page.getByText('Auto Play')).toBeVisible();
});

test("opens on a channel of markers' settings, and shows the scenes' when asked", async ({ page, request }) => {
  await setTvConfig(request, { channels: [allMarkersChannel], lastViewedChannelId: allMarkersChannel.id });
  const card = await openMediaPlayerSettings(page);

  await expect(card.getByRole('tab', { name: 'Markers' })).toHaveAttribute('aria-selected', 'true');
  await expect(card).toContainText('The current channel plays markers.');
  await expect(markerSetting(page)).toBeVisible();

  await card.getByRole('tab', { name: 'Scenes' }).click();

  await expect(sceneSetting(page)).toBeVisible();
});
