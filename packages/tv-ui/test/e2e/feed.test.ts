import { test, expect } from './helpers/test';
import {
  bootFeed,
  changeSlideWithKeyboard,
  expectCurrentSlide,
  videoState,
} from './helpers/gestures';
import { setTvConfig } from './helpers/stash';
import { openSettingsSection } from './helpers/settings';
import { currentSlide, slideAt } from './helpers/feed';

/**
 * E2E tests: the feed boots in a real browser against the mock Stash API.
 * @see docs/media-loading.md § "Data flow"
 */

test.describe('Feed', () => {
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  // A smoke test of the whole stack in a real browser: the dev server, its proxy to mock-stash, and the media it serves
  test('plays the newest scene on the current slide, with its action buttons, in a real browser', async ({ page, request }) => {
    await bootFeed(page, request);

    // The first page's newest scene, playing
    await expect(currentSlide(page)).toContainText('Grotto Glow');
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false });
    await expect(currentSlide(page).getByRole('button', { name: 'Show scene info' })).toBeVisible();
    // The next slide is rendered too, ready to scroll to
    await expect(slideAt(page, 1)).toBeAttached();
  });

  // @see docs/video-player.md § "Gestures"
  test('the guide pauses the video without showing its big play button over it', async ({ page, request }) => {
    await bootFeed(page, request);
    await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
    await openSettingsSection(page, 'Help / Info');
    await page.getByRole('button', { name: 'Show Guide' }).click();

    await expect(page.locator('.GuideOverlay')).toBeVisible();
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);
    await expect(currentSlide(page).locator('.vjs-big-play-button')).toBeHidden();
  });

  // Leaving a slide unloads its video once it has shown its last frame as the poster, which takes a moment: going back
  // within it used to unload the video anyway, stopping it
  test('keeps playing a slide gone back to straight after leaving it', async ({ page, request }) => {
    await bootFeed(page, request);

    for (let attempt = 0; attempt < 4; attempt++) {
      await changeSlideWithKeyboard(page, 'next');
      await changeSlideWithKeyboard(page, 'previous');
      await page.waitForTimeout(1000);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, readyState: 4 });
    }
  });

  // @see docs/keyboard-shortcuts.md § "Where shortcuts live"
  test('End goes to the last item and plays it, and Home back to the first', async ({ page, request }) => {
    await bootFeed(page, request);

    await page.keyboard.press('End');
    await expectCurrentSlide(page, 7);
    // There's nothing after it
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    await expectCurrentSlide(page, 7);

    await page.keyboard.press('Home');
    await expectCurrentSlide(page, 0);
  });

  // @see docs/media-loading.md § "Resizing"
  test('keeps the current slide, and its video, while the window is resized', async ({ page, request }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await bootFeed(page, request);
    await changeSlideWithKeyboard(page, 'next');
    await changeSlideWithKeyboard(page, 'next');

    // Every slide unmounted, and the current slide's video, from here on
    await currentSlide(page).evaluate((slide) => {
      const record = window as unknown as { unmounted: string[], video: Element | null };
      record.unmounted = [];
      record.video = slide.querySelector('video');
      new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.removedNodes) {
            const index = node instanceof Element && node.getAttribute('data-index');
            if (index) record.unmounted.push(index);
          }
        }
      }).observe(slide.parentElement!, { childList: true });
    });
    // From wide to narrow in one go, the height changing too. The slides before the current one move its place by what
    // each's height changes: by a few slides here, as a small change does far down a big channel.
    await page.setViewportSize({ width: 400, height: 300 });
    await page.waitForTimeout(500);

    await expect(slideAt(page, 2)).toHaveAttribute('data-current-video', 'true');
    expect(await page.evaluate(() => (window as unknown as { unmounted: string[] }).unmounted)).not.toContain('2');
    expect(await currentSlide(page).evaluate((slide) =>
      slide.querySelector('video') === (window as unknown as { video: Element | null }).video)).toBe(true);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false });
  });
});
