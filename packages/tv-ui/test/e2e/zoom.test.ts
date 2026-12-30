import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { areaPoint, bootFeed, changeSlideWithKeyboard, mousePointer, tap, videoState } from "./helpers/gestures";
import { expect, test } from "./helpers/test";
import { currentSlide } from "./helpers/feed";

/**
 * E2E: the zoom levels show the video at its actual size, fitted or covering the player, as chosen by tapping or
 * holding the zoom button, or with the shortcut. Only a real browser lays out and scales the video, so it's checked
 * here. The first fixture video is small and close to the shape of a portrait phone's player, so it offers actual size (level 1), the
 * level between it and fitting (2), and covering (5), but not fitting (3) or the level after (4).
 *
 * @see docs/video-player.md § "Zoom"
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

/**
 * The current video's picture's size on screen, rounded, against its own size and the player's. The video element
 * fits its picture in itself and is scaled, so the picture is the size that fits in the element's scaled box.
 */
function shownVideo(page: Page) {
  return currentSlide(page).evaluate((slide) => {
    const video = slide.querySelector("video");
    if (!video?.videoWidth) return null;
    const box = video.getBoundingClientRect();
    const fitted = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
    return {
      shown: { width: Math.round(video.videoWidth * fitted), height: Math.round(video.videoHeight * fitted) },
      video: { width: video.videoWidth, height: video.videoHeight },
      player: { width: video.offsetWidth, height: video.offsetHeight },
    };
  });
}

type Fit = "actual" | "fit" | "cover";

/** How the current video's shown: at its actual size, fitting the player or covering it */
async function shownAs(page: Page): Promise<Fit | null> {
  const sizes = await shownVideo(page);
  if (!sizes) return null;
  const { shown, video, player } = sizes;
  const scales = {
    actual: 1,
    fit: Math.min(player.width / video.width, player.height / video.height),
    cover: Math.max(player.width / video.width, player.height / video.height),
  };
  const match = (Object.keys(scales) as Fit[]).find(
    (fit) =>
      Math.abs(shown.width - video.width * scales[fit]) <= 1 &&
      Math.abs(shown.height - video.height * scales[fit]) <= 1,
  );
  return match ?? null;
}

// Close to the first fixture video's shape (covering is less than 1.05 times fitting), so it doesn't offer fitting
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 740 });
});

/** Fail unless the current video is the one these tests are written for (see above) */
async function expectFirstFixtureVideo(page: Page) {
  await expect.poll(async () => (await shownVideo(page))?.video).toEqual({ width: 180, height: 320 });
}

test("shows the video at the saved level", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 1 });
  await expectFirstFixtureVideo(page);

  await expect.poll(() => shownAs(page)).toBe("actual");
});

test("shows the video at the nearest level it offers when it doesn't offer the saved one", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, { videoZoomLevel: 3 });
  await expectFirstFixtureVideo(page);

  await expect.poll(() => shownAs(page)).toBe("cover");
  await expect(currentSlide(page)).toHaveAttribute("data-zoom-level", "5");
});

test("changes to the level chosen from the zoom button", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expectFirstFixtureVideo(page);
  await expect.poll(() => shownAs(page)).toBe("cover");

  // Holding the button opens its panel
  const button = await currentSlide(page).getByRole("button", { name: "Zoom" }).boundingBox();
  await page.mouse.move(button!.x + button!.width / 2, button!.y + button!.height / 2);
  await page.mouse.down();
  await expect(page.locator(".PopoverPanel")).toBeVisible();
  await page.mouse.up();
  await page
    .locator(".PopoverPanel")
    .getByRole("button", { name: /Level 1/ })
    .click();

  await expect.poll(() => shownAs(page)).toBe("actual");
});

test("changes to the next level the video offers when the zoom button is tapped", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expectFirstFixtureVideo(page);

  await currentSlide(page).getByRole("button", { name: "Zoom" }).click();

  await expect.poll(() => shownAs(page)).toBe("actual");
  await expect(page.locator(".PopoverPanel")).toHaveCount(0);
});

// Stash's style leaves room for its nav bar below a portrait video's player, so the player was shorter than the slide
// and covering it left a black bar at the bottom
test("covers the whole slide with a portrait video", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expectFirstFixtureVideo(page);
  await expect.poll(() => shownAs(page)).toBe("cover");

  const { player, slide } = await currentSlide(page).evaluate((slide: HTMLElement) => {
    const player = slide.querySelector<HTMLElement>(".video-js")!;
    return {
      player: { width: player.offsetWidth, height: player.offsetHeight },
      slide: { width: slide.offsetWidth, height: slide.offsetHeight },
    };
  });
  expect(player).toEqual(slide);
});

test("doesn't let a video scaled beyond its slide make the page scroll sideways", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expect.poll(() => shownAs(page)).toBe("cover");

  const { scrollWidth, clientWidth } = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.scrollingElement!;
    return { scrollWidth, clientWidth };
  });
  expect(scrollWidth).toBe(clientWidth);
});

test("doesn't let a zoomed slide make the page scroll sideways while the feed moves", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expect.poll(() => shownAs(page)).toBe("cover");

  // Slides coming into range while the feed scrolls show a screenshot in place of their player, outside the player's
  // own clipping, so the page is measured on every frame while it moves
  await page.evaluate(() => {
    const root = document.scrollingElement!;
    const watch = window as Window & { widestOverflow?: number };
    watch.widestOverflow = 0;
    const measure = () => {
      watch.widestOverflow = Math.max(watch.widestOverflow ?? 0, root.scrollWidth - root.clientWidth);
      requestAnimationFrame(measure);
    };
    measure();
  });
  for (let i = 0; i < 3; i++) await changeSlideWithKeyboard(page, "next");
  await page.waitForTimeout(500);

  expect(await page.evaluate(() => (window as Window & { widestOverflow?: number }).widestOverflow)).toBe(0);
});

/**
 * What the current video is transitioning, as `act` makes its slide's zoom change. Looked at as soon as the slide's
 * `--video-zoom` changes, since a transition would be over a quarter of a second later.
 */
async function transitionsOnZoomChange(page: Page, act: () => Promise<void>): Promise<string[]> {
  type Watched = Window & { zoomChangeTransitions?: Promise<string[]> };
  // Watching starts before `act`, so the change can't be missed
  await currentSlide(page).evaluate((slide) => {
    (window as Watched).zoomChangeTransitions = new Promise<string[]>((resolve) => {
      const zoom = () => slide.style.getPropertyValue("--video-zoom");
      const before = zoom();
      const observer = new MutationObserver(() => {
        if (zoom() === before) return;
        observer.disconnect();
        const video = slide.querySelector("video")!;
        resolve(
          video
            .getAnimations()
            .map((animation) => (animation instanceof CSSTransition ? animation.transitionProperty : "other")),
        );
      });
      observer.observe(slide, { attributes: true, attributeFilter: ["style"] });
    });
  });
  await act();
  return page.evaluate(() => (window as Watched).zoomChangeTransitions!);
}

test("follows the window being resized straight away rather than easing into the new size", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expectFirstFixtureVideo(page);
  await expect.poll(() => shownAs(page)).toBe("cover");

  expect(await transitionsOnZoomChange(page, () => page.setViewportSize({ width: 600, height: 800 }))).toEqual([]);
});

// Its scale was rendered after the frame with the player's new size was painted, so as the window was dragged narrower,
// the video showed at the scale for a size it no longer was until the scale caught up
test("shows the video at the new size's scale in the frame the window is resized in", async ({ page, request }) => {
  await page.setViewportSize({ width: 2400, height: 800 });
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expectFirstFixtureVideo(page);
  await expect.poll(() => shownAs(page)).toBe("cover");

  // How far short of covering the player the video is (0 when it covers it) at each width, as it's about to be painted:
  // an observer created after the app's runs after it. (Resizes close together can be observed as one.)
  type Watched = Window & { shortOfCovering: [number, number][] };
  await currentSlide(page).evaluate((slide) => {
    const record = window as unknown as Watched;
    record.shortOfCovering = [];
    const video = slide.querySelector("video")!;
    const player = slide.querySelector<HTMLElement>(".video-js")!;
    new ResizeObserver(() => {
      const box = video.getBoundingClientRect();
      const fitted = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
      const covering = Math.min(
        (video.videoWidth * fitted) / player.offsetWidth,
        (video.videoHeight * fitted) / player.offsetHeight,
      );
      record.shortOfCovering.push([player.offsetWidth, Math.round((1 - covering) * 100) / 100]);
    }).observe(player);
  });
  for (const width of [2000, 1500, 1000, 600, 400]) await page.setViewportSize({ width, height: 800 });

  const shortOfCovering = () => page.evaluate(() => (window as unknown as Watched).shortOfCovering);
  await expect.poll(async () => (await shortOfCovering()).at(-1)?.[0]).toBe(400);
  const recorded = await shortOfCovering();
  expect(recorded.length).toBeGreaterThan(2);
  expect(recorded.filter(([, short]) => short !== 0)).toEqual([]);
});

test("eases into a level the user picks", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 5 });
  await expectFirstFixtureVideo(page);
  await expect.poll(() => shownAs(page)).toBe("cover");

  expect(await transitionsOnZoomChange(page, () => page.keyboard.press("z"))).toContain("transform");
});

test("changes to the next level the video offers with the zoom shortcut", async ({ page, request }) => {
  await bootFeed(page, request, { videoZoomLevel: 2 });
  await expectFirstFixtureVideo(page);
  await expect(currentSlide(page)).toHaveAttribute("data-zoom-level", "2");

  // Levels 3 and 4 aren't offered, so it skips to covering
  await page.keyboard.press("z");
  await expect.poll(() => shownAs(page)).toBe("cover");
});

/** @see docs/video-player.md § "Gestures" */
test.describe("Gestures on a zoomed video", () => {
  /** Tapping the right third of the player skips forwards, wherever the video's picture is */
  async function expectTapOnRightSkipsForwards(page: Page) {
    const before = (await videoState(currentSlide(page))).currentTime;
    await tap(mousePointer(page), await areaPoint(page, "right"));
    await expect.poll(async () => (await videoState(currentSlide(page))).currentTime - before).toBeGreaterThan(3);
  }

  test("go by where they are across the player when the video's scaled beyond it", async ({ page, request }) => {
    // Covering, the picture's middle third spreads over most of the player
    await bootFeed(page, request, { videoZoomLevel: 5 });
    await expect.poll(() => shownAs(page)).toBe("cover");

    await expectTapOnRightSkipsForwards(page);
  });

  test("work around a video smaller than the player", async ({ page, request }) => {
    await bootFeed(page, request, { videoZoomLevel: 1 });
    await expect.poll(() => shownAs(page)).toBe("actual");
    const right = await areaPoint(page, "right");
    expect(
      await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.matches(".gesture-backdrop"), right),
    ).toBe(true);

    await expectTapOnRightSkipsForwards(page);
  });
});
