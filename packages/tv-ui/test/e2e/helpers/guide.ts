import { type Locator, type Page } from '@playwright/test';
import { expect } from './test';
import { currentSlide } from './feed';
import { videoState } from './gestures';
import { setTvConfig } from './stash';

/** Helpers for tests of the guide. @see docs/guide.md */

export const guide = (page: Page) => page.getByTestId('GuideOverlay');
export const fingertip = (page: Page) => page.getByTestId('GuideOverlay--fingertip');
/** How to use the jump and skim lists, over the app, and the keys in it lit up as they're held */
export const quickSeekKeys = (page: Page) => page.getByTestId('GuideOverlay--quick-seek-keys');
export const litKeys = (page: Page) => quickSeekKeys(page).locator('.lit');
/** What a line of it says, by its number */
export const quickSeekLine = (page: Page, line: number) => quickSeekKeys(page).locator('p').nth(line)
  .evaluate(element => element instanceof HTMLElement ? element.innerText.replace(/\s+/g, ' ').trim() : '');
/** The heading of the note shown, where they're shown one at a time */
export const shownNote = (page: Page) => guide(page).locator('.one-note h2');
/** The headings of the notes shown around the app, where they're all shown */
export const shownNotes = (page: Page) => guide(page).locator('.note.shown h2');
export const guideButton = (page: Page, name: string) => guide(page).getByRole('button', { name, exact: true });

/** Load the feed with the guide open, as on the first visit, and the video paused at its start */
export async function bootGuide(page: Page, request: Parameters<typeof setTvConfig>[0], config: Record<string, unknown> = {}) {
  // (Even with autoplay on, nothing plays until the guide's closed, so there's no playback to wait for)
  await setTvConfig(request, { showGuideOverlay: true, autoPlay: false, ...config });
  await page.goto('/');
  await expect(guide(page)).toBeVisible();
  await expect.poll(() => videoState(currentSlide(page)).then(video => video.readyState)).toBeGreaterThanOrEqual(1);
}

/** Go to a page of the guide by its tab, or with the tabs collapsed, from the menu */
export async function goToGuidePage(page: Page, name: string) {
  const picker = guide(page).getByRole('button', { name: 'Choose a page of the guide' });
  if (await picker.count()) {
    await picker.click();
    await guide(page).locator('.title-picker-item', { hasText: name }).click();
  } else {
    await guide(page).locator('.screen-tab', { hasText: name }).click();
  }
}

/** Go to a step of a page that has more than one */
export const goToGuideStep = (page: Page, name: string) => guide(page).locator('.step-tab', { hasText: name }).click();

/** Go on with the arrow to the note with this heading */
export async function goToNote(page: Page, title: string) {
  while ((await shownNote(page).textContent()) !== title) await guideButton(page, 'Next note').click();
}

/** Where something is as the app's laid out, in its own coordinates, whatever scale it's shown at */
export const layoutBox = (locator: Locator) => locator.evaluate((element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
});

/** Where the outline over what the note's about is, compared to that element, both as they are on the screen */
export async function expectOutlined(page: Page, target: Locator) {
  await expect(async () => {
    const ring = await guide(page).locator('.ring rect:not(.halo)').first().boundingBox();
    const box = await target.boundingBox();
    if (!ring || !box) throw new Error('Not shown');
    expect(Math.abs(ring.x + ring.width / 2 - box.x - box.width / 2)).toBeLessThan(4);
    expect(Math.abs(ring.y + ring.height / 2 - box.y - box.height / 2)).toBeLessThan(4);
  }).toPass({ timeout: 5000 });
}

export const holdList = (page: Page) => currentSlide(page).locator('.HoldList');
export const jumpList = (page: Page) => currentSlide(page).locator('.JumpList');
export const timelinePanel = (page: Page) => currentSlide(page).locator('.timeline-frames-panel');
