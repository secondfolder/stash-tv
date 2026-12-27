import { type Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { seekCurrentVideo, videoState } from './helpers/gestures';
import { box, currentSlide } from './helpers/feed';
import { bootGuide, expectOutlined, fingertip, goToGuidePage, goToNote, guide, guideButton, holdList, shownNote, timelinePanel } from './helpers/guide';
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

test('holding the video: opens the list, slides to a speed and lets go, without playing', async ({ page }) => {
  await goToNote(page, 'Slide to a speed');
  await expect(holdList(page).locator('.option.selected')).toContainText('2x', { timeout: 8000 });
  await expect(fingertip(page)).toHaveClass(/pressed/);
  await expect(guide(page).locator('.ring')).toHaveCount(1);
  expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, playbackRate: 1 });
  await expect(holdList(page)).toHaveCount(0, { timeout: 8000 });
  expect(await currentTime(page)).toBeCloseTo(START, 1);
  // It stays on its note, and shows it again
  await expect(shownNote(page)).toHaveText('Slide to a speed');
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
});

test('jumping: lets go on a skip button, leaving the jumps', async ({ page }) => {
  await goToNote(page, 'Jump instead');
  await expect(holdList(page)).toHaveClass(/jumps/, { timeout: 8000 });
  await expect(holdList(page)).toHaveCount(0, { timeout: 8000 });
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

test('closing the guide part way through puts the app back', async ({ page }) => {
  await goToNote(page, 'Drag up for frames');
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await expect(guide(page)).toHaveCount(0);
  await expect(timelinePanel(page)).toHaveCount(0);
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test('trying the gesture stops it until it’s asked for again', async ({ page }) => {
  await goToNote(page, 'Slide to a speed');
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

  await guideButton(page, 'Show me').click();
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
  await goToNote(page, 'Slide to a speed');
  await expect(holdList(page).locator('.option.selected')).toContainText('2x', { timeout: 8000 });
  await page.waitForTimeout(3500);
  await expect(holdList(page).locator('.option.selected')).toContainText('2x');
});

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('with all the notes beside the app, shows each in turn', async ({ page }) => {
    await goToGuidePage(page, 'Gestures');
    const shown = guide(page).locator('.demonstrated h2');
    for (const title of ['Slide to a speed', 'Lean left to rewind', 'Jump instead']) await expect(shown).toHaveText(title, { timeout: 12000 });
    // They stay where they are as what they point at comes and goes
    const places = () => guide(page).locator('.note').evaluateAll(notes => notes.map(note => note.getAttribute('style')));
    const before = await places();
    await expect(holdList(page)).toBeVisible({ timeout: 8000 });
    expect(await places()).toEqual(before);
  });
});
