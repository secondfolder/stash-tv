import { type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { graphql, setTvConfig } from './helpers/stash';
import { bootFeed, waitForPlayback } from './helpers/gestures';
import { expect, test as baseTest } from './helpers/test';
import { MOCK_STASH_TENANT_COOKIE, MOCK_STASH_TENANT_HEADER } from 'mock-stash/src/tenant';
import { currentSlide, slideAt } from './helpers/feed';

/**
 * E2E: deleting the current scene moves on to the next one in the feed, which plays, and the feed carries on loading
 * and showing the rest in order.
 *
 * @see docs/media-loading.md § "Data flow"
 */

const sceneIds = (request: APIRequestContext) =>
  graphql(request, '{ findScenes(filter: { sort: "date", direction: DESC, per_page: -1 }) { scenes { id } } }')
    .then((data) => (data.findScenes.scenes as { id: string }[]).map((scene) => scene.id));

/**
 * Each test has a mock-stash tenant of its own, as deleting scenes can't be undone. So does each retry of a test, which
 * would otherwise start with the scenes its failed attempt deleted already gone (`testId` is the same for every retry).
 */
const tenantFor = (testInfo: TestInfo) => `e2e-delete-${testInfo.testId}-retry-${testInfo.retry}`;

const test = baseTest.extend({
  context: async ({ context, baseURL }, use, testInfo) => {
    const { hostname } = new URL(baseURL ?? 'http://127.0.0.1');
    await context.addCookies([{ name: MOCK_STASH_TENANT_COOKIE, value: tenantFor(testInfo), domain: hostname, path: '/' }]);
    await use(context);
  },
  request: async ({ playwright, baseURL }, use, testInfo) => {
    const request = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { [MOCK_STASH_TENANT_HEADER]: tenantFor(testInfo) },
    });
    await use(request);
    await request.dispose();
  },
});

const currentSceneId = (page: Page) => currentSlide(page).getAttribute('data-scene-id');

/** Delete the current scene with the keyboard: `d`, then Enter on the confirmation */
async function deleteCurrentWithKeyboard(page: Page) {
  const sceneId = await currentSceneId(page);
  await page.keyboard.press('d');
  // The dialog focuses its Delete button a frame or more after it renders: Enter before then confirms nothing
  await expect(page.locator('.ModalComponent .btn-danger')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator(`[data-scene-id="${sceneId}"]`)).toHaveCount(0);
  return sceneId;
}

/** Move to the next slide with the keyboard */
async function next(page: Page) {
  const index = Number(await currentSlide(page).getAttribute('data-index'));
  await page.keyboard.press('ArrowDown');
  await expect(slideAt(page, index + 1)).toHaveAttribute('data-current-video', 'true');
}

/** Wait for the current slide to be the scene, playing */
async function expectCurrentScene(page: Page, sceneId: string) {
  await expect(currentSlide(page)).toHaveAttribute('data-scene-id', sceneId);
  await waitForPlayback(page);
}

// Pages of 5 are the default; 2 puts the page boundaries among the deletes
for (const pageSize of [2, 5]) {
  test.describe(`with pages of ${pageSize}`, () => {
    // Stash's delete evicts fields the other scenes share, so those loaded but not rendered yet showed nothing
    // @see docs/media-loading.md § "Live item data"
    test('plays the next scene after each delete, until one is left', async ({ page, request }) => {
      await bootFeed(page, request, { pageSize });
      const order = await sceneIds(request);
      for (let i = 0; i < order.length - 1; i++) {
        expect(await deleteCurrentWithKeyboard(page)).toBe(order[i]);
        await expectCurrentScene(page, order[i + 1]);
      }
    });

    for (const startAt of [0, 2, 4]) {
      test(`after deleting the scene at ${startAt}, the rest follow in order`, async ({ page, request }) => {
        await bootFeed(page, request, { pageSize });
        const order = await sceneIds(request);
        for (let i = 0; i < startAt; i++) await next(page);
        await expectCurrentScene(page, order[startAt]);
        await deleteCurrentWithKeyboard(page);
        const remaining = order.filter((id) => id !== order[startAt]);
        await expectCurrentScene(page, remaining[startAt]);
        for (let i = startAt + 1; i < remaining.length; i++) {
          await next(page);
          await expectCurrentScene(page, remaining[i]);
        }
      });
    }
  });
}
