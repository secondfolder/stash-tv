import { setTvConfig } from './helpers/stash';
import {
  areaPoint,
  bootFeedWithPie as bootFeed,
  expectCurrentSlide,
  expectFeedbackGone,
  expectSkimming,
  feedbackShownDuring,
  jumpLabelPoint,
  jumpMenu,
  openJumpMenu,
  seekCurrentVideo,
  skim,
  tap,
  touchPointer,
  videoState,
} from './helpers/gestures';
import { expect, test } from './helpers/test';
import { currentIndex, currentSlide, slideAt } from './helpers/feed';

/**
 * E2E: gestures with a finger on a touch screen, where a quick swipe scrolls the feed instead, and on iOS, where they're
 * picked up by an element over the video rather than the video itself, and where the browser can take a touch over
 * (cancelling it) rather than release it.
 *
 * @see docs/video-player.md § "Gestures"
 */

const iPhoneUserAgent =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const devices = [
  { name: 'a touch screen', use: { hasTouch: true, viewport: { width: 400, height: 700 } } },
  { name: 'an iPhone', use: { hasTouch: true, isMobile: true, viewport: { width: 400, height: 700 }, userAgent: iPhoneUserAgent } },
];

for (const device of devices) {
  test.describe(`Gestures on ${device.name}`, () => {
    test.use(device.use);

    let pointer: ReturnType<typeof touchPointer>;

    test.beforeEach(async ({ page, request }) => {
      await bootFeed(page, request);
      pointer = touchPointer(page);
      await seekCurrentVideo(page, 2);
    });
    test.afterEach(async ({ request }) => setTvConfig(request, null));

    test('tapping the middle pauses the video, without any feedback', async ({ page }) => {
      expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, 'middle')))).toEqual([]);

      expect((await videoState(currentSlide(page))).paused).toBe(true);
    });

    test('tapping the right skips forwards', async ({ page }) => {
      const before = (await videoState(currentSlide(page))).currentTime;

      expect(await feedbackShownDuring(page, async () => tap(pointer, await areaPoint(page, 'right')))).toEqual([]);

      expect((await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(3.5);
    });

    test('holding and dragging to a rate skims at it until released', async ({ page }) => {
      await skim(page, pointer, 'middle', '1.5x');
      expect((await videoState(currentSlide(page))).playbackRate).toBe(1.5);

      await pointer.up();
      await expectFeedbackGone(page);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    });

    test('dragging a hold between rates changes its speed, without scrolling the feed', async ({ page }) => {
      await seekCurrentVideo(page, 6);
      const dragTo = await skim(page, pointer, 'middle', '1.5x');
      await dragTo('4x', 'backwards');
      await expectSkimming(page, '4x', 'backwards');
      const middle = await areaPoint(page, 'middle');
      await pointer.moveTo({ x: middle.x, y: middle.y - 250 });

      await pointer.up();
      await expectFeedbackGone(page);
      expect(await currentIndex(page)).toBe(0);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    });

    test('letting go on a jump jumps, leaving the menu open to jump again with a tap', async ({ page }) => {
      const dragTo = await openJumpMenu(page, pointer, await areaPoint(page, 'middle'));
      await dragTo('1f');
      await pointer.up();
      await expect(jumpMenu(page)).toHaveClass(/resting/);
      await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);
      const before = (await videoState(currentSlide(page))).currentTime;

      await tap(pointer, await jumpLabelPoint(page, '1f', 'forwards'));

      await expect.poll(async () => (await videoState(currentSlide(page))).currentTime).toBeGreaterThan(before);
      expect((await videoState(currentSlide(page))).currentTime - before).toBeLessThan(0.1);
      await tap(pointer, await areaPoint(page, 'middle'));
      await expect(jumpMenu(page)).toHaveCount(0);
      // The tap only closed it
      expect((await videoState(currentSlide(page))).paused).toBe(true);
    });

    test('a touch the browser takes over before the hold registers ends without a tap or a hold', async ({ page }) => {
      const start = await areaPoint(page, 'right');
      const before = (await videoState(currentSlide(page))).currentTime;
      const shown = await feedbackShownDuring(page, async () => {
        await pointer.down(start);
        // A short tap with a slight movement, which iOS takes over to scroll
        await pointer.moveTo({ x: start.x, y: start.y - 4 }, { steps: 2 });
        await pointer.cancel();
        await page.waitForTimeout(600);
      });

      expect(shown).toEqual([]);
      await expect(jumpMenu(page)).toHaveCount(0);
      const after = await videoState(currentSlide(page));
      expect(after).toMatchObject({ paused: false, playbackRate: 1 });
      // A tap would have skipped forwards
      expect(after.currentTime - before).toBeLessThan(2);
    });

    test('a touch the browser takes over during a hold ends it', async ({ page }) => {
      await skim(page, pointer, 'middle', '1.5x');

      await pointer.cancel();
      await expectFeedbackGone(page);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    });

    test('a quick swipe up scrolls to the next slide, without tapping or seeking', async ({ page }) => {
      const middle = await areaPoint(page, 'middle');
      const start = { x: middle.x, y: middle.y + 150 };

      const feedback = await feedbackShownDuring(page, async () => {
        await pointer.down(start);
        await pointer.moveTo({ x: start.x, y: start.y - 400 });
        await pointer.up();
        await expectCurrentSlide(page, 1);
      });

      expect(feedback).toEqual([]);
      // A tap would have played it again
      expect((await videoState(slideAt(page, 0))).paused).toBe(true);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });

      // ...and gestures work on the next slide
      await skim(page, pointer, 'middle', '1.5x');
      await pointer.up();
      await expectFeedbackGone(page);
    });
  });
}
