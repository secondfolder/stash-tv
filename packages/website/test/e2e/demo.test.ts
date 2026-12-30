import { expect, test, type Page } from "@playwright/test";
// By path rather than as "tv-ui": Playwright only compiles TypeScript outside node_modules
import { currentSlide, infoPanel } from "../../../tv-ui/test/e2e/helpers/feed";

/**
 * The demo, as a visitor finds it: the app running on the in-page mock, its videos served by the site.
 *
 * @see docs/website.md § "How the demo works"
 */

/** Console errors that aren't the demo's doing */
const EXPECTED_CONSOLE_ERRORS = [
  // Headless Chromium refuses the screen wake lock videos ask for
  /Failed to obtain Screen Wake Lock/,
];

async function openDemo(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !EXPECTED_CONSOLE_ERRORS.some((expected) => expected.test(message.text()))) {
      errors.push(message.text());
    }
  });
  await page.goto("/demo/");
  await page.getByRole("button", { name: "Close the guide" }).click();
  return errors;
}

/** Open the Help settings, where the demo says what it is and can be reset */
async function openHelpSettings(page: Page) {
  await page.getByRole("button", { name: "Show Settings" }).first().click();
  await page.locator(".title-picker-toggle").click();
  await page.locator(".title-picker-list").getByRole("button", { name: "Help / Info", exact: true }).click();
}

/** Ask the in-page mock for scene-1's rating */
function sceneOneRating(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch("/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: 'query { findScene(id: "scene-1") { rating100 } }' }),
    });
    return (await response.json()).data.findScene.rating100;
  });
}

async function currentVideo(page: Page) {
  return currentSlide(page)
    .locator("video")
    .first()
    .evaluate((video: HTMLVideoElement) => ({
      paused: video.paused,
      currentTime: video.currentTime,
      src: video.currentSrc,
    }));
}

test("sends visitors from / to the demo", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/demo\/$/);
});

test("plays the library's videos, from the site, without errors", async ({ page }) => {
  const errors = await openDemo(page);
  await expect.poll(async () => (await currentVideo(page)).currentTime, { timeout: 15_000 }).toBeGreaterThan(0.5);
  expect((await currentVideo(page)).src).toMatch(/\/scene\/scene-\d+\/stream/);

  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await currentVideo(page)).currentTime, { timeout: 15_000 }).toBeGreaterThan(0.5);
  expect(errors).toEqual([]);
});

test("seeks, the site answering ranges of a video", async ({ page, request }) => {
  const response = await request.get("/scene/scene-1/stream", { headers: { range: "bytes=1000-1999" } });
  expect(response.status()).toBe(206);
  expect((await response.body()).length).toBe(1000);

  await openDemo(page);
  await expect.poll(async () => (await currentVideo(page)).currentTime, { timeout: 15_000 }).toBeGreaterThan(0.2);
  await currentSlide(page)
    .locator("video")
    .first()
    .evaluate((video: HTMLVideoElement) => {
      video.currentTime = video.duration - 5;
      return new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true }));
    });
  await expect.poll(async () => (await currentVideo(page)).paused).toBe(false);
});

test("credits each clip's film in its scene's info", async ({ page }) => {
  await openDemo(page);
  await currentSlide(page).getByRole("button", { name: "Show scene info" }).click();
  const info = infoPanel(page);
  await expect(info).toContainText(/Clip from .+ \(\d{4}\) by .+, under CC BY/);
  await expect(info.locator('a[href^="https://commons.wikimedia.org/"]')).toBeVisible();
  await expect(info.locator('a[href^="https://creativecommons.org/licenses/"]')).toBeVisible();
});

test("keeps a visitor's changes, until they reset the demo", async ({ page }) => {
  await openDemo(page);
  const original = await sceneOneRating(page);
  // A change to the library: the mock's store is saved in the visitor's browser
  await page.evaluate(async () => {
    await fetch("/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: 'mutation { sceneUpdate(input: { id: "scene-1", rating100: 20 }) { id } }' }),
    });
  });
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("stash-tv-demo-store:"))))
    .toBe(true);

  await page.reload();
  await expect.poll(() => sceneOneRating(page)).toBe(20);

  await openHelpSettings(page);
  await expect(page.getByText("This is a demo of Stash TV")).toBeVisible();
  await page.getByRole("button", { name: "Reset Demo" }).click();
  // Back as on a first visit: the guide's shown again, and the library's as it was
  await page.getByRole("button", { name: "Close the guide" }).click();
  expect(await sceneOneRating(page)).toBe(original);
});

test("lists every film on the credits page", async ({ page }) => {
  await page.goto("/credits/");
  await expect(page.locator("li")).toHaveCount(7);
  await expect(page.getByRole("link", { name: "Big Buck Bunny" })).toBeVisible();
});

test("says what Stash would have shown for a link into Stash", async ({ page }) => {
  await page.goto(`/in-stash/?path=${encodeURIComponent("/scenes/scene-1")}`);
  await expect(page.getByText("/scenes/scene-1")).toBeVisible();
});
