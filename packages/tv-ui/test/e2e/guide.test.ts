import { type Page } from '@playwright/test';
import { openSettingsSection } from './helpers/settings';
import { test, expect } from './helpers/test';
import { bootFeed, expectCurrentSlide, videoState } from './helpers/gestures';
import { box, currentIndex, currentSlide } from './helpers/feed';
import { bootGuide, expectOutlined, goToGuidePage, goToNote, guide, guideButton, layoutBox, shownNote } from './helpers/guide';
import { setTvConfig } from './helpers/stash';

/** @see docs/guide.md */

const PHONE = { width: 390, height: 844 };

test.afterEach(async ({ request }) => setTvConfig(request, null));

/** What the app measures of itself: these mustn't change as it's scaled */
async function measurements(page: Page) {
  const slide = currentSlide(page);
  // Not rounded: at half a pixel, the least error from the scale would round it the other way
  const values = ({ x, y, width, height }: Awaited<ReturnType<typeof layoutBox>>) => [x, y, width, height];
  return {
    window: await page.evaluate(() => [innerWidth, innerHeight]),
    video: values(await layoutBox(slide.locator('video').first())),
    settings: values(await layoutBox(slide.locator('.ActionButton.settings button'))),
    progress: values(await layoutBox(slide.locator('.vjs-progress-control'))),
  };
}

/** Checks they're the same, to a tenth of a pixel */
function expectSameMeasurements(actual: Awaited<ReturnType<typeof measurements>>, expected: typeof actual, when: string) {
  for (const [name, values] of Object.entries(expected)) {
    values.forEach((value, i) => {
      expect.soft(Math.abs(actual[name as keyof typeof actual][i] - value), `${name}[${i}] ${when}`).toBeLessThan(0.1);
    });
  }
}

/** How big the app is on the screen, as a share of it. (Only an IntersectionObserver isn't told its own coordinates) */
const shownScale = (page: Page) => page.evaluate(() => new Promise<number>((resolve) => {
  new IntersectionObserver(([{ boundingClientRect: { width, height } }]) => {
    // By area, as a quarter turn swaps its sides
    resolve(Math.sqrt((width * height) / (innerWidth * innerHeight)));
  }).observe(document.body);
}));

// @see docs/guide.md § "Scaling the app"
for (const [shape, size] of Object.entries({ upright: PHONE, wide: { width: 1280, height: 720 } })) {
  for (const rotation of [0, 90, 180, 270]) {
    test(`scales a ${shape} screen's app turned ${rotation}°, with everything in it still working`, async ({ page, request }) => {
      await page.addInitScript((rotation) => {
        localStorage.setItem('app-state-local', JSON.stringify({ state: { viewportRotation: rotation }, version: 6 }));
      }, rotation);
      await page.setViewportSize(size);
      await bootFeed(page, request);
      // The arrow keys turn with the page
      await page.keyboard.press({ 0: 'ArrowDown', 90: 'ArrowLeft', 180: 'ArrowUp', 270: 'ArrowRight' }[rotation]!);
      await expectCurrentSlide(page, 1);
      await page.waitForTimeout(500);
      const before = await measurements(page);
      await currentSlide(page).locator('video').first().evaluate((video) => { (video as HTMLElement).dataset.same = 'true'; });

      await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
      await openSettingsSection(page, 'Help / Info');
      await page.getByRole('button', { name: 'Show Guide' }).click();
      await expect(guide(page)).toBeVisible();
      await page.waitForTimeout(700);

      expectSameMeasurements(await measurements(page), before, 'with the guide open');
      expect.soft(await currentIndex(page), 'slide').toBe(1);
      expect.soft(await shownScale(page), 'scale').toBeLessThan(0.76);

      // Real input in the scaled app: pressing half way along the progress bar goes half way through the video
      const bar = await box(currentSlide(page).locator('.vjs-progress-holder'));
      await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await expect.soft.poll(() => currentSlide(page).locator('video').first().evaluate((video: HTMLVideoElement) => video.currentTime / video.duration), 'seek').toBeCloseTo(0.5, 1);

      await goToGuidePage(page, 'Settings');
      await expect(page.locator('.SideDrawer')).toBeInViewport();
      await goToGuidePage(page, 'Watching');
      await expect(page.locator('.SideDrawer')).not.toBeInViewport();

      await page.keyboard.press('Escape');
      await expect(guide(page)).toHaveCount(0);
      await page.waitForTimeout(700);
      expectSameMeasurements(await measurements(page), before, 'once it’s closed');
      expect.soft(await currentIndex(page), 'slide after').toBe(1);
      await expect.soft(currentSlide(page).locator('video').first(), 'same video').toHaveAttribute('data-same', 'true');
    });
  }
}

/** Records the app's scale each frame until it's stopped changing, once `action` has been done */
async function scalesDuring(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const scales: number[] = [];
    Object.assign(window, { scales });
    const end = performance.now() + 1500;
    requestAnimationFrame(function sample() {
      scales.push(Number(getComputedStyle(document.documentElement).getPropertyValue('--page-scale')));
      if (performance.now() < end) requestAnimationFrame(sample);
      else Object.assign(window, { sampled: true });
    });
  });
  await action();
  await page.waitForFunction(() => 'sampled' in window);
  return page.evaluate(() => (window as unknown as { scales: number[] }).scales);
}

test('closes by growing the app back', async ({ page, request }) => {
  await bootGuide(page, request);
  await page.waitForTimeout(500);
  const scales = await scalesDuring(page, () => page.keyboard.press('Escape'));
  expect(scales[0]).toBeLessThan(0.76);
  expect(scales[scales.length - 1]).toBe(1);
  expect(scales).toEqual([...scales].sort((a, b) => a - b));
  // Not all at once
  expect(scales.some(scale => scale > scales[0] + 0.02 && scale < 0.98)).toBe(true);
  await expect(guide(page)).toHaveCount(0);
});

test('plays the video as it closes, without its play button showing first', async ({ page, request }) => {
  await bootGuide(page, request, { autoPlay: true });
  await page.evaluate(() => {
    requestAnimationFrame(function check() {
      const button = document.querySelector('[data-current-video="true"] .vjs-big-play-button');
      if (button?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) Object.assign(window, { playButtonSeen: true });
      requestAnimationFrame(check);
    });
  });
  await guideButton(page, 'Close the guide').click();
  await expect(guide(page)).toHaveCount(0);
  await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  expect(await page.evaluate(() => 'playButtonSeen' in window)).toBe(false);
});

// @see docs/guide.md § "Layouts"
test.describe('one note at a time, on an upright phone', () => {
  test.use({ viewport: PHONE });

  test('arrows go through every page and back', async ({ page, request }) => {
    await bootGuide(page, request);
    await expect(guideButton(page, 'Previous note')).toBeDisabled();
    const forwards: string[] = [];
    const steps = new Set<string | null>();
    for (;;) {
      forwards.push(await shownNote(page).textContent() ?? '');
      steps.add(await guide(page).getAttribute('data-step'));
      if (await guideButton(page, 'Next note').isDisabled()) break;
      await guideButton(page, 'Next note').click();
    }
    expect([...steps]).toEqual(['watching', 'hold', 'scrub', 'channels', 'overview', 'settings']);
    const backwards = [forwards[forwards.length - 1]];
    while (await guideButton(page, 'Previous note').isEnabled()) {
      await guideButton(page, 'Previous note').click();
      backwards.unshift(await shownNote(page).textContent() ?? '');
    }
    expect(backwards).toEqual(forwards);
  });

  test('outlines only what the note shown is about', async ({ page, request }) => {
    await bootGuide(page, request);
    await goToNote(page, 'Hold for more');
    await expectOutlined(page, currentSlide(page).locator('.ActionButton.volume'));
    await expect(guide(page).locator('.ring')).toHaveCount(1);
  });

  test('tabs collapse into a menu when they don’t fit', async ({ page, request }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await bootGuide(page, request);
    await guide(page).getByRole('button', { name: 'Choose a page of the guide' }).click();
    // Escape closes the menu first, then the guide
    await page.keyboard.press('Escape');
    await expect(guide(page)).toBeVisible();
    await goToGuidePage(page, 'Overview');
    await expect(shownNote(page)).toHaveText('Hold to preview');
    await expect(currentSlide(page)).toBeVisible();
    await page.setViewportSize({ width: 560, height: 900 });
    await expect(guide(page).locator('.screen-tab', { hasText: 'Overview' })).toBeVisible();
  });
});

test('shows a page’s notes on both sides of a wide screen’s app', async ({ page, request }) => {
  await bootGuide(page, request);
  const app = await box(guide(page).locator('.frame').first());
  const notes = await guide(page).locator('.note').all();
  const sides = await Promise.all(notes.map(async (note) => {
    const { x, width } = await box(note);
    if (x + width <= app.x) return 'left';
    return x >= app.x + app.width ? 'right' : 'over the app';
  }));
  expect(new Set(sides)).toEqual(new Set(['left', 'right']));
});

// @see docs/guide.md § "Following the app"
test.describe('following the app', () => {
  test.use({ viewport: PHONE });

  test('goes to the page for what’s opened in the app', async ({ page, request }) => {
    await bootGuide(page, request);
    await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
    await expect(guide(page)).toHaveAttribute('data-step', /settings|channels/);
    await openSettingsSection(page, 'Channels');
    await expect(guide(page)).toHaveAttribute('data-step', 'channels');
  });

  test('goes to the note for a button’s held options, which open inside the app', async ({ page, request }) => {
    await bootGuide(page, request);
    const { x, y, width, height } = await box(currentSlide(page).locator('.ActionButton.volume button').first());
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect(shownNote(page)).toHaveText('Hold for more');
    await page.mouse.up();
    const panel = await layoutBox(page.locator('.hold-side-panel').first());
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(PHONE.width);
  });

  test('keeps the outline on something that moves', async ({ page, request }) => {
    await bootGuide(page, request);
    await goToNote(page, 'Hide everything');
    const button = currentSlide(page).locator('.ActionButton.ui-visibility');
    await expectOutlined(page, button);
    const before = await box(button);
    await makeLeftHanded(page);
    await expect.poll(async () => (await box(button)).x).not.toBeCloseTo(before.x, 0);
    await expectOutlined(page, button);
  });
});

/** Moves the buttons to the other side from the settings, and goes back to the same note */
async function makeLeftHanded(page: Page) {
  await goToGuidePage(page, 'Settings');
  await page.locator('.SideDrawer label', { hasText: 'Left-handed UI' }).first().click();
  await expect(page.locator('.SideDrawer').getByLabel('Left-handed UI')).toBeChecked();
  await goToGuidePage(page, 'Watching');
  await goToNote(page, 'Hide everything');
}
