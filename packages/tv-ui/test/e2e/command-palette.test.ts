import { setTvConfig } from './helpers/stash';
import { bootFeed } from './helpers/gestures';
import { expect, test } from './helpers/test';

/**
 * E2E: what depends on the palette's CSS, which jsdom tests don't load. Its field can only be focused once the modal's
 * displayed, and once closed, whether it's gone depends on its transitions (react-bootstrap waits for them to end before
 * removing it).
 *
 * @see docs/keyboard-shortcuts.md § "The command palette"
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

test('closing the search leaves nothing over the page, even when a transition inside it ends as it closes', async ({ page, request }) => {
  await bootFeed(page, request, {});
  await page.keyboard.press('/');
  const input = page.getByRole('combobox', { name: 'Search' });
  await expect(input).toBeFocused();

  // As the palette starts closing, a transition inside it ends (as the input's focus ring does when a click outside
  // blurs it). Its `transitionend` bubbles up to the palette's own element
  await input.evaluate((element) => new Promise<void>((resolve) => {
    const palette = element.closest('.CommandPalette')!;
    new MutationObserver((_, observer) => {
      if (palette.classList.contains('show')) return;
      observer.disconnect();
      element.dispatchEvent(new TransitionEvent('transitionend', { bubbles: true, propertyName: 'box-shadow' }));
      resolve();
    }).observe(palette, { attributes: true, attributeFilter: ['class'] });
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }));

  await expect(page.locator('.CommandPalette')).toHaveCount(0);
  await expect(page.locator('.CommandPalette-backdrop')).toHaveCount(0);
  // Nothing covers the page: what's in the middle of the screen is the feed's
  expect(await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.modal, .modal-backdrop'))).toBe(false);
});

test('opening the search focuses its field while still handling the tap, so iOS brings up its keyboard', async ({ page, request }) => {
  await bootFeed(page, request, {});
  const button = page.locator('.ActionButton.search button').first();
  await expect(button).toBeVisible();

  const focused = await button.evaluate(async (element: HTMLElement) => {
    element.click();
    // React renders the palette in a microtask, which a browser runs before it's done with a real tap's click
    await Promise.resolve();
    return document.activeElement?.matches('.SearchPalette input');
  });
  expect(focused).toBe(true);
});
