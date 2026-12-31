import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { bootFeed } from "./helpers/gestures";
import { currentSlide } from "./helpers/feed";
import { setTvConfig } from "./helpers/stash";

/**
 * E2E: rotating the screen turns the whole page, making its viewport measurements, pointer positions and element boxes
 * report the turned page, so layout code sees a landscape page on a portrait screen. Only a real browser has the
 * accessor properties this remaps (`window.innerWidth`, `Element.prototype.clientWidth`…) and turns the page, so it's
 * checked here rather than in jsdom. The rotate button's hold panel is checked here too, as only a real browser turns
 * the page under it.
 *
 * @see docs/state-and-config.md § "Viewport rotation"
 * @see docs/action-buttons.md § "Rotate Button"
 */

/** Start with the page turned by `rotation`: a device setting, kept in localStorage rather than Stash's config */
async function startRotated(page: Page, rotation: number) {
  await page.addInitScript((rotation) => {
    localStorage.setItem("app-state-local", JSON.stringify({ state: { viewportRotation: rotation }, version: 6 }));
  }, rotation);
}

async function loadFeed(page: Page) {
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto("/");
  await page.waitForSelector('[data-testid="MediaSlide--container"]', { timeout: 10000 });
}

test.describe("Rotated sideways", () => {
  for (const rotation of [270, 90]) {
    test(`swaps the viewport width and height the page reports, turned ${rotation}°`, async ({ page }) => {
      await startRotated(page, rotation);
      await loadFeed(page);

      await expect.poll(() => page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([700, 400]);
      expect(
        await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.clientHeight]),
      ).toEqual([700, 400]);
    });
  }

  test("leaves other elements' sizes alone", async ({ page }) => {
    await startRotated(page, 270);
    await loadFeed(page);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(700);

    const size = await page.evaluate(() => {
      const box = document.createElement("div");
      box.style.cssText = "position: absolute; width: 123px; height: 45px";
      document.body.append(box);
      const measured = [box.clientWidth, box.clientHeight];
      box.remove();
      return measured;
    });

    expect(size).toEqual([123, 45]);
  });
});

test.describe("Rotated", () => {
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  test("keeps the viewport's size upside down", async ({ page }) => {
    await startRotated(page, 180);
    await loadFeed(page);

    await expect(page.locator("html")).toHaveClass(/viewport-rotated-180/);
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([400, 700]);
  });

  // The browser here never draws behind a status bar, so it's given the room an app on an iPhone's home screen can be
  // @see docs/state-and-config.md § "Behind the status bar"
  for (const rotation of [90, 180, 270]) {
    test(`fills the screen behind the status bar, turned ${rotation}°, and stays there`, async ({ page, request }) => {
      await startRotated(page, rotation);
      await page.setViewportSize({ width: 402, height: 812 });
      await page.addInitScript(() => {
        new MutationObserver((_, observer) => {
          if (!document.documentElement) return;
          document.documentElement.style.setProperty("--turned-status-bar-room", "62px");
          observer.disconnect();
        }).observe(document, { childList: true });
      });
      await bootFeed(page, request);
      const place = async () => {
        const { x, y, width, height } = (await page.locator("html").boundingBox())!;
        return [x, y, width, height].map(Math.round);
      };
      await expect.poll(place).toEqual([0, -62, 402, 874]);

      await page.evaluate(() => window.scrollTo(0, 0));

      await expect.poll(place).toEqual([0, -62, 402, 874]);
    });
  }

  for (const rotation of [90, 180, 270]) {
    test(`puts a press, turned ${rotation}°, inside the box the page measures for what was pressed`, async ({
      page,
      request,
    }) => {
      await startRotated(page, rotation);
      await page.setViewportSize({ width: 400, height: 700 });
      // Without the first-run guide, which would take the press
      await bootFeed(page, request);
      const button = currentSlide(page).locator(".ActionButton.settings button");
      await expect(button).toBeVisible();
      await page.evaluate(() => {
        // In the capture phase, after the app's own listener has turned the press, as the app's handlers see it
        window.addEventListener(
          "pointerdown",
          (event) => {
            const button = (event.target as Element).closest("button");
            const box = button?.getBoundingClientRect();
            (window as unknown as { pressed: unknown }).pressed = {
              inside:
                !!box &&
                event.clientX >= box.left &&
                event.clientX <= box.right &&
                event.clientY >= box.top &&
                event.clientY <= box.bottom,
            };
          },
          { once: true, capture: true },
        );
      });

      // Playwright presses where the button is on the screen, turned
      const onScreen = (await button.boundingBox())!;
      await page.mouse.move(onScreen.x + onScreen.width / 2, onScreen.y + onScreen.height / 2);
      await page.mouse.down();
      await page.mouse.up();

      expect(await page.evaluate(() => (window as unknown as { pressed: unknown }).pressed)).toEqual({ inside: true });
    });
  }
});

test.describe("Rotate button", () => {
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  /** Hold the current slide's rotate button until its panel opens */
  async function openRotatePanel(page: Page) {
    const button = (await currentSlide(page).locator(".ActionButton.rotate button").boundingBox())!;
    await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2);
    await page.mouse.down();
    await expect(page.locator(".PopoverPanel")).toBeVisible();
    await page.mouse.up();
    return page.locator(".PopoverPanel");
  }

  test("rotates the screen and back when tapped", async ({ page, request }) => {
    await page.setViewportSize({ width: 400, height: 700 });
    await bootFeed(page, request);

    await currentSlide(page).getByRole("button", { name: "Rotate to landscape" }).click();
    await expect(page.locator("html")).toHaveClass(/viewport-rotated-270/);
    await currentSlide(page).getByRole("button", { name: "Rotate back to portrait" }).click();

    await expect(page.locator("html")).not.toHaveClass(/viewport-rotated/);
  });

  test("keeps its panel open while the screen and the video are rotated from it, until it's pressed outside", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 400, height: 700 });
    await bootFeed(page, request);
    const panel = await openRotatePanel(page);

    await panel.getByRole("button", { name: "Rotate screen clockwise" }).click();
    await expect(page.locator("html")).toHaveClass(/viewport-rotated-90/);
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Rotate screen clockwise" }).click();
    await expect(page.locator("html")).toHaveClass(/viewport-rotated-180/);
    await panel.getByRole("button", { name: "Rotate video anticlockwise" }).click();

    await expect(panel).toBeVisible();
    // rotate(-90deg), then scaled by the zoom: the matrix's cos is 0 and its sin negative
    await expect
      .poll(() =>
        currentSlide(page)
          .locator("video")
          .evaluate((video) => {
            const { a, b } = new DOMMatrix(getComputedStyle(video).transform);
            return [Math.round(a * 100) / 100, Math.sign(b)];
          }),
      )
      .toEqual([0, -1]);

    // Pressed outside, it closes
    await page.mouse.click(5, 350);
    await expect(panel).toHaveCount(0);
  });

  test("fits a video rotated sideways in the player by its height", async ({ page, request }) => {
    await page.setViewportSize({ width: 400, height: 700 });
    await bootFeed(page, request, {
      videoZoomLevel: 3,
      actionButtonStackConfig: [
        { id: "1", type: "button", buttonType: "settings", pinned: false },
        { id: "2", type: "button", buttonType: "rotate", pinned: false, target: "video", direction: "clockwise" },
      ],
    });

    await currentSlide(page).getByRole("button", { name: "Rotate video clockwise" }).click();

    // The video's box is the player's height by its width, so turned it covers the player (which fills the slide) exactly
    await expect
      .poll(() =>
        currentSlide(page).evaluate((slide) => {
          const video = slide.querySelector("video")!;
          const player = slide.querySelector<HTMLElement>(".video-js")!;
          const box = video.getBoundingClientRect();
          return {
            box: [video.offsetWidth, video.offsetHeight],
            player: [player.offsetWidth, player.offsetHeight],
            turned: [Math.round(box.width), Math.round(box.height)],
          };
        }),
      )
      .toEqual({ box: [700, 400], player: [400, 700], turned: [400, 700] });
  });
});
