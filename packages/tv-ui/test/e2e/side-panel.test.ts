import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { bootFeed, changeSlideWithKeyboard } from "./helpers/gestures";
import { expect, test } from "./helpers/test";
import { box, currentSlide, slideAt } from "./helpers/feed";
import { stoppedMoving } from "./helpers/layout";

/**
 * E2E: an action button's side panel opens beside its button. Popper positions it against the slide, and that needs
 * real layout, so it's checked here.
 *
 * @see docs/action-buttons.md § "Side panels"
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

/** Open the current slide's side panel, returning where it opened relative to its button */
async function openPanel(page: Page) {
  const button = currentSlide(page).getByRole("button", { name: "Add/edit scene marker" });
  await button.click();
  const panel = page.locator(".PopoverPanel");
  await expect(panel.locator(".action-button-create-marker")).toBeVisible();
  await stoppedMoving(panel);
  const buttonBox = await box(button);
  const panelBox = await box(panel);
  return { right: panelBox.x + panelBox.width - buttonBox.x, bottom: panelBox.y + panelBox.height - buttonBox.y };
}

test("opens in the same place on a slide scrolled to after the window was resized", async ({ page, request }) => {
  await bootFeed(page, request, {
    actionButtonStackConfig: [
      {
        id: "create-marker",
        type: "button",
        buttonType: "create-marker",
        iconId: "add-marker",
        markerDefaults: null,
        pinned: true,
      },
    ],
  });
  const onFirstSlide = await openPanel(page);
  await page.mouse.click(5, 5); // Outside it, closing it
  await expect(page.locator(".PopoverPanel")).toHaveCount(0);

  // A resize while the next slide is below the screen: its panel's room was once measured then, from where the slide
  // was, which squashed the panel up to the top of the slide (as dragging the scrollbar did, whose appearing resizes
  // the window)
  const nextVideo = slideAt(page, 1).locator("video").first();
  await expect.poll(() => nextVideo.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: width - 100, height });
  await changeSlideWithKeyboard(page, "next");

  // Its contents vary with the scene, so only where it reaches to, give or take subpixel rounding
  const onNextSlide = await openPanel(page);
  expect(Math.abs(onNextSlide.right - onFirstSlide.right)).toBeLessThan(2);
  expect(Math.abs(onNextSlide.bottom - onFirstSlide.bottom)).toBeLessThan(2);
});
