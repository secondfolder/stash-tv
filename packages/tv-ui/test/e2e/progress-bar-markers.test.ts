import type { APIRequestContext, Page } from '@playwright/test';
import { graphql, setTvConfig } from './helpers/stash';
import { bootFeed, pauseCurrentVideo } from './helpers/gestures';
import { box, currentSlide } from './helpers/feed';
import { expect, test } from './helpers/test';

/**
 * E2E: how a scene's markers show over its progress bar, by our subclass of Stash's markers plugin and its styles.
 *
 * @see docs/video-player.md § "Markers on the progress bar"
 */

/** The first slide (the newest scene), 12s long */
const firstSceneId = 'scene-7';

/** Markers with an end, with the layer Stash puts each on: the longest that don't overlap at the bottom */
const ranges = [
  { title: 'Long', seconds: 2, end_seconds: 8, layer: 0 },
  { title: 'After', seconds: 9, end_seconds: 11, layer: 0 },
  { title: 'Early', seconds: 3, end_seconds: 5, layer: 1 },
  { title: 'Late', seconds: 6, end_seconds: 7.5, layer: 1 },
  { title: 'Inner', seconds: 3.5, end_seconds: 4.5, layer: 2 },
];

const dot = { title: 'Dot', seconds: 1, end_seconds: null };

let markerIds: string[] = [];

async function createMarkers(request: APIRequestContext) {
  for (const { title, seconds, end_seconds } of [...ranges, dot]) {
    const data = await graphql(
      request,
      `mutation ($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }`,
      { input: { title, seconds, end_seconds, scene_id: firstSceneId, primary_tag_id: 'tag-alpha' } }
    );
    markerIds.push(data.sceneMarkerCreate.id);
  }
}

const rangeElements = (page: Page) => currentSlide(page).locator('.vjs-marker-range');

test.beforeEach(async ({ page, request }) => {
  await createMarkers(request);
  await bootFeed(page, request);
  await pauseCurrentVideo(page);
  await expect(rangeElements(page)).toHaveCount(ranges.length);
});

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
  for (const id of markerIds) await graphql(request, `mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }`, { id });
  markerIds = [];
});

/** Move the mouse to `seconds` along the progress bar, `above` px above its middle */
async function hoverAt(page: Page, seconds: number, above = 0) {
  const bar = await box(currentSlide(page).locator('.vjs-progress-holder'));
  await page.mouse.move(bar.x + (bar.width * seconds) / 12, bar.y + bar.height / 2 - above);
}

const range = (page: Page, title: string) => rangeElements(page).nth(ranges.findIndex((range) => range.title === title));
const tooltip = (page: Page) => currentSlide(page).locator('.vjs-marker-tooltip');

test('are hidden until the progress bar is hovered over', async ({ page }) => {
  await page.mouse.move(5, 5);
  for (const { title } of ranges) await expect(range(page, title)).toHaveCSS('opacity', '0');
  await expect(currentSlide(page).locator('.vjs-marker')).toHaveCSS('opacity', '0');

  await hoverAt(page, 11.7);
  for (const { title } of ranges) await expect(range(page, title)).toHaveCSS('opacity', '1');
  await expect(currentSlide(page).locator('.vjs-marker')).toHaveCSS('opacity', '1');
});

test('with an end are stacked in layers where they overlap', async ({ page }) => {
  await hoverAt(page, 11.7);
  await expect(async () => {
    const bottom = await box(range(page, 'Long'));
    for (const { title, layer } of ranges) {
      expect((await box(range(page, title))).y, title).toBeCloseTo(bottom.y - layer * 9, 0);
    }
  }).toPass({ timeout: 5_000 }); // They slide into place
});

test("stay shown, each naming itself, as the mouse moves up through them from the progress bar", async ({ page }) => {
  await hoverAt(page, 4);
  await expect(range(page, 'Inner')).toHaveCSS('opacity', '1');
  const bar = await box(currentSlide(page).locator('.vjs-progress-holder'));
  const barMiddle = bar.y + bar.height / 2;

  // All three are above this part of the bar. Stop on each, passing through the gaps between them
  let above = 0;
  for (const title of ['Long', 'Early', 'Inner']) {
    const { y, height } = await box(range(page, title));
    const target = barMiddle - (y + height / 2);
    for (; above < target; above++) await hoverAt(page, 4, above);
    await hoverAt(page, 4, target);
    await expect(tooltip(page)).toHaveText(title);
    await expect(tooltip(page)).toBeVisible();
    await expect(range(page, title)).toHaveCSS('opacity', '1');
  }
});
