import type { Page, Route } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { expect, test } from "./helpers/test";
import { box, currentIndex, currentSlide, slideAt } from "./helpers/feed";

/**
 * E2E: what's said about a video that isn't playing, with real players and streams that are held up or fail.
 *
 * @see docs/video-player.md § "Loading feedback"
 */

const feedback = (page: Page) => currentSlide(page).getByTestId("LoadingFeedback");
const button = (page: Page, name: string) => feedback(page).getByRole("button", { name });

/** Handle requests for the streams of one slide's scene */
async function routeStreams(page: Page, index: number, handler: (route: Route) => unknown) {
  const sceneId = await slideAt(page, index).getAttribute("data-scene-id");
  await page.route(new RegExp(`/scene/${sceneId}/stream`), handler);
  return () => page.unroute(new RegExp(`/scene/${sceneId}/stream`));
}

const isPlaying = (page: Page, index: number) =>
  slideAt(page, index)
    .locator("video")
    .first()
    .evaluate((video: HTMLVideoElement) => !video.paused && video.currentTime > 0.2);

/** Load the feed with every scene's streams handled this way from the start */
async function bootWith(page: Page, handler: (route: Route) => unknown) {
  await page.route(/\/scene\/[^/]+\/stream/, handler);
  await page.goto("/");
}

test.beforeEach(({ request }) => setTvConfig(request, { autoPlay: true }));
test.afterEach(({ request }) => setTvConfig(request, null));

test("says a video's still loading, then offers to skip it", async ({ page }) => {
  // Never answered
  await bootWith(page, () => {});
  await expect(feedback(page)).toHaveText("This video is still loading…", { timeout: 15_000 });
  await expect(button(page, "Skip")).toBeInViewport();
  await expect(feedback(page).getByText("This video is still loading…")).toHaveCSS("opacity", "1");
  const [shown, slide] = [await box(feedback(page)), await box(currentSlide(page))];
  expect(shown.x + shown.width / 2).toBeCloseTo(slide.x + slide.width / 2, 0);
  await button(page, "Skip").click();
  await expect.poll(() => currentIndex(page)).toBe(1);
});

test("says nothing about a video that plays, or one that starts playing", async ({ page }) => {
  const held: Route[] = [];
  let hold = true;
  await bootWith(page, (route) => (hold ? held.push(route) : route.continue()));
  await expect(feedback(page)).toBeVisible({ timeout: 15_000 });
  hold = false;
  await Promise.all(held.map((route) => route.continue()));
  await expect.poll(() => isPlaying(page, 0)).toBe(true);
  await expect(feedback(page)).toHaveCount(0);
});

test("says a file's missing once no stream will play, and nothing until then", async ({ page }) => {
  // A slow device, where a stream can fail before it says it's starting to load
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await bootWith(page, (route) => route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" } }));
  await expect(feedback(page)).toContainText("Stash can't find this video's file", { timeout: 30_000 });
  await expect(page.locator(".vjs-error-display:visible")).toHaveCount(0);
});

test("says Stash can't be reached, and tries again", async ({ page }) => {
  let down = true;
  await bootWith(page, (route) => (down ? route.abort("connectionrefused") : route.continue()));
  await expect(feedback(page)).toContainText("Can't reach Stash", { timeout: 15_000 });
  down = false;
  await button(page, "Try again").click();
  await expect.poll(() => isPlaying(page, 0)).toBe(true);
  await expect(feedback(page)).toHaveCount(0);
});

test("plays another stream when the next slide's first one fails just after it's gone to", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => isPlaying(page, 0)).toBe(true);
  // The slide after next, which hasn't loaded anything yet
  const held: Route[] = [];
  await routeStreams(page, 2, (route) =>
    new URL(route.request().url()).pathname.endsWith("/stream") ? held.push(route) : route.continue(),
  );
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => currentIndex(page)).toBe(1);
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => currentIndex(page)).toBe(2);
  await page.waitForTimeout(500);
  await Promise.all(held.map((route) => route.fulfill({ status: 404 })));
  await expect.poll(() => isPlaying(page, 2)).toBe(true);
});
