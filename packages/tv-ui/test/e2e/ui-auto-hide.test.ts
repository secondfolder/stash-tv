import type { Locator, Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import {
  bootFeed,
  expectCurrentSlide,
  pauseCurrentVideo,
  seekCurrentVideo,
  touchPointer,
  videoState,
} from "./helpers/gestures";
import { box, currentIndex, currentSlide, slideAt } from "./helpers/feed";
import { sectionPickerToggle } from "./helpers/settings";
import { expect, test } from "./helpers/test";

/**
 * E2E: the UI fades out, taking the cursor with it, once the user has been idle, and comes back when the mouse moves or
 * the screen's touched. Whether it's actually hidden, what the cursor is and what a touch lands on are down to CSS, which
 * jsdom tests don't load.
 *
 * @see docs/state-and-config.md § "UI visibility & auto-hide"
 */

const DELAY_SECONDS = 1;
/** How long the UI can take to be hidden: the delay, then a fade out */
const HIDDEN_TIMEOUT = DELAY_SECONDS * 1000 + 3000;

test.afterEach(async ({ request }) => setTvConfig(request, null));

/** The element that fades, rather than the button in it */
const settingsButton = (page: Page) => currentSlide(page).locator(".ActionButton.settings");

/** Auto-hidden UI is transparent, but still there to catch a press (see the docs) */
const expectFadedOut = (locator: Locator) => expect(locator).toHaveCSS("opacity", "0", { timeout: HIDDEN_TIMEOUT });
const expectShown = (locator: Locator) => expect(locator).toHaveCSS("opacity", "1");

/** The cursor shown over the middle of the current slide's video */
const cursorOverVideo = (page: Page) =>
  currentSlide(page)
    .locator("video")
    .first()
    .evaluate((video) => getComputedStyle(video).cursor);

/** How long the settings button's fade (its opacity transition) takes, in seconds */
const fadeDuration = (page: Page) =>
  settingsButton(page).evaluate((button) => {
    const { transitionProperty, transitionDuration } = getComputedStyle(button);
    const durations = transitionDuration.split(", ");
    return parseFloat(durations[transitionProperty.split(", ").indexOf("opacity")] ?? durations[0]);
  });

async function moveMouseOverVideo(page: Page, offset = 0) {
  const video = await box(currentSlide(page).locator("video").first());
  await page.mouse.move(video.x + video.width / 2 + offset, video.y + video.height / 2);
}

test("the UI and cursor fade out once the mouse is idle, and come back when it moves", async ({ page, request }) => {
  await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });

  await moveMouseOverVideo(page);
  await expectShown(settingsButton(page));

  await expectFadedOut(settingsButton(page));
  expect(await cursorOverVideo(page)).toBe("none");
  // The button to hide the UI is only dimmed, so it can still be found
  await expect(currentSlide(page).getByRole("button", { name: "Hide UI" })).toBeVisible();

  await moveMouseOverVideo(page, 10);
  await expectShown(settingsButton(page));
  expect(await cursorOverVideo(page)).not.toBe("none");
});

test("the next slide's UI starts shown rather than fading in, then hides once the mouse is idle", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });
  await moveMouseOverVideo(page);
  await expectFadedOut(settingsButton(page));
  const index = await currentIndex(page);
  const nextSlide = slideAt(page, index + 1);
  // Record the next slide's settings button's opacity on every frame from when the slide becomes current
  await page.evaluate((nextIndex) => {
    const opacities: number[] = [];
    (window as unknown as { nextSlideOpacities: number[] }).nextSlideOpacities = opacities;
    const record = () => {
      const slide = document.querySelector(`[data-testid="MediaSlide--container"][data-index="${nextIndex}"]`);
      const button = slide?.querySelector(".settings");
      if (slide?.getAttribute("data-current-video") === "true" && button)
        opacities.push(Number(getComputedStyle(button).opacity));
      if (opacities.length < 10) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  }, index + 1);

  // Ending the video moves the feed on without any interaction
  await seekCurrentVideo(page, -0.3);
  await expectCurrentSlide(page, index + 1);

  const opacities = await page.evaluate(
    () => (window as unknown as { nextSlideOpacities: number[] }).nextSlideOpacities,
  );
  expect(opacities.length).toBeGreaterThan(0);
  expect(opacities.every((opacity) => opacity === 1)).toBe(true);
  await expectFadedOut(nextSlide.locator(".ActionButton.settings"));
});

test("the UI fades out more slowly when the mouse goes idle than when the user hides it", async ({ page, request }) => {
  await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });

  await moveMouseOverVideo(page);
  await expectFadedOut(settingsButton(page));
  const idleFade = await fadeDuration(page);

  await moveMouseOverVideo(page, 10);
  await currentSlide(page).getByRole("button", { name: "Hide UI" }).click();
  await expect(settingsButton(page)).toBeHidden();
  const hideFade = await fadeDuration(page);

  // Quicker than the usual 1s, as the delay is short
  expect(idleFade).toBe(0.3);
  expect(hideFade).toBeLessThan(idleFade);
});

test("an open folder fades out with the rest of the UI", async ({ page, request }) => {
  await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });
  // The default action buttons have folders
  await currentSlide(page).getByRole("button", { name: "Open folder" }).first().click();
  const folder = page.locator(".folder-contents-popover");
  await expect(folder).toBeVisible();

  // Record the open folder's opacity on every frame until it's hidden. It's in a portal outside the slide, so it
  // doesn't get the slide's fade for free
  const opacities = folder.evaluate(
    (element, timeout) =>
      new Promise<number[]>((resolve) => {
        const recorded: number[] = [];
        const start = performance.now();
        const record = () => {
          const { opacity, visibility } = getComputedStyle(element);
          recorded.push(Number(opacity));
          if (visibility === "hidden" || performance.now() - start > timeout) resolve(recorded);
          else requestAnimationFrame(record);
        };
        requestAnimationFrame(record);
      }),
    HIDDEN_TIMEOUT,
  );
  await moveMouseOverVideo(page);

  expect(
    (await opacities).some((opacity) => opacity > 0 && opacity < 1),
    "folder seen part way faded",
  ).toBe(true);
  await expect(folder).toBeHidden();
});

test("the UI stays while the mouse rests over a control", async ({ page, request }) => {
  await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });

  await settingsButton(page).hover();
  await page.waitForTimeout(DELAY_SECONDS * 1000 + 1000);

  await expectShown(settingsButton(page));
});

test("the UI stays while the video is paused", async ({ page, request }) => {
  await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });
  await pauseCurrentVideo(page);

  await moveMouseOverVideo(page);
  await page.waitForTimeout(DELAY_SECONDS * 1000 + 1000);

  await expectShown(settingsButton(page));
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 400, height: 700 } });

  const controlBar = (page: Page) => currentSlide(page).locator(".vjs-control-bar");
  const paused = async (page: Page) => (await videoState(currentSlide(page))).paused;
  const time = async (page: Page) => (await videoState(currentSlide(page))).currentTime;
  const middleOf = async (locator: Locator) => {
    const { x, y, width, height } = await box(locator);
    return { x: x + width / 2, y: y + height / 2 };
  };

  /** Hide the UI by touching the screen, then leaving it: a nudge too short to go to another slide */
  async function nudge(page: Page) {
    const pointer = touchPointer(page);
    const { x, y } = await middleOf(currentSlide(page).locator("video").first());
    await pointer.down({ x, y });
    await pointer.moveTo({ x, y: y - 40 }, { steps: 4 });
    // Stopped before it's lifted, or it'd be a flick to the next slide
    await page.waitForTimeout(200);
    await pointer.up();
  }

  test("the UI and progress bar fade out, and a nudge brings them back without pausing", async ({ page, request }) => {
    await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });
    const index = await currentIndex(page);

    await nudge(page);
    await expectFadedOut(settingsButton(page));
    await expectFadedOut(controlBar(page));

    await nudge(page);
    await expectShown(settingsButton(page));
    await expectShown(controlBar(page));
    expect(await paused(page)).toBe(false);
    expect(await currentIndex(page)).toBe(index);
  });

  test("a tap where a hidden button is only brings the UI back", async ({ page, request }) => {
    await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });
    await nudge(page);
    await expectFadedOut(settingsButton(page));
    const { x, y } = await middleOf(settingsButton(page));

    await page.touchscreen.tap(x, y);
    await expectShown(settingsButton(page));
    await page.waitForTimeout(400);
    expect(await paused(page)).toBe(false);
    await expect(sectionPickerToggle(page)).not.toBeInViewport();

    // Shown, it works as usual
    await page.touchscreen.tap(x, y);
    await expect(sectionPickerToggle(page)).toBeInViewport();
  });

  test("on the hidden progress bar, a tap only brings the UI back, but a drag scrubs", async ({ page, request }) => {
    await bootFeed(page, request, { uiAutoHideDelay: DELAY_SECONDS });
    const pointer = touchPointer(page);
    const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
    const at = (fraction: number) => ({ x: bar.x + bar.width * fraction, y: bar.y + bar.height / 2 });
    await nudge(page);
    await expectFadedOut(controlBar(page));

    const before = await time(page);
    await pointer.down(at(0.9));
    await pointer.up();
    await expectShown(controlBar(page));
    // Well short of 0.9 of the 12s video
    expect(await time(page)).toBeLessThan(before + 3);
    expect(await paused(page)).toBe(false);

    await expectFadedOut(controlBar(page));
    await pointer.down(at(0.5));
    await pointer.moveTo(at(0.8), { steps: 6 });
    await expectShown(controlBar(page));
    await expect.poll(() => time(page)).toBeCloseTo(0.8 * 12, 0);
    await pointer.up();
  });

  test("with auto-hide off, the progress bar stays bright and touchable", async ({ page, request }) => {
    await bootFeed(page, request, { uiAutoHideDelay: -1 });
    await nudge(page);
    // Video.js's own timeout, which would hide the bar and let touches through it
    await expect(currentSlide(page).locator(".video-js")).toHaveClass(/vjs-user-inactive/, { timeout: 10_000 });
    await page.waitForTimeout(1200);

    await expect(controlBar(page)).toHaveCSS("opacity", "1");
    await expect(controlBar(page)).toHaveCSS("pointer-events", "auto");
  });
});
