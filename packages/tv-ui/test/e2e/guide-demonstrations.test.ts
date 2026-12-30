import { type Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { seekCurrentVideo, videoState } from './helpers/gestures';
import { box, currentSlide } from './helpers/feed';
import { bootGuide, expectOutlined, fingertip, goToGuidePage, goToGuideStep, goToNote, guide, guideButton, holdList, jumpList, shownNote, timelinePanel } from './helpers/guide';
import { setTvConfig } from './helpers/stash';

/** The guide showing gestures with the app's own UI. @see docs/guide.md § "Demonstrations" */

test.use({ viewport: { width: 390, height: 844 } });
test.afterEach(async ({ request }) => setTvConfig(request, null));

const START = 1;

test.beforeEach(async ({ page, request }) => {
  await bootGuide(page, request);
  await seekCurrentVideo(page, START);
});

const currentTime = async (page: Page) => (await videoState(currentSlide(page))).currentTime;

test('holding the video: opens the list, slides to a speed either way and lets go, really playing the video', async ({ page }) => {
  await goToNote(page, 'Slide left or right');
  await expect(holdList(page).locator('.option.selected')).toContainText('2x', { timeout: 8000 });
  await expect(fingertip(page)).toHaveClass(/pressed/);
  await expect(guide(page).locator('.ring')).toHaveCount(1);
  await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 2 });
  // Then rewound, from wherever it had got to
  await expect.poll(() => videoState(currentSlide(page)), { timeout: 8000 }).toMatchObject({ paused: true });
  const furthest = await currentTime(page);
  await expect.poll(() => currentTime(page)).toBeLessThan(furthest - 1);
  await expect(holdList(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
  expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, playbackRate: 1 });
  // It stays on its note, and shows it again
  await expect(shownNote(page)).toHaveText('Slide left or right');
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
});

test('scrubbing: moves the video, and puts it back', async ({ page }) => {
  await goToNote(page, 'Drag to scrub');
  await expect.poll(() => currentTime(page), { timeout: 8000, intervals: [50] }).toBeGreaterThan(START + 0.5);
  // Part way through, going to another note puts it back too
  await guideButton(page, 'Previous note').click();
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test('the frames: pulls them up, and taps one', async ({ page }) => {
  await goToNote(page, 'Drag up for frames');
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await expect(shownNote(page)).toHaveText('Drag up for frames');
  await goToNote(page, 'Tap a frame to go there');
  await expect.poll(() => currentTime(page), { timeout: 12000, intervals: [50] }).not.toBeCloseTo(START, 1);
  // Left open with where it was pinned, as after a real tap, the outline still on the frame tapped
  await expect(currentSlide(page).getByTestId('TimelineFrames--return-pin')).toBeVisible();
  await expectOutlined(page, currentSlide(page).locator('.timeline-frame.current'));
  await expect(timelinePanel(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page), { timeout: 8000 }).toBeCloseTo(START, 1);
});

test('the lists on a keyboard: shows what they do, really moving the video', async ({ page }) => {
  await goToNote(page, 'Hold for jumps');
  await expect(jumpList(page)).toHaveAttribute('data-kind', 'jump', { timeout: 8000 });
  await expect(jumpList(page).locator('.arrow.held')).toHaveText('→', { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START + 5, 1);
  await expect(jumpList(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
  await goToNote(page, 'Hold for speeds');
  await expect(jumpList(page)).toHaveAttribute('data-kind', 'skim', { timeout: 8000 });
  await expect(jumpList(page).locator('.arrow.held')).toHaveText('→', { timeout: 8000 });
  await expect.poll(async () => (await videoState(currentSlide(page))).playbackRate).toBeGreaterThan(1);
  await expect.poll(() => currentTime(page), { timeout: 8000 }).toBeGreaterThan(START + 2);
  await expect(jumpList(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test('getting to the end of the video while it’s being shown stays on it', async ({ page }) => {
  const sceneId = await currentSlide(page).getAttribute('data-scene-id');
  await seekCurrentVideo(page, -0.5);
  const start = await currentTime(page);
  await goToNote(page, 'Slide left or right');
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
  await expect(holdList(page)).toHaveCount(0, { timeout: 12000 });
  await expect(currentSlide(page)).toHaveAttribute('data-scene-id', sceneId!);
  await expect.poll(() => currentTime(page)).toBeCloseTo(start, 1);
  // With no room to jump forwards, it's backwards
  await goToNote(page, 'Hold for jumps');
  await expect(jumpList(page).locator('.arrow.held')).toHaveText('←', { timeout: 8000 });
  await expect(currentSlide(page)).toHaveAttribute('data-scene-id', sceneId!);
});

test('closing the guide while the video’s being played puts it back', async ({ page }) => {
  await goToNote(page, 'Slide left or right');
  await expect.poll(() => currentTime(page), { timeout: 8000 }).toBeGreaterThan(START + 1.5);
  await guideButton(page, 'Close the guide').click();
  await expect(holdList(page)).toHaveCount(0);
  expect(await currentTime(page)).toBeLessThan(START + 1);
  expect((await videoState(currentSlide(page))).playbackRate).toBe(1);
  await expect(guide(page)).toHaveCount(0);
});

test('pressing a list’s key while it’s being shown gives the user their own', async ({ page }) => {
  await goToNote(page, 'Hold for jumps');
  await expect(jumpList(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.down('Shift');
  await page.waitForTimeout(1500);
  await expect(jumpList(page)).toBeVisible();
  await page.keyboard.up('Shift');
  await expect(jumpList(page)).toHaveCount(0);
  // Below the steps' buttons, not in the note
  const again = await box(guideButton(page, 'Show shortcut again'));
  const steps = await box(guide(page).locator('.steps'));
  expect(again.y).toBeGreaterThanOrEqual(steps.y + steps.height - 1);
  expect(again.y + again.height).toBeLessThanOrEqual((await box(guide(page).locator('.one-note .note'))).y + 1);
});

test('a seek key while a list’s being shown skips, rather than using that list', async ({ page }) => {
  await goToNote(page, 'Hold for jumps');
  await expect(jumpList(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.press('ArrowRight');
  await expect(jumpList(page)).toHaveCount(0);
  await expect.poll(() => currentTime(page)).toBeGreaterThan(START + 0.5);
});

test('closing the guide part way through puts the app back', async ({ page }) => {
  await goToNote(page, 'Drag up for frames');
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await expect(guide(page)).toHaveCount(0);
  await expect(timelinePanel(page)).toHaveCount(0);
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test('trying the gesture stops it until it’s asked for again', async ({ page }) => {
  await goToNote(page, 'Slide left or right');
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
  const slide = await box(currentSlide(page));
  await page.mouse.move(slide.x + slide.width / 2, slide.y + slide.height * 0.7);
  await page.mouse.down();
  await expect(fingertip(page)).not.toHaveClass(/shown/);
  // It's gone, then the user's own opens
  await expect(holdList(page)).toHaveCount(0);
  await expect(holdList(page)).toBeVisible();
  await page.mouse.move(slide.x + slide.width / 2 + 40, slide.y + slide.height * 0.7, { steps: 4 });
  await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  await page.mouse.up();
  await expect(holdList(page)).toHaveCount(0);
  await page.waitForTimeout(2500);
  await expect(holdList(page)).toHaveCount(0);

  await guideButton(page, 'Show gesture again').click();
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
  await expect(fingertip(page)).toHaveClass(/shown/);
});

test('a frame can be tapped while they’re being shown', async ({ page }) => {
  await goToNote(page, 'Drag up for frames');
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await expect(fingertip(page)).not.toHaveClass(/shown/, { timeout: 8000 });
  const frame = currentSlide(page).locator('.timeline-frame:not(.current)').first();
  const label = await frame.getAttribute('aria-label');
  await frame.click();
  const [minutes, seconds] = label!.split(',')[0].split(':').map(Number);
  await expect.poll(() => currentTime(page)).toBeGreaterThanOrEqual(minutes * 60 + seconds);
  // Still open, as it's theirs now
  await page.waitForTimeout(2500);
  await expect(timelinePanel(page)).toBeVisible();
});

test('with reduced motion, goes straight to what it ends on and stays there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await goToNote(page, 'Slide left or right');
  await expect(holdList(page).locator('.option.selected')).toContainText('2x', { timeout: 8000 });
  await page.waitForTimeout(3500);
  await expect(holdList(page).locator('.option.selected')).toContainText('2x');
  // It'd go on to the end if it played for as long
  expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, currentTime: START });
});

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('the button to show a gesture again is level with the steps’ buttons', async ({ page }) => {
    await goToGuidePage(page, 'Seek video');
    await page.keyboard.press('Shift');
    const again = await box(guideButton(page, 'Show gesture again'));
    const steps = await box(guide(page).locator('.steps'));
    expect(again.x).toBeGreaterThanOrEqual(steps.x + steps.width);
    expect(again.y + again.height / 2).toBeCloseTo(steps.y + steps.height / 2, 0);
  });

  test('with all the notes beside the app, shows each in turn', async ({ page }) => {
    await goToGuidePage(page, 'Seek video');
    await goToGuideStep(page, 'Show frames');
    const shown = guide(page).locator('.demonstrated h2');
    for (const title of ['Drag to scrub', 'Drag up for frames', 'Tap a frame to go there']) await expect(shown).toHaveText(title, { timeout: 12000 });
    // They stay where they are as what they point at comes and goes
    const places = () => guide(page).locator('.note').evaluateAll(notes => notes.map(note => note.getAttribute('style')));
    const before = await places();
    await expect(shown).toHaveText('Drag to scrub', { timeout: 12000 });
    expect(await places()).toEqual(before);
  });
});
