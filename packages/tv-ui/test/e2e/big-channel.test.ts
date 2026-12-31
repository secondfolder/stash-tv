import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { box, currentIndex, currentSlide } from "./helpers/feed";
import { bootFeed, expectCurrentSlide } from "./helpers/gestures";
import { setTvConfig } from "./helpers/stash";

/**
 * A channel far bigger than the part of it that's laid out at once: anywhere in it can be got to, and scrolling
 * carries on past the edge of that part without a jump.
 *
 * @see docs/media-loading.md § "The feed's window"
 */

const SCENES = 5000;
const PAGE_SIZE = 4;

/** Have Stash answer as if it had `SCENES` scenes: the fixtures' eight over and over, each with an id of its own */
async function makeChannelBig(page: Page) {
  await page.route("**/graphql", async (route) => {
    const body = route.request().postDataJSON();
    const filter = body?.variables?.filter;
    if (body?.operationName !== "FindFullScenesForTv" || !filter?.page) return route.fallback();
    const { page: pageNumber } = filter;
    filter.page = ((pageNumber - 1) % (8 / filter.per_page)) + 1;
    const response = await route.fetch({ postData: body });
    const json = await response.json();
    json.data.findScenes.count = SCENES;
    for (const scene of json.data.findScenes.scenes) scene.id = `${scene.id}-page-${pageNumber}`;
    await route.fulfill({ response, json });
  });
}

test.beforeEach(async ({ page, request }) => {
  await makeChannelBig(page);
  await bootFeed(page, request, { pageSize: PAGE_SIZE });
});
test.afterEach(async ({ request }) => setTvConfig(request, null));

/** The current slide fills the screen, rather than being left part way by a move of what's laid out */
async function expectSlideInPlace(page: Page) {
  await expect.poll(async () => Math.abs((await box(currentSlide(page))).y)).toBeLessThan(2);
}

test("goes to either end and plays the video there", async ({ page }) => {
  await page.keyboard.press("End");
  await expectCurrentSlide(page, SCENES - 1);
  await expectSlideInPlace(page);

  await page.keyboard.press("Home");
  await expectCurrentSlide(page, 0);
  await expectSlideInPlace(page);
});

test("the feed's handle covers the whole channel", async ({ page }) => {
  const handle = page.getByTestId("FeedOverview--handle");
  const { x, y, width, height } = await box(handle);
  await page.mouse.move(x + width / 2, y + height / 2);
  await expect(handle).toHaveCSS("opacity", "1");
  await page.mouse.down();
  await page.mouse.move(x + width / 2, page.viewportSize()!.height / 2, { steps: 12 });
  await page.mouse.up();

  await expect.poll(() => currentIndex(page)).toBeGreaterThan(SCENES * 0.4);
  const index = await currentIndex(page);
  expect(index).toBeLessThan(SCENES * 0.6);
  await expectCurrentSlide(page, index);
  await expectSlideInPlace(page);
});

for (const { way, key, step, startKey, start } of [
  { way: "down", key: "ArrowDown", step: 1, startKey: "Home", start: 0 },
  { way: "up", key: "ArrowUp", step: -1, startKey: "End", start: SCENES - 1 },
]) {
  test(`moves ${way} past the edge of what's laid out, one video at a time`, async ({ page }) => {
    // So many presses take minutes on a busy machine
    test.setTimeout(240_000);
    await page.keyboard.press(startKey);
    await expectCurrentSlide(page, start);

    // 200 are laid out from the end of the channel, which move along once the current one's within 50 of the edge
    const moves = 156;
    for (let moved = 1; moved <= moves; moved++) {
      await page.keyboard.press(key);
      // The page can go without the CPU for over 5s there. Waiting longer can't hide a lost press, which stays lost
      await expect
        .poll(() => currentIndex(page), { intervals: [10, 20, 50], timeout: 30_000 })
        .toBe(start + step * moved);
    }

    await expectCurrentSlide(page, start + step * moves);
    await expectSlideInPlace(page);
  });
}
