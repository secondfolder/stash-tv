import { type Page } from '@playwright/test';
import { setTvConfig } from './helpers/stash';
import {
  bootFeed,
  expectCurrentSlide,
  expectFeedback,
  expectFeedbackGone,
  feedbackShownDuring,
  pauseCurrentVideo,
  seekCurrentVideo,
  timeMovedOver,
  videoState,
} from './helpers/gestures';
import { expect, test } from './helpers/test';
import { currentIndex, currentSlide, slideAt } from './helpers/feed';

/**
 * E2E: the arrow keys (or the keys the user gives seeking) skip and seek through the current video the way gestures on
 * it do, sharing their seeking and feedback. Holding ← or → seeks, with ↑ and ↓ choosing its speed
 * from a list while it's held, and holding Shift or Shift+Ctrl opens a list of jumps or rates for them to use.
 *
 * @see docs/video-player.md § "The jump and skim lists"
 * @see docs/keyboard-shortcuts.md
 */

test.beforeEach(async ({ page, request }) => {
  await bootFeed(page, request);
  await seekCurrentVideo(page, 2);
});
test.afterEach(async ({ request }) => setTvConfig(request, null));

/** Press a key while another is held, and wait for the feedback it should show. */
async function pressFor(page: Page, key: string, text: string, icon: string | null) {
  await page.keyboard.press(key);
  await expectFeedback(page, text, icon);
}

const jumpList = (page: Page) => currentSlide(page).locator('.JumpList');
/** The list's rows' text, with the arrows beside the selected one */
const rows = (page: Page) => jumpList(page).getByRole('listitem').allTextContents();
const selectedRow = (page: Page) => jumpList(page).locator('[aria-current]');

// The skim list's key: Alt on a Mac, where Ctrl with the arrows is macOS's
const skimKey = process.platform === 'darwin' ? 'Alt' : 'Control';

test.describe('The jump list', () => {
  test('shows while Shift is held, with 5s selected, and → and ← jump by what is', async ({ page }) => {
    await page.keyboard.down('Shift');
    await expect(selectedRow(page)).toHaveText('←5s→');

    const before = (await videoState(currentSlide(page))).currentTime;
    await page.keyboard.press('ArrowRight');
    await expectFeedback(page, '+5s', null);
    expect((await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(4.5);
    await page.keyboard.press('ArrowLeft');
    await expectFeedback(page, '−5s', null);
    expect((await videoState(currentSlide(page))).currentTime - before).toBeLessThan(2.5);

    await page.keyboard.up('Shift');
    await expect(jumpList(page)).toHaveCount(0);
  });

  test("jumping doesn't play a paused video, but skimming does until → is let go of", async ({ page }) => {
    await pauseCurrentVideo(page);
    await seekCurrentVideo(page, 2);
    await page.keyboard.down('Shift');
    await page.keyboard.press('ArrowRight');
    await expectFeedback(page, '+5s', null);
    expect(await timeMovedOver(page, 300)).toBe(0);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, currentTime: 7 });

    await seekCurrentVideo(page, 2);
    await page.keyboard.down(skimKey);
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '1.5x', 'play');
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1.5 });

    await page.keyboard.up('ArrowRight');
    await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: true, playbackRate: 1 });
    await page.keyboard.up(skimKey);
    await page.keyboard.up('Shift');
  });

  test('↑ and ↓ choose from it rather than changing slide, and a frame jump pauses the video', async ({ page }) => {
    await page.keyboard.down('Shift');
    await page.keyboard.press('ArrowDown');
    await expect(selectedRow(page)).toHaveText('←1 frame→');
    const before = (await videoState(currentSlide(page))).currentTime;
    await page.keyboard.press('ArrowRight');

    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);
    expect((await videoState(currentSlide(page))).currentTime - before).toBeLessThan(1);
    await page.keyboard.press('ArrowUp');
    await expect(selectedRow(page)).toHaveText('←5s→');
    await page.keyboard.up('Shift');
    expect(await currentIndex(page)).toBe(0);
  });

  test('closes when Shift turns out to be for typing something else', async ({ page }) => {
    await page.keyboard.down('Shift');
    await expect(jumpList(page)).toBeVisible();

    await page.keyboard.press('X');

    await expect(jumpList(page)).toHaveCount(0);
    await page.keyboard.up('Shift');
  });
});

test.describe('The skim list', () => {
  test('shows with its key held too, skimming at the rate selected while → is held, and goes back to the jumps', async ({ page }) => {
    await page.keyboard.down('Shift');
    await page.keyboard.down(skimKey);
    await expect(selectedRow(page)).toHaveText('←1.5x→');

    await page.keyboard.press('ArrowUp');
    await expect(selectedRow(page)).toHaveText('←2x→');
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '2x', 'play');
    expect((await videoState(currentSlide(page))).playbackRate).toBe(2);
    await page.keyboard.press('ArrowUp');
    await expectFeedback(page, '4x', 'play');
    await page.keyboard.up('ArrowRight');
    await expectFeedbackGone(page);
    await expect(selectedRow(page)).toHaveText('←4x→');

    await page.keyboard.up(skimKey);
    await expect(selectedRow(page)).toHaveText('←5s→');
    await page.keyboard.up('Shift');
    await expect(jumpList(page)).toHaveCount(0);
  });

  test('goes back to the jumps too when its key was held before Shift', async ({ page }) => {
    await page.keyboard.down(skimKey);
    await page.keyboard.down('Shift');
    await expect(selectedRow(page)).toHaveText('←1.5x→');

    await page.keyboard.up(skimKey);
    await expect(selectedRow(page)).toHaveText('←5s→');
    await page.keyboard.up('Shift');
    await expect(jumpList(page)).toHaveCount(0);
  });
});

// @see docs/video-player.md § "Keeping a list open"
test.describe('The jump list kept open', () => {
  const closeButton = (page: Page) => jumpList(page).getByRole('button', { name: 'Close' });

  /** Tap a key twice, quickly enough to be a double tap however slow the machine: both are sent at once */
  async function doubleTap(page: Page, key: string) {
    const { keyboard } = page;
    // (Two presses at once would be down, down, up, up)
    await Promise.all([keyboard.down(key), keyboard.up(key), keyboard.down(key), keyboard.up(key)]);
  }

  async function keepOpen(page: Page) {
    await doubleTap(page, 'Shift');
    await expect(closeButton(page)).toBeVisible();
  }

  /** Hold a key for longer than a tap */
  async function holdKey(page: Page, key: string, whileHeld: () => Promise<void>) {
    await page.keyboard.down(key);
    await whileHeld();
    await page.waitForTimeout(350);
    await page.keyboard.up(key);
  }

  test('double tapping Shift keeps it open, used without Shift, until it is double tapped again', async ({ page }) => {
    await keepOpen(page);
    // Longer than it takes to close when it's only tapped
    await page.waitForTimeout(600);
    await expect(selectedRow(page)).toHaveText('←5s→');

    const before = (await videoState(currentSlide(page))).currentTime;
    await page.keyboard.press('ArrowRight');
    await expectFeedback(page, '+5s', null);
    expect((await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(4.5);
    // Another shortcut does what it does, and one tap of Shift nothing
    await page.keyboard.press('m');
    await page.keyboard.press('Shift');
    await page.waitForTimeout(600);
    await expect(closeButton(page)).toBeVisible();

    await doubleTap(page, 'Shift');
    await expect(jumpList(page)).toHaveCount(0);
  });

  test('a tap shows it for long enough that a double tap never makes it flash', async ({ page }) => {
    await page.evaluate(() => {
      const times: { shown: boolean, at: number }[] = [];
      Object.assign(window, { listTimes: times });
      new MutationObserver(() => {
        const shown = document.querySelector('.JumpList') !== null;
        if (shown !== (times[times.length - 1]?.shown ?? false)) times.push({ shown, at: performance.now() });
      }).observe(document.body, { childList: true, subtree: true });
    });
    const times = () => page.evaluate(() => (window as unknown as { listTimes: { shown: boolean, at: number }[] }).listTimes);

    await page.keyboard.press('Shift');
    await expect.poll(async () => (await times()).map(({ shown }) => shown)).toEqual([true, false]);
    const [opened, closed] = await times();
    expect(closed.at - opened.at).toBeGreaterThan(350);

    await keepOpen(page);
    expect((await times()).map(({ shown }) => shown)).toEqual([true, false, true]);
  });

  test('the close button is after the last option, and Enter presses it', async ({ page }) => {
    await keepOpen(page);
    const options = await jumpList(page).getByRole('listitem').count() - 1;
    for (let press = 0; press < options; press++) await page.keyboard.press('ArrowDown');
    await expect(selectedRow(page).getByRole('button', { name: 'Close' })).toBeVisible();

    // It's not something to jump by
    expect(await feedbackShownDuring(page, () => page.keyboard.press('ArrowRight'))).toEqual([]);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(selectedRow(page)).toHaveText('←1 frame→');

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(jumpList(page)).toHaveCount(0);
    expect(await currentIndex(page)).toBe(0);
  });

  test('Escape closes it', async ({ page }) => {
    await keepOpen(page);
    await page.keyboard.press('Escape');

    await expect(jumpList(page)).toHaveCount(0);
    expect((await videoState(currentSlide(page))).paused).toBe(false);
  });

  test('clicking the close button closes it, without pausing the video', async ({ page }) => {
    await keepOpen(page);
    await closeButton(page).click();

    await expect(jumpList(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    expect((await videoState(currentSlide(page))).paused).toBe(false);
  });

  test("tapping the skim list's key switches between the lists, and holding it only does while it's held", async ({ page }) => {
    await keepOpen(page);
    await page.keyboard.press('ArrowDown');

    await holdKey(page, skimKey, () => expect(selectedRow(page)).toHaveText('←1.5x→'));
    // As it was left
    await expect(selectedRow(page)).toHaveText('←1 frame→');

    await page.keyboard.press(skimKey);
    await expect(selectedRow(page)).toHaveText('←1.5x→');
    await page.waitForTimeout(400);
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '1.5x', 'play');
    await page.keyboard.up('ArrowRight');
    await expectFeedbackGone(page);
    await holdKey(page, skimKey, () => expect(selectedRow(page)).toHaveText('←1.5x→'));
    await expect(selectedRow(page)).toHaveText('←1.5x→');

    await page.keyboard.press(skimKey);
    await expect(selectedRow(page)).toHaveText('←1 frame→');
    await expect(closeButton(page)).toBeVisible();
  });

  test('stays open on the next slide when a jump goes past the end', async ({ page }) => {
    await seekCurrentVideo(page, -2);
    await keepOpen(page);
    await page.keyboard.press('ArrowRight');

    await expectCurrentSlide(page, 1);
    await expect(selectedRow(page)).toHaveText('←5s→');
    await expect(closeButton(page)).toBeVisible();
  });

  test('works with the keys the user has given the lists', async ({ page, request }) => {
    await bootFeed(page, request, { keyboardShortcuts: { 'jump-list': ['j'], 'skim-list': ['k'] } });
    await doubleTap(page, 'j');
    await expect(closeButton(page)).toBeVisible();
    await page.keyboard.press('k');
    await expect(selectedRow(page)).toHaveText('←1.5x→');
    await page.keyboard.press('k');
    await expect(selectedRow(page)).toHaveText('←5s→');

    await doubleTap(page, 'j');
    await expect(jumpList(page)).toHaveCount(0);
  });
});

test.describe('Seeking with the keyboard', () => {
  test('tapping → skips forwards without any feedback', async ({ page }) => {
    const before = (await videoState(currentSlide(page))).currentTime;

    expect(await feedbackShownDuring(page, () => page.keyboard.press('ArrowRight'))).toEqual([]);

    expect((await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(3.5);
  });

  test('tapping ← skips backwards without any feedback', async ({ page }) => {
    await seekCurrentVideo(page, 9);

    expect(await feedbackShownDuring(page, () => page.keyboard.press('ArrowLeft'))).toEqual([]);

    expect((await videoState(currentSlide(page))).currentTime).toBeLessThan(6);
  });

  for (const key of ['ArrowLeft', 'ArrowRight']) {
    test(`tapping ${key} on a paused video skips without playing it`, async ({ page }) => {
      await pauseCurrentVideo(page);
      await seekCurrentVideo(page, 6);

      await page.keyboard.press(key);

      await expect.poll(async () => Math.abs((await videoState(currentSlide(page))).currentTime - 6)).toBeGreaterThan(2);
      expect(await timeMovedOver(page, 300)).toBe(0);
      expect((await videoState(currentSlide(page))).paused).toBe(true);
    });
  }

  test('Space pauses and plays the video', async ({ page }) => {
    await page.keyboard.press(' ');
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);

    await page.keyboard.press(' ');
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  });

  test("ignores the keys while they're typed into a text field", async ({ page }) => {
    await page.evaluate(() => {
      const input = document.createElement('input');
      document.body.append(input);
      input.focus();
    });
    const before = (await videoState(currentSlide(page))).currentTime;

    const feedback = await feedbackShownDuring(page, async () => {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press(' ');
    });

    expect(feedback).toEqual([]);
    const after = await videoState(currentSlide(page));
    expect(after.paused).toBe(false);
    expect(after.currentTime - before).toBeLessThan(1.5);
  });

  test('holding → plays at 2x until released, without skipping', async ({ page }) => {
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '2x', 'play');
    expect((await videoState(currentSlide(page))).playbackRate).toBe(2);

    const beforeRelease = (await videoState(currentSlide(page))).currentTime;
    await page.keyboard.up('ArrowRight');
    await expectFeedbackGone(page);
    const released = await videoState(currentSlide(page));
    expect(released).toMatchObject({ paused: false, playbackRate: 1 });
    expect(released.currentTime - beforeRelease).toBeLessThan(1.5);
  });

  test('holding → with the key repeating keeps playing at 2x', async ({ page }) => {
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '2x', 'play');

    // Playwright marks a keydown of a key that's already down as a repeat
    expect(await feedbackShownDuring(page, async () => {
      await page.keyboard.down('ArrowRight');
      await page.keyboard.down('ArrowRight');
    })).toEqual([]);
    await expectFeedback(page, '2x', 'play');

    await page.keyboard.up('ArrowRight');
    await expectFeedbackGone(page);
  });

  test('holding ← rewinds at 2x until released', async ({ page }) => {
    await seekCurrentVideo(page, 8);
    await page.keyboard.down('ArrowLeft');
    await expectFeedback(page, '−2x', 'backward');
    expect(await timeMovedOver(page, 1000)).toBeLessThan(-1.2);

    await page.keyboard.up('ArrowLeft');
    await expectFeedbackGone(page);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
  });

  test('↑ and ↓ while holding → choose a faster or slower speed from a list, closing when it\'s released', async ({ page }) => {
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '2x', 'play');
    await expect(jumpList(page)).toHaveCount(0);

    await pressFor(page, 'ArrowUp', '4x', 'play');
    expect(await rows(page)).toEqual(['4x→', '2x', '1.5x', '1x']);
    // It's the first
    await page.keyboard.press('ArrowUp');
    expect(await rows(page)).toEqual(['4x→', '2x', '1.5x', '1x']);
    for (const speed of [2, 1.5, 1]) {
      await pressFor(page, 'ArrowDown', `${speed}x`, 'play');
      expect((await videoState(currentSlide(page))).playbackRate).toBe(speed);
    }

    await page.keyboard.up('ArrowRight');
    await expect(jumpList(page)).toHaveCount(0);
    await expectFeedbackGone(page);
    expect(await currentIndex(page)).toBe(0);
  });

  test('↑ straight after pressing → seeks without waiting for the hold', async ({ page }) => {
    await page.keyboard.down('ArrowRight');
    await page.keyboard.press('ArrowUp');

    await expectFeedback(page, '4x', 'play');
    await page.keyboard.up('ArrowRight');
    await expectFeedbackGone(page);
  });

  test('switching quickly from → to ← with the list open rewinds at the same speed', async ({ page }) => {
    await seekCurrentVideo(page, 6);
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '2x', 'play');
    await pressFor(page, 'ArrowDown', '1.5x', 'play');

    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowLeft');

    await expectFeedback(page, '−1.5x', 'backward');
    expect(await rows(page)).toEqual(['4x', '2x', '←1.5x', '1x']);
    await page.keyboard.up('ArrowLeft');
    await expect(jumpList(page)).toHaveCount(0);
    await expectFeedbackGone(page);
  });

  test('holding → until the video ends moves on to the next slide at normal speed', async ({ page }) => {
    await seekCurrentVideo(page, -2);
    await page.keyboard.down('ArrowRight');
    await expectFeedback(page, '2x', 'play');

    await expectCurrentSlide(page, 1);
    await expectFeedbackGone(page, { for: 300 });
    expect((await videoState(currentSlide(page))).playbackRate).toBe(1);

    const before = (await videoState(currentSlide(page))).currentTime;
    expect(await feedbackShownDuring(page, () => page.keyboard.up('ArrowRight'))).toEqual([]);
    const after = await videoState(currentSlide(page));
    expect(after).toMatchObject({ paused: false, playbackRate: 1 });
    // Letting go doesn't skip the new slide
    expect(after.currentTime - before).toBeLessThan(1);
  });
});

test.describe('Seeking with the keyboard on a preview', () => {
  test("offers only normal speed while rewinding, as it's too short for any other", async ({ page, request }) => {
    await bootFeed(page, request, { scenePreviewOnly: true, looping: true });
    await page.keyboard.down('ArrowLeft');
    await expectFeedback(page, '−2x', 'backward');

    // A preview's too short to offer any speed but 1x
    await page.keyboard.press('ArrowDown');
    await expectFeedback(page, '−1x', 'backward');
    expect(await rows(page)).toEqual(['←1x']);

    await page.keyboard.up('ArrowLeft');
    await expectFeedbackGone(page);
  });
});

test.describe('Seeking with the keyboard with the screen rotated', () => {
  test.use({ viewport: { width: 400, height: 700 } });

  test('turns the arrow keys with the screen: ↑ and ↓ seek, ← and → change the speed', async ({ page, request }) => {
    // viewportRotation is a device setting, kept in localStorage rather than Stash's config
    await page.addInitScript(() => {
      localStorage.setItem('app-state-local', JSON.stringify({ state: { viewportRotation: 270 }, version: 6 }));
    });
    await bootFeed(page, request);

    await page.keyboard.down('ArrowUp');
    await expectFeedback(page, '2x', 'play');
    await page.keyboard.press('ArrowLeft');
    await expectFeedback(page, '4x', 'play');
    await page.keyboard.press('ArrowRight');
    await expectFeedback(page, '2x', 'play');
    await page.keyboard.up('ArrowUp');
    await expectFeedbackGone(page);

    await page.keyboard.down('ArrowDown');
    await expectFeedback(page, '−2x', 'backward');
    await page.keyboard.up('ArrowDown');
    await expectFeedbackGone(page);
  });
});

// @see docs/keyboard-shortcuts.md § "The registry"
test.describe('Seeking with keys the user has given it', () => {
  test('holds its seek key to seek, and taps its speed key to speed up', async ({ page, request }) => {
    await bootFeed(page, request, { keyboardShortcuts: { 'seek-forwards': ['k'], 'seek-faster': ['j'] } });
    await seekCurrentVideo(page, 2);

    await page.keyboard.down('k');
    await expectFeedback(page, '2x', 'play');
    await pressFor(page, 'j', '4x', 'play');
    expect((await videoState(currentSlide(page))).playbackRate).toBe(4);

    await page.keyboard.up('k');
    await expectFeedbackGone(page);
    expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
  });

  test('chooses from the jump list with the keys given to that, and still the previous and next keys', async ({ page, request }) => {
    await bootFeed(page, request, { keyboardShortcuts: { 'list-increase': ['u'], 'list-decrease': ['n'] } });
    const selected = page.locator('.JumpList .selected');

    await page.keyboard.down('Shift');
    const first = await selected.textContent();
    await page.keyboard.press('n');
    await expect(selected).not.toHaveText(first!);
    await page.keyboard.press('u');
    await expect(selected).toHaveText(first!);
    await page.keyboard.press('ArrowDown');
    await expect(selected).not.toHaveText(first!);
    await page.keyboard.up('Shift');
    expect(await currentIndex(page)).toBe(0);
  });
});

test.describe('With autoplay off', () => {
  test.beforeEach(({ page, request }) => bootFeed(page, request, { autoPlay: false }));

  /** Skip forwards, and expect the video to show where it went rather than its poster, still paused */
  async function expectSkipShown(page: Page) {
    const slide = currentSlide(page);
    const before = (await videoState(slide)).currentTime;
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await videoState(slide)).currentTime - before).toBeGreaterThan(2);
    await expect(slide.locator('.vjs-poster')).toBeHidden();
    await expect(slide.locator('video').first()).toHaveCSS('opacity', '1');
    expect((await videoState(slide)).paused).toBe(true);
  }

  test("skipping through a video that hasn't been played shows where it went", async ({ page }) => {
    await expect(currentSlide(page).locator('.vjs-poster')).toBeVisible();
    await expectSkipShown(page);
  });

  test('skipping through a video gone back to shows where it went', async ({ page }) => {
    const video = slideAt(page, 0).locator('video').first();
    await page.keyboard.press(' ');
    await expect.poll(async () => (await videoState(currentSlide(page))).currentTime).toBeGreaterThan(0.2);
    await page.keyboard.press(' ');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => currentIndex(page)).toBe(1);
    // Unloaded, with its last frame as its poster
    await expect(video).toHaveJSProperty('readyState', 0);
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => currentIndex(page)).toBe(0);

    await expectSkipShown(page);
  });
});
