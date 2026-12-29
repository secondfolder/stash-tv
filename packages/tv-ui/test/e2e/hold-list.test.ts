import { type Page } from '@playwright/test';
import { expect, test } from './helpers/test';
import { currentIndex, currentSlide } from './helpers/feed';
import {
  areaPoint,
  bootFeed,
  expectCurrentSlide,
  expectFeedbackGone,
  expectSkimming,
  feedbackShownDuring,
  jumpMenu,
  mousePointer,
  openJumpMenu,
  seekCurrentVideo,
  shownFeedback,
  tap,
  timeMovedOver,
  touchPointer,
  videoState,
  type Point,
  type Pointer,
} from './helpers/gestures';
import { setTvConfig } from './helpers/stash';

/**
 * The list opened by holding the video: speeds to slide along then to a side, and the jumps they're changed for.
 *
 * @see docs/video-player.md § "The hold list"
 */

const holdList = (page: Page) => currentSlide(page).locator('.HoldList');
const rows = (page: Page) => holdList(page).locator('.option');

/** Where one of the list's options is, by its label */
async function optionPoint(page: Page, label: string): Promise<Point> {
  const option = holdList(page).locator('li', { hasText: new RegExp(`^${label}$`) });
  const box = await option.boundingBox();
  if (!box) throw new Error(`The list has no ${label}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const toSide = ({ x, y }: Point, across: number): Point => ({ x: x + across, y });

async function openList(page: Page, pointer: Pointer, point?: Point): Promise<Point> {
  const at = point ?? await areaPoint(page, 'middle');
  await pointer.down(at);
  await expect(holdList(page)).toBeVisible();
  return at;
}

type Direction = 'forwards' | 'backwards';

const skipButton = (page: Page, direction: Direction) => holdList(page).locator(`.skip.${direction}`);

async function skipPoint(page: Page, direction: Direction): Promise<Point> {
  const box = await skipButton(page, direction).boundingBox();
  if (!box) throw new Error(`The list has no button to skip ${direction}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Hold the video, change the list to jumps that way, and let go */
async function openJumps(page: Page, pointer: Pointer, direction: Direction = 'forwards'): Promise<Point> {
  const at = await openList(page, pointer);
  await pointer.moveTo(await skipPoint(page, direction));
  await expect(skipButton(page, direction)).toHaveClass(/active/);
  await pointer.up();
  await expect(holdList(page)).toHaveClass(/jumps/);
  return at;
}

/** Pause the video at a time, so where it is doesn't depend on how long the test takes */
async function pauseAt(page: Page, time: number) {
  // Paused first, or it plays on past that time until the pause gets to it
  await currentSlide(page).locator('video').evaluate((video: HTMLVideoElement) => video.pause());
  await seekCurrentVideo(page, time);
}

const currentTime = async (page: Page) => (await videoState(currentSlide(page))).currentTime;

test.afterEach(async ({ request }) => setTvConfig(request, null));

for (const kind of ['mouse', 'touch'] as const) {
  test.describe(`Holding the video with a ${kind === 'mouse' ? 'mouse' : 'finger'}`, () => {
    if (kind === 'touch') test.use({ hasTouch: true });
    let pointer: Pointer;

    test.beforeEach(async ({ page, request }) => {
      await bootFeed(page, request);
      pointer = kind === 'mouse' ? mousePointer(page) : touchPointer(page);
      await seekCurrentVideo(page, 3);
    });

    test('lists speeds going up from 1x where it was held, and closes when let go of', async ({ page }) => {
      const at = await openList(page, pointer);

      await expect(rows(page)).toHaveText(['1x', '1.5x', '2x', '4x']);
      expect(Math.abs((await optionPoint(page, '1x')).y - at.y)).toBeLessThan(2);
      expect((await optionPoint(page, '4x')).y).toBeLessThan((await optionPoint(page, '1.5x')).y);
      expect((await skipPoint(page, 'forwards')).y).toBeGreaterThan(at.y);
      await expect(jumpMenu(page)).toHaveCount(0);

      await pointer.up();
      await expect(holdList(page)).toHaveCount(0);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    });

    test('plays at a speed to the right and rewinds to the left, until let go of', async ({ page }) => {
      await openList(page, pointer);
      const speed = await optionPoint(page, '1.5x');

      // Only choosing it so far
      await expect(skipButton(page, 'forwards')).not.toHaveCSS('opacity', '0');
      await pointer.moveTo(speed);
      await expect(skipButton(page, 'forwards')).toHaveCSS('opacity', '0');
      await expect(skipButton(page, 'backwards')).toHaveCSS('opacity', '0');
      await expect(holdList(page).locator('.selected')).toHaveText(/1\.5x/);
      expect((await videoState(currentSlide(page))).playbackRate).toBe(1);

      // (Well before the end of these short videos, where it'd move on to the next)
      await seekCurrentVideo(page, 3);
      await pointer.moveTo(toSide(speed, 50));
      await expectSkimming(page, '1.5x');
      // Of the icons either side of the speed, only the one for the way it's going is solid
      await expect(holdList(page).locator('.skim-icon')).toHaveCount(2);
      await expect(holdList(page).locator('.forwards .skim-icon')).toHaveClass(/active/);
      await expect(holdList(page).locator('.backwards .skim-icon')).not.toHaveClass(/active/);
      await seekCurrentVideo(page, 6);
      await pointer.moveTo(toSide(speed, -50));
      await expectSkimming(page, '1.5x', 'backwards');
      await pointer.moveTo(speed);
      await expect.poll(async () => videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
      // The list's enough to say so
      await expectFeedbackGone(page);

      await seekCurrentVideo(page, 3);
      await pointer.moveTo(toSide(speed, 50));
      await expectSkimming(page, '1.5x');
      await pointer.up();
      await expectFeedbackGone(page);
      await expect(holdList(page)).toHaveCount(0);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
      expect(await currentIndex(page)).toBe(0);
    });

    test('has the icons beside a speed in the same place whatever its width', async ({ page }) => {
      await openList(page, pointer);
      const iconsAcross = async (label: string) => {
        await pointer.moveTo(await optionPoint(page, label));
        await expect(holdList(page).locator('.selected')).toHaveText(label);
        return holdList(page).locator('.skim-icon').evaluateAll((icons) => icons.map((icon) => icon.getBoundingClientRect().x));
      };

      const besideNarrow = await iconsAcross('2x');
      const besideWide = await iconsAcross('1.5x');

      expect(besideNarrow).toHaveLength(2);
      expect(besideWide).toEqual(besideNarrow);
      await pointer.up();
    });

    test('plays at 1x to the right of it and rewinds to the left, without any feedback', async ({ page }) => {
      const at = await openList(page, pointer);
      await expect(holdList(page).locator('.skim-icon.bi-play')).toHaveCount(2);

      expect(await feedbackShownDuring(page, async () => {
        await pointer.moveTo(toSide(at, 50));
        expect(await timeMovedOver(page, 500)).toBeGreaterThan(0.2);
        await expect(holdList(page).locator('.forwards .skim-icon')).toHaveClass(/bi-play-fill/);
        await pointer.moveTo(toSide(at, -50));
        await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);
        expect(await timeMovedOver(page, 1000)).toBeLessThan(-0.5);
        await pointer.up();
      })).toEqual([]);
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    });

    for (const direction of ['forwards', 'backwards'] as const) {
      test(`letting go on the button to skip ${direction} lists jumps that way, left open`, async ({ page }) => {
        await pauseAt(page, 6);
        await openJumps(page, pointer, direction);
        await expect(rows(page)).toHaveText(['1 frame', '5s']);
        await expect(skipButton(page, direction)).toHaveClass(/active/);
        const sign = direction === 'forwards' ? 1 : -1;

        // Whichever side of it's tapped
        for (const across of [-30, 30]) {
          await pauseAt(page, 6);
          await tap(pointer, toSide(await optionPoint(page, '1 frame'), across));
          await expect.poll(async () => ((await currentTime(page)) - 6) * sign).toBeGreaterThan(0);
          expect(Math.abs((await currentTime(page)) - 6)).toBeLessThan(0.1);
        }
        await expect(holdList(page)).toBeVisible();
      });
    }

    test("a jump doesn't play a paused video, but a speed does until let go of", async ({ page }) => {
      await pauseAt(page, 3);
      await openList(page, pointer);
      await pointer.moveTo(toSide(await optionPoint(page, '1.5x'), 50));
      await expectSkimming(page, '1.5x');
      expect(await videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1.5 });
      await pointer.up();
      await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: true, playbackRate: 1 });

      await pauseAt(page, 3);
      await openJumps(page, pointer);
      await tap(pointer, await optionPoint(page, '5s'));
      await expect.poll(() => currentTime(page)).toBeCloseTo(8, 1);
      expect(await timeMovedOver(page, 300)).toBe(0);
      expect((await videoState(currentSlide(page))).paused).toBe(true);
    });

    test('tapping the other skip button turns the jumps round, moving nothing', async ({ page }) => {
      await pauseAt(page, 6);
      await openList(page, pointer);
      const buttons = { forwards: await skipPoint(page, 'forwards'), backwards: await skipPoint(page, 'backwards') };
      await pointer.moveTo(buttons.forwards);
      await pointer.up();
      await expect(holdList(page)).toHaveClass(/jumps/);

      await tap(pointer, buttons.backwards);

      await expect(skipButton(page, 'backwards')).toHaveClass(/active/);
      await expect(skipButton(page, 'forwards')).not.toHaveClass(/active/);
      expect({ forwards: await skipPoint(page, 'forwards'), backwards: await skipPoint(page, 'backwards') }).toEqual(buttons);
      expect(await currentTime(page)).toBeCloseTo(6, 1);
      await tap(pointer, await optionPoint(page, '5s'));
      await expect.poll(() => currentTime(page)).toBeLessThan(5);
      await expect(holdList(page)).toBeVisible();
    });

    for (const held of [false, true]) {
      test(`swiping a jump to a side${held ? ' after holding it' : ''} jumps that way, and leaves them that way`, async ({ page }) => {
        await pauseAt(page, 6);
        await openJumps(page, pointer, 'forwards');
        const jump = await optionPoint(page, '1 frame');
        const jumped = async (sign: number) => {
          await expect.poll(async () => ((await currentTime(page)) - 6) * sign).toBeGreaterThan(0);
          expect(Math.abs((await currentTime(page)) - 6)).toBeLessThan(0.1);
        };

        for (const [direction, sign] of [['backwards', -1], ['forwards', 1], ['forwards', 1]] as const) {
          await pauseAt(page, 6);
          await pointer.down(jump);
          if (held) await expect.poll(() => shownFeedback(page).then((feedback) => feedback?.text)).toMatch(/^Let go to jump/);
          // Far enough to leave the row
          await pointer.moveTo(toSide(jump, 100 * sign));
          await expect(skipButton(page, direction)).toHaveClass(/active/);
          await pointer.up();
          await jumped(sign);
          await expect(skipButton(page, direction)).toHaveClass(/active/);
        }

        // A tap goes the way it was left
        await pauseAt(page, 6);
        await tap(pointer, jump);
        await jumped(1);
        expect(await currentIndex(page)).toBe(0);
      });
    }

    test("holding a jump says where it goes, and doesn't make it if slid off", async ({ page }) => {
      await pauseAt(page, 3);
      await openJumps(page, pointer);
      const jump = await optionPoint(page, '5s');
      await pointer.down(jump);
      await expect.poll(() => shownFeedback(page).then((feedback) => feedback?.text)).toBe('Let go to jump 5s → 0:08');

      await pointer.moveTo({ x: jump.x, y: jump.y - 100 });
      await expectFeedbackGone(page);
      await pointer.up();

      expect(await currentTime(page)).toBeCloseTo(3, 1);
      await expect(holdList(page)).toBeVisible();
    });

    test('closes the jumps with Escape', async ({ page }) => {
      await openJumps(page, pointer);

      await page.keyboard.press('Escape');

      await expect(holdList(page)).toHaveCount(0);
    });

    test('closes the jumps with a press on the X or anywhere else, which does nothing more', async ({ page }) => {
      // Paused, so a press that did something more would play it or skip, and so it can't end, moving on to the next slide
      await pauseAt(page, 3);
      for (const where of ['x', 'elsewhere']) {
        await openJumps(page, pointer);
        const close = await holdList(page).locator('.CloseIcon').boundingBox();
        expect(close!.y).toBeGreaterThan((await skipPoint(page, 'forwards')).y);
        await tap(pointer, where === 'x' ? { x: close!.x + close!.width / 2, y: close!.y + close!.height / 2 } : await areaPoint(page, 'left'));
        await expect(holdList(page)).toHaveCount(0);
        const video = await videoState(currentSlide(page));
        expect(video.paused).toBe(true);
        expect(video.currentTime).toBeCloseTo(3, 1);
      }
    });
  });
}

test('The list goes down where there is no room above', async ({ page, request }) => {
  await bootFeed(page, request);
  const pointer = mousePointer(page);
  const middle = await areaPoint(page, 'middle');
  await openList(page, pointer, { x: middle.x, y: 70 });

  expect((await optionPoint(page, '4x')).y).toBeGreaterThan((await optionPoint(page, '1x')).y);
  expect((await skipPoint(page, 'forwards')).y).toBeLessThan(70);
  await pointer.up();
});

test('The jumps left open close when the slide changes', async ({ page, request }) => {
  await bootFeed(page, request);
  await openJumps(page, mousePointer(page));

  await page.keyboard.press('ArrowDown');

  await expectCurrentSlide(page, 1);
  await expect(page.locator('.HoldList')).toHaveCount(0);
});

for (const holdMenu of ['list', 'pie'] as const) {
  test(`The ${holdMenu} left open closes when the keyboard's list opens`, async ({ page, request }) => {
    await bootFeed(page, request, { holdMenu });
    const pointer = mousePointer(page);
    const menu = currentSlide(page).locator('.HoldList, .JumpMenu');
    if (holdMenu === 'list') {
      await openJumps(page, pointer);
    } else {
      const dragTo = await openJumpMenu(page, pointer, await areaPoint(page, 'middle'));
      await dragTo('5s');
      await pointer.up();
    }
    await expect(menu).toBeVisible();

    await page.keyboard.down('Shift');
    await expect(currentSlide(page).locator('.JumpList')).toBeVisible();
    await expect(menu).toHaveCount(0);
    await page.keyboard.up('Shift');
  });
}

test('Holding the video opens the pie menu instead when set to', async ({ page, request }) => {
  await bootFeed(page, request, { holdMenu: 'pie' });
  const pointer = mousePointer(page);
  await pointer.down(await areaPoint(page, 'middle'));

  await expect(jumpMenu(page)).toBeVisible();
  await expect(holdList(page)).toHaveCount(0);
  await pointer.up();
});

// Scene 1's markers are at 1s and 8s
test("A marker's row is labelled with the marker it goes to, centred like the others", async ({ page, request }) => {
  await bootFeed(page, request, {
    channels: [{ id: 'one-scene', sources: [{ type: 'item-list', entityType: 'scene', name: 'One scene', ids: ['scene-1'] }] }],
    lastViewedChannelId: 'one-scene',
  });
  await pauseAt(page, 5);
  const pointer = mousePointer(page);
  await openJumps(page, pointer);
  const label = holdList(page).locator('.JumpOptionLabel', { has: page.locator('.marker-target') });
  const middle = async (of: ReturnType<typeof holdList>) => {
    const box = await of.boundingBox();
    return box!.x + box!.width / 2;
  };

  const next = await label.textContent();
  expect(Math.abs((await middle(label)) - (await optionPoint(page, '5s')).x)).toBeLessThan(1);
  await tap(pointer, await skipPoint(page, 'backwards'));
  await expect(label).not.toHaveText(next!);
  expect(Math.abs((await middle(label)) - (await optionPoint(page, '5s')).x)).toBeLessThan(1);
});

// @see docs/video-player.md § "The hold list"
test("The marker's row is a gap that does nothing with no marker that way", async ({ page, request }) => {
  await bootFeed(page, request, {
    channels: [{ id: 'one-scene', sources: [{ type: 'item-list', entityType: 'scene', name: 'One scene', ids: ['scene-1'] }] }],
    lastViewedChannelId: 'one-scene',
  });
  await pauseAt(page, 5);
  const pointer = mousePointer(page);
  await openJumps(page, pointer);
  const label = holdList(page).locator('.JumpOptionLabel', { has: page.locator('.marker-target') });
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const frame = await optionPoint(page, '1 frame');

  // Past the last
  await pauseAt(page, 10);
  await expect(label).toBeHidden();
  expect(await optionPoint(page, '1 frame')).toEqual(frame);
  await tap(pointer, at);
  await expect(holdList(page)).toBeVisible();
  expect(await currentTime(page)).toBeCloseTo(10, 1);

  await tap(pointer, await skipPoint(page, 'backwards'));
  await expect(label).toBeVisible();
  await tap(pointer, at);
  await expect.poll(() => currentTime(page)).toBeLessThan(9.5);

  // Before the first
  await pauseAt(page, 0.5);
  await expect(label).toBeHidden();
});

// @see docs/state-and-config.md § "Viewport rotation"
test.describe('With the page rotated', () => {
  test.use({ viewport: { width: 400, height: 700 }, hasTouch: true });

  test('the list is worked where it is drawn, swiping a jump too', async ({ page, request }) => {
    await page.addInitScript(() => {
      localStorage.setItem('app-state-local', JSON.stringify({ state: { viewportRotation: 270 }, version: 6 }));
    });
    await bootFeed(page, request);
    await pauseAt(page, 6);
    const pointer = touchPointer(page);
    // Playwright's positions are the screen's: turned a quarter anticlockwise, the page's up is the screen's left and
    // its right the screen's up
    const held = { x: 220, y: 380 };
    await openList(page, pointer, held);
    const oneX = await optionPoint(page, '1x');
    expect(Math.hypot(oneX.x - held.x, oneX.y - held.y)).toBeLessThan(2);
    expect((await optionPoint(page, '4x')).x).toBeLessThan(held.x);
    await pointer.moveTo(await skipPoint(page, 'forwards'));
    await pointer.up();
    await expect(holdList(page)).toHaveClass(/jumps/);

    const jump = await optionPoint(page, '1 frame');
    await pointer.down(jump);
    await pointer.moveTo({ x: jump.x, y: jump.y + 60 });
    await pointer.up();

    await expect(skipButton(page, 'backwards')).toHaveClass(/active/);
    await expect.poll(() => currentTime(page)).toBeLessThan(6);
    expect(await currentTime(page)).toBeGreaterThan(5.9);
  });
});
