import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { bootFeed } from "./helpers/gestures";
import { currentSlide } from "./helpers/feed";
import { expect, test } from "./helpers/test";

/**
 * E2E: the fullscreen button follows the browser's actual state, which jsdom has none of.
 *
 * @see docs/state-and-config.md § "Fullscreen"
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

const button = (page: Page, name: "Open fullscreen" | "Close fullscreen") =>
  currentSlide(page).getByRole("button", { name, exact: true });
const isFullscreen = (page: Page) => page.evaluate(() => !!document.fullscreenElement);

const config = { actionButtonStackConfig: [{ id: "1", type: "button", buttonType: "fullscreen", pinned: true }] };

test("the fullscreen button is inactive after the browser leaves fullscreen, and enters it again", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, config);

  await button(page, "Open fullscreen").click();
  await expect(button(page, "Close fullscreen")).toBeVisible();
  expect(await isFullscreen(page)).toBe(true);

  // Without the app's doing, as Esc does: the browser itself handles that key, so Playwright's never reaches it
  await page.evaluate(() => document.exitFullscreen());
  await expect(button(page, "Open fullscreen")).toBeVisible();

  await button(page, "Open fullscreen").click();
  await expect(button(page, "Close fullscreen")).toBeVisible();
  expect(await isFullscreen(page)).toBe(true);
});

test("the shortcut and the button toggle the same fullscreen", async ({ page, request }) => {
  await bootFeed(page, request, config);

  await page.keyboard.press("f");
  await expect(button(page, "Close fullscreen")).toBeVisible();
  expect(await isFullscreen(page)).toBe(true);

  await button(page, "Close fullscreen").click();
  await expect(button(page, "Open fullscreen")).toBeVisible();
  expect(await isFullscreen(page)).toBe(false);
});
