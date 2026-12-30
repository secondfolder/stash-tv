import type { APIRequestContext, Page } from '@playwright/test';
import { setTvConfig } from './helpers/stash';
import { bootFeed, bootFeedWithPie, expectCurrentSlide, expectFeedback, feedbackShownDuring, jumpMenu, pauseCurrentVideo, seekCurrentVideo, shownFeedback, videoState, waitForPlayback } from './helpers/gestures';
import { expect, test } from './helpers/test';
import { currentIndex, currentSlide } from './helpers/feed';
import { addFakeGamepad, buttons, pressButton, setAxes, setAxis, setButton } from './helpers/gamepad';
import { GAMEPAD_PRESETS } from '../../src/helpers/gamepad/presets';
import { expandSectionPicker, openSettingsSection, sectionItem } from './helpers/settings';

/**
 * E2E: a gamepad's controls do the shortcut actions its mapping gives them (a preset's, or the user's own), its sticks
 * seek at a speed set by how far they're pushed, and the settings have a section for choosing the mapping while one's
 * connected.
 *
 * @see docs/gamepad.md
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

const openGamepadSettings = async (page: Page) => {
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  await openSettingsSection(page, 'Game Controller');
};

test.describe('With the standard preset', () => {
  test.beforeEach(async ({ page, request }) => {
    await addFakeGamepad(page);
    await bootFeed(page, request);
  });

  test('A pauses and plays the video', async ({ page }) => {
    await pressButton(page, buttons.south);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);

    await pressButton(page, buttons.south);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  });

  test('the d-pad moves to the next and previous media', async ({ page }) => {
    const index = await currentIndex(page);

    await pressButton(page, buttons.dpadDown);
    await expectCurrentSlide(page, index + 1);

    await pressButton(page, buttons.dpadUp);
    await expectCurrentSlide(page, index);
  });

  test('holding d-pad → fast forwards, and d-pad ↑ speeds it up rather than going back', async ({ page }) => {
    await seekCurrentVideo(page, 2);
    const index = await currentIndex(page);

    await setButton(page, buttons.dpadRight, true);
    await expectFeedback(page, '2x', 'play');
    await pressButton(page, buttons.dpadUp);
    await expectFeedback(page, '4x', 'play');
    await setButton(page, buttons.dpadRight, false);

    await expect.poll(async () => (await videoState(currentSlide(page))).playbackRate).toBe(1);
    expect(await currentIndex(page)).toBe(index);
  });

  test('holding LB shows the jump list, worked with the d-pad, and RB as well the skim list', async ({ page }) => {
    await seekCurrentVideo(page, 2);
    const index = await currentIndex(page);
    const selected = currentSlide(page).locator('.JumpList [aria-current]');

    await setButton(page, buttons.lb, true);
    await expect(selected).toHaveText('←5s→');
    // (On a slow machine it's gone again by the time the button's been let go of)
    const feedback = await feedbackShownDuring(page, () => pressButton(page, buttons.dpadRight));
    expect(feedback).toEqual([{ text: '+5s', icon: null }]);
    await pressButton(page, buttons.dpadDown);
    await expect(selected).toHaveText('←1 frame→');

    await setButton(page, buttons.rb, true);
    await expect(selected).toHaveText('←1.5x→');
    await setButton(page, buttons.dpadLeft, true);
    await expectFeedback(page, '−1.5x', 'backward');
    await setButton(page, buttons.dpadLeft, false);
    await setButton(page, buttons.rb, false);
    await setButton(page, buttons.lb, false);

    await expect(currentSlide(page).locator('.JumpList')).toHaveCount(0);
    expect(await currentIndex(page)).toBe(index);
  });

  // @see docs/video-player.md § "Keeping a list open"
  test('double tapping LB keeps the jump list open, until B or its close button closes it', async ({ page }) => {
    const list = currentSlide(page).locator('.JumpList');
    const closeButton = list.getByRole('button', { name: 'Close' });
    // In the page, a frame apart (as often as the app reads it). The clock's held meanwhile, so the taps are close enough
    // together to be a double tap however slowly the machine draws frames
    const doubleTapLb = () => page.evaluate(async (lb) => {
      const now = performance.now();
      performance.now = () => now;
      for (const pressed of [true, false, true, false]) {
        window.__fakeGamepad!.buttons[lb] = { pressed, touched: pressed, value: pressed ? 1 : 0 };
        await new Promise(requestAnimationFrame);
      }
      // The browser's own again, from the prototype
      delete (performance as Partial<Performance>).now;
    }, buttons.lb);

    await doubleTapLb();
    await expect(closeButton).toBeVisible();
    await pressButton(page, buttons.east);
    await expect(list).toHaveCount(0);

    await doubleTapLb();
    await expect(closeButton).toBeVisible();
    for (let press = 0; press < await list.getByRole('listitem').count() - 1; press++) await pressButton(page, buttons.dpadDown);
    await expect(list.locator('[aria-current]').getByRole('button')).toBeVisible();
    await pressButton(page, buttons.south);
    await expect(list).toHaveCount(0);
    expect((await videoState(currentSlide(page))).paused).toBe(false);
  });

  // @see docs/gamepad.md § "Playback rates with a stick"
  test('the right stick plays to the right and rewinds to the left, faster the higher up it points, with no menu', async ({ page }) => {
    await seekCurrentVideo(page, 6);
    const index = await currentIndex(page);

    // Down and to the right
    await setAxes(page, { 2: 0.4, 3: 0.9 });
    await expectFeedback(page, '1.5x', 'play');
    await setAxes(page, { 2: 1, 3: 0 });
    await expectFeedback(page, '2x', 'play');
    expect((await videoState(currentSlide(page))).playbackRate).toBe(2);
    await setAxes(page, { 2: -0.4, 3: 0.9 });
    await expectFeedback(page, '−1.5x', 'backward');
    await setAxes(page, { 2: -0.4, 3: -0.9 });
    await expectFeedback(page, '−4x', 'backward');
    await expect(currentSlide(page).locator('.JumpMenu, .HoldList, .JumpList')).toHaveCount(0);

    await setAxes(page, { 2: 0, 3: 0 });
    await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 1 });
    await expect.poll(() => page.locator('.FeedbackOverlay:not(.fade-out)').count()).toBe(0);
    expect(await currentIndex(page)).toBe(index);
  });

  test('the right stick still pushed when the slide changes does nothing until let go of', async ({ page }) => {
    const index = await currentIndex(page);
    await setAxes(page, { 2: 1, 3: 0 });
    await expectFeedback(page, '2x', 'play');
    await pressButton(page, buttons.dpadDown);
    await expectCurrentSlide(page, index + 1);

    await setAxes(page, { 2: 0.9, 3: -0.3 });
    await page.waitForTimeout(300);
    expect((await videoState(currentSlide(page))).playbackRate).toBe(1);

    await setAxes(page, { 2: 0, 3: 0 });
    await setAxes(page, { 2: 1, 3: 0 });
    await expectFeedback(page, '2x', 'play');
    await setAxes(page, { 2: 0, 3: 0 });
  });

  test('the settings use a stick or the d-pad by each direction or as a whole, for playback rates or jumping', async ({ page }) => {
    await openGamepadSettings(page);
    const front = page.locator('.GamepadDiagram.mapping.view-front');
    await expect(front).toHaveAttribute('aria-label', /Right stick: Speed/);
    await page.getByRole('button', { name: 'Custom' }).click();
    const rightStick = page.getByRole('group', { name: 'Right stick' });
    await expect(rightStick.getByRole('button', { name: 'Whole stick', pressed: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Action for Right stick →' })).toHaveCount(0);

    await rightStick.getByRole('button', { name: 'Each direction' }).click();
    await expect(page.getByRole('combobox', { name: 'Action for Right stick →' })).toBeVisible();
    await expect(front).not.toHaveAttribute('aria-label', /Right stick: Speed/);

    await page.getByRole('group', { name: 'D-pad' }).getByRole('button', { name: 'Whole d-pad' }).click();
    await expect(front).toHaveAttribute('aria-label', /D-pad: Speed/);
    await expect(front).not.toHaveAttribute('aria-label', /D-pad ↓/);
    const dpadAction = page.getByRole('combobox', { name: 'Action for D-pad', exact: true });
    await dpadAction.click();
    await page.getByRole('option', { name: 'Jump', exact: true }).click();
    await expect(front).toHaveAttribute('aria-label', /D-pad: Jump/);
    await dpadAction.click();
    await page.getByRole('option', { name: 'Next/previous video' }).click();
    await expect(front).toHaveAttribute('aria-label', /D-pad: Next\/prev/);
    await dpadAction.click();
    await page.getByRole('option', { name: 'Nothing' }).click();
    await expect(front).not.toHaveAttribute('aria-label', /D-pad/);

    // What each button did is kept
    await page.getByRole('group', { name: 'D-pad' }).getByRole('button', { name: 'Each button' }).click();
    await expect(front).toHaveAttribute('aria-label', /D-pad ↓: Next(,|$)/);
  });

  test('the actions offered for a control leave out rating, which needs digits typed', async ({ page }) => {
    await openGamepadSettings(page);
    await page.getByRole('button', { name: 'Custom' }).click();
    await page.getByRole('combobox', { name: 'Action for Y' }).click();

    await expect(page.getByRole('option', { name: 'Unset rating' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Rate', exact: true })).toHaveCount(0);
  });

  test('the settings show the gamepad and choosing a preset changes what it does', async ({ page }) => {
    await openGamepadSettings(page);
    const standard = page.getByRole('button', { name: 'Standard', pressed: true });
    await expect(standard).toBeVisible();
    const front = page.locator('.GamepadDiagram.mapping.view-front');
    await expect(front).toHaveAttribute('aria-label', /D-pad ↓: Next(,|$)/);
    // The shoulders and triggers are in a view of their own
    await expect(page.locator('.GamepadDiagram.mapping.view-top')).toHaveAttribute('aria-label', /LT: Jump back/);
    // Hovering over a label picks out its line and control
    await front.locator('.callout[data-control="south"] text').hover();
    await expect(front.locator('.callout[data-control="south"]')).toHaveClass(/hovered/);
    await expect(front.locator('.control.hovered')).toHaveCount(1);
    // ...as does hovering over the control itself
    await front.locator('g.control').filter({ has: page.locator('text', { hasText: /^B$/ }) }).hover({ force: true });
    await expect(front.locator('.callout[data-control="east"]')).toHaveClass(/hovered/);
    // A control that does nothing lights up too (it has no label to)
    await front.locator('.control[data-control="home"]').hover({ force: true });
    await expect(front.locator('.control.hovered[data-control="home"]')).toHaveCount(1);
    await expect(front.locator('.callout.hovered')).toHaveCount(0);

    await page.getByRole('button', { name: 'Sticks' }).click();

    await expect(page.getByRole('button', { name: 'Sticks', pressed: true })).toBeVisible();
    await expect(page.locator('.GamepadDiagram.mapping.view-front')).toHaveAttribute('aria-label', /Left stick ←: Rewind, Left stick →: Fast fwd/);
  });

  test('a custom mapping gives a control the action chosen for it', async ({ page }) => {
    await openGamepadSettings(page);
    await page.getByRole('button', { name: 'Custom' }).click();
    await page.getByRole('combobox', { name: 'Action for B' }).click();
    await page.getByRole('option', { name: 'Mute/unmute' }).click();

    // Hovering over a control in the diagram lights up its field until it's no longer hovered over
    const front = page.locator('.GamepadDiagram.mapping.view-front');
    await front.locator('.control[data-control="east"]').hover({ force: true });
    await expect(page.locator('.custom-controls [data-control="east"]')).toHaveClass(/hovered/);
    await page.mouse.move(0, 0);
    await expect(page.locator('.custom-controls [data-control="east"]')).not.toHaveClass(/hovered/);
    // ...but hovering over a field lights up just its control (and label) in the diagram, not the field
    await page.locator('.custom-controls [data-control="west"]').hover();
    await expect(front.locator('.control[data-control="west"]')).toHaveClass(/hovered/);
    await expect(front.locator('.callout[data-control="west"]')).toHaveClass(/hovered/);
    await expect(page.locator('.custom-controls [data-control="west"]')).not.toHaveClass(/hovered/);
    // A stick press lights up just the stick's middle
    await page.locator('.custom-controls [data-control="l3"]').hover();
    await expect(front.locator('.stick-press.hovered')).toHaveCount(1);
    await expect(front.locator('.stick-part.hovered')).toHaveCount(1);

    // Clicking a control in the diagram shows its field, lit up for a moment
    await page.locator('.GamepadDiagram.mapping.view-front .callout[data-control="south"] text').click();
    const field = page.locator('.custom-controls [data-control="south"]');
    await expect(field).toHaveClass(/flashing/);
    await expect(field).toBeInViewport();

    // A stick direction (or trigger) can seek instead, at a speed set by how far it's pushed
    await page.getByRole('group', { name: 'Right stick' }).getByRole('button', { name: 'Each direction' }).click();
    await page.getByRole('combobox', { name: 'Action for Right stick →' }).click();
    await page.getByRole('option', { name: /^Fast forward \(faster the further it's pushed\)/ }).click();
    await expect(page.locator('.custom-controls [data-control="right-stick-right"]')).toContainText('Fast forward');
    await page.getByRole('combobox', { name: 'Action for RT' }).click();
    await page.getByRole('option', { name: /^Rewind \(faster the harder it's pressed\)/ }).click();
    await expect(page.locator('.GamepadDiagram.mapping.view-front')).toHaveAttribute('aria-label', /Right stick →: Fast fwd/);
    await expect(page.locator('.GamepadDiagram.mapping.view-top')).toHaveAttribute('aria-label', /RT: Rewind/);

    const volume = () => currentSlide(page).locator('video').first().evaluate((video: HTMLVideoElement) => video.volume);
    const before = await volume();

    await pressButton(page, buttons.east);

    // Muted, or unmuted if it started muted
    await expect.poll(volume).toBe(before ? 0 : 1);
  });
});

test.describe('With the pie as the hold menu', () => {
  test.beforeEach(async ({ page, request }) => {
    await addFakeGamepad(page);
    await bootFeedWithPie(page, request);
  });

  // @see docs/gamepad.md § "The jump menu on a stick"
  test('the right stick opens the jump menu, jumping when let go of part way', async ({ page }) => {
    await seekCurrentVideo(page, 2);
    const before = (await videoState(currentSlide(page))).currentTime;

    // Up and to the right: the first jump forwards
    await setAxes(page, { 2: 0.4, 3: -0.4 });
    await expect(jumpMenu(page)).toBeVisible();
    await expect.poll(() => shownFeedback(page).then((feedback) => feedback?.text)).toMatch(/^Let go to jump 5s/);
    await setAxes(page, { 2: 0, 3: 0 });

    await expect.poll(async () => (await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(4.5);
    await expect(jumpMenu(page)).toHaveClass(/resting/);
    // It closes by itself after a while
    await expect(jumpMenu(page)).toHaveCount(0);
  });

  test('the right stick pushed all the way skims until it\'s let go of', async ({ page }) => {
    await setAxis(page, 2, 1);
    await expectFeedback(page, '2x', 'play');
    expect((await videoState(currentSlide(page))).playbackRate).toBe(2);

    await setAxis(page, 2, 0);
    await expect(jumpMenu(page)).toHaveCount(0);
    expect((await videoState(currentSlide(page))).playbackRate).toBe(1);
  });

  test('B closes the jump menu left open, without its own action', async ({ page }) => {
    await setAxes(page, { 2: 0.4, 3: -0.4 });
    await setAxes(page, { 2: 0, 3: 0 });
    await expect(jumpMenu(page)).toHaveClass(/resting/);

    await pressButton(page, buttons.east);

    // (Before it would by itself)
    await expect(jumpMenu(page)).toHaveCount(0, { timeout: 1000 });
    await page.waitForTimeout(300);
    await expect(currentSlide(page).locator('.SceneInfo.active')).toHaveCount(0);
  });
});

// @see docs/gamepad.md § "Sticks and the d-pad as a whole"
test('a whole stick for the next/previous video moves one each time it is pushed down or up', async ({ page, request }) => {
  await addFakeGamepad(page);
  const { bindings } = GAMEPAD_PRESETS.standard;
  const custom = { ...bindings, groups: { 'left-stick': 'next-previous' } };
  await bootFeed(page, request, { gamepadMapping: { preset: 'custom', custom } });
  const index = await currentIndex(page);

  await setAxis(page, 1, 1);
  await expectCurrentSlide(page, index + 1);
  // Held there, it stays
  await page.waitForTimeout(500);
  expect(await currentIndex(page)).toBe(index + 1);
  await setAxis(page, 1, 0);

  await setAxis(page, 1, -1);
  await setAxis(page, 1, 0);
  await expectCurrentSlide(page, index);
});

// @see docs/gamepad.md § "Jumping with a stick or the d-pad"
test.describe('With a stick or the d-pad for jumping', () => {
  const bootJumpingWith = async (page: Page, request: APIRequestContext, groupId: 'left-stick' | 'dpad') => {
    await addFakeGamepad(page);
    const { bindings } = GAMEPAD_PRESETS.standard;
    const custom = { ...bindings, groups: { ...bindings.groups, [groupId]: 'jump' } };
    await bootFeed(page, request, { gamepadMapping: { preset: 'custom', custom } });
    await pauseCurrentVideo(page);
    await seekCurrentVideo(page, 2);
    await currentSlide(page).locator('video').first().evaluate((video: HTMLVideoElement) => {
      video.addEventListener('seeking', () => { video.dataset.lastJumpedTo = String(video.currentTime); });
    });
  };
  /** Where the video was last moved to: it plays on from a jump, so its time may be well past that by the time it's read */
  const lastJumpedTo = (page: Page) =>
    currentSlide(page).locator('video').first().evaluate((video: HTMLVideoElement) => Number(video.dataset.lastJumpedTo));
  const jumpList = (page: Page) => currentSlide(page).locator('.JumpList');
  const selectedJump = (page: Page) => jumpList(page).locator('.selected');

  test('pushing the stick sideways lists the jumps and jumps, leaving the list open for a moment', async ({ page, request }) => {
    await bootJumpingWith(page, request, 'left-stick');
    await setAxis(page, 0, 1);
    await expect(selectedJump(page)).toHaveText('←5s→');
    await expectFeedback(page, '+5s', null);
    await expect.poll(() => lastJumpedTo(page)).toBeCloseTo(7, 1);
    await setAxis(page, 0, 0);

    await pauseCurrentVideo(page);
    await seekCurrentVideo(page, 8);
    await setAxis(page, 0, -1);
    await expect.poll(() => lastJumpedTo(page)).toBeCloseTo(3, 1);
    await setAxis(page, 0, 0);
    await expect(jumpList(page)).toBeVisible();
    await expect(jumpList(page)).toHaveCount(0);
  });

  test('the d-pad chooses a jump with up and down rather than changing media, and B closes the list', async ({ page, request }) => {
    await bootJumpingWith(page, request, 'dpad');
    const index = await currentIndex(page);
    await pressButton(page, buttons.dpadDown);
    await expect(selectedJump(page)).toHaveText('←1 frame→');
    await pressButton(page, buttons.dpadUp);
    await expect(selectedJump(page)).toHaveText('←5s→');
    await pressButton(page, buttons.dpadRight);
    await expect.poll(() => lastJumpedTo(page)).toBeCloseTo(7, 1);
    expect(await currentIndex(page)).toBe(index);

    await pressButton(page, buttons.east);
    await expect(jumpList(page)).toHaveCount(0, { timeout: 500 });
    await expect(currentSlide(page).locator('.SceneInfo.active')).toHaveCount(0);
  });

  test('the other stick changes the playback rate straight after a jump, closing the list', async ({ page, request }) => {
    await bootJumpingWith(page, request, 'left-stick');
    await setAxis(page, 1, 1);
    await setAxis(page, 1, 0);
    await expect(jumpList(page)).toBeVisible();
    await setAxes(page, { 2: 1, 3: 0 });
    await expect(jumpList(page)).toHaveCount(0, { timeout: 500 });
    await expectFeedback(page, '2x', 'play');
    await setAxes(page, { 2: 0, 3: 0 });
  });
});

test.describe('With the sticks preset', () => {
  test.beforeEach(async ({ page, request }) => {
    await addFakeGamepad(page);
    await bootFeed(page, request, { gamepadMapping: { preset: 'sticks', custom: null } });
    await seekCurrentVideo(page, 2);
  });

  test('pushing the left stick sideways seeks faster the further it\'s pushed', async ({ page }) => {
    // Just past the deadzone it plays at 1.5x
    await setAxis(page, 0, 0.2);
    await expectFeedback(page, '1.5x', 'play');

    // Then the other rates the video offers, up to its fastest all the way
    await setAxis(page, 0, 0.6);
    await expectFeedback(page, '2x', 'play');
    await setAxis(page, 0, 1);
    await expectFeedback(page, '4x', 'play');
    await setAxis(page, 0, -1);
    await expectFeedback(page, '−4x', 'backward');

    await setAxis(page, 0, 0);
    await expect.poll(() => page.locator('.FeedbackOverlay:not(.fade-out)').count()).toBe(0);
  });

  test('pushing the left stick sideways with the jump list open jumps', async ({ page }) => {
    await setButton(page, buttons.lt, true);
    await expect(currentSlide(page).locator('.JumpList')).toBeVisible();

    await setAxis(page, 0, 0.9);
    await expectFeedback(page, '+5s', null);
    await setButton(page, buttons.lt, false);
    // Still pushed, it doesn't start seeking
    await page.waitForTimeout(400);
    expect((await videoState(currentSlide(page))).playbackRate).toBe(1);
    await setAxis(page, 0, 0);
  });

  test('pushing the left stick down moves to the next media', async ({ page }) => {
    const index = await currentIndex(page);

    await setAxis(page, 1, 1);
    await setAxis(page, 1, 0);

    await expectCurrentSlide(page, index + 1);
  });
});

test('the settings have no gamepad section without a gamepad', async ({ page, request }) => {
  await bootFeed(page, request);
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  await expandSectionPicker(page);
  await expect(sectionItem(page, 'Keyboard Shortcuts')).toBeVisible();

  await expect(sectionItem(page, 'Game Controller')).toHaveCount(0);
});

test('a fake gamepad chosen in the developer options shows the settings, works, and is kept on the device', async ({ page, request }) => {
  await setTvConfig(request, { showDevOptions: true });
  await page.goto('/');
  await waitForPlayback(page);
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  await expandSectionPicker(page);
  await expect(sectionItem(page, 'Developer Options')).toBeVisible();
  await expect(sectionItem(page, 'Game Controller')).toHaveCount(0);

  await openSettingsSection(page, 'Developer Options');
  await page.getByRole('combobox', { name: 'Fake gamepad' }).click();
  await page.getByRole('option', { name: 'PlayStation' }).click();
  await expandSectionPicker(page);
  await expect(sectionItem(page, 'Game Controller')).toBeVisible();
  await page.evaluate(() => window.fakeGamepad!.press('south'));
  await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);

  await page.reload();
  await currentSlide(page).getByRole('button', { name: 'Settings' }).click();
  await openSettingsSection(page, 'Game Controller');
  await expect(page.locator('.GamepadDiagram.mapping.view-front')).toHaveAttribute('aria-label', /✕: Play\/pause/);

  await openSettingsSection(page, 'Developer Options');
  await page.getByRole('combobox', { name: 'Fake gamepad' }).click();
  await page.getByRole('option', { name: 'None' }).click();
  await expandSectionPicker(page);
  await expect(sectionItem(page, 'Developer Options')).toBeVisible();
  await expect(sectionItem(page, 'Game Controller')).toHaveCount(0);
});
