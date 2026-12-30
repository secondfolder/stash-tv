import type { Locator, Page } from "@playwright/test";
import { openSettingsSection } from "./helpers/settings";
import { test, expect } from "./helpers/test";
import { bootFeed, expectCurrentSlide, pauseCurrentVideo, skimKey, swipeUp, videoState } from "./helpers/gestures";
import { box, currentIndex, currentSlide } from "./helpers/feed";
import {
  bootGuide,
  expectOutlined,
  goToGuidePage,
  goToGuideStep,
  goToNote,
  guide,
  guideButton,
  holdList,
  jumpList,
  layoutBox,
  shownNote,
  shownNotes,
  timelinePanel,
} from "./helpers/guide";
import { setTvConfig } from "./helpers/stash";

/** @see docs/guide.md */

const PHONE = { width: 390, height: 844 };

test.afterEach(async ({ request }) => setTvConfig(request, null));

/** What the app measures of itself: these mustn't change as it's scaled */
async function measurements(page: Page) {
  const slide = currentSlide(page);
  // Not rounded: at half a pixel, the least error from the scale would round it the other way
  const values = ({ x, y, width, height }: Awaited<ReturnType<typeof layoutBox>>) => [x, y, width, height];
  return {
    window: await page.evaluate(() => [innerWidth, innerHeight]),
    video: values(await layoutBox(slide.locator("video").first())),
    settings: values(await layoutBox(slide.locator(".ActionButton.settings button"))),
    progress: values(await layoutBox(slide.locator(".vjs-progress-control"))),
  };
}

/** Checks they're the same, to a tenth of a pixel */
function expectSameMeasurements(
  actual: Awaited<ReturnType<typeof measurements>>,
  expected: typeof actual,
  when: string,
) {
  for (const [name, values] of Object.entries(expected)) {
    values.forEach((value, i) => {
      expect.soft(Math.abs(actual[name as keyof typeof actual][i] - value), `${name}[${i}] ${when}`).toBeLessThan(0.1);
    });
  }
}

/** How big the app is on the screen, as a share of it. (Only an IntersectionObserver isn't told its own coordinates) */
const shownScale = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new IntersectionObserver(
          ([
            {
              boundingClientRect: { width, height },
            },
          ]) => {
            // By area, as a quarter turn swaps its sides
            resolve(Math.sqrt((width * height) / (innerWidth * innerHeight)));
          },
        ).observe(document.body);
      }),
  );

// @see docs/guide.md § "Scaling the app"
for (const [shape, size] of Object.entries({ upright: PHONE, wide: { width: 1280, height: 720 } })) {
  for (const rotation of [0, 90, 180, 270]) {
    test(`scales a ${shape} screen's app turned ${rotation}°, with everything in it still working`, async ({
      page,
      request,
    }) => {
      await page.addInitScript((rotation) => {
        localStorage.setItem("app-state-local", JSON.stringify({ state: { viewportRotation: rotation }, version: 6 }));
      }, rotation);
      await page.setViewportSize(size);
      await bootFeed(page, request);
      // The arrow keys turn with the page
      await page.keyboard.press({ 0: "ArrowDown", 90: "ArrowLeft", 180: "ArrowUp", 270: "ArrowRight" }[rotation]!);
      await expectCurrentSlide(page, 1);
      await page.waitForTimeout(500);
      const before = await measurements(page);
      await currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video) => {
          (video as HTMLElement).dataset.same = "true";
        });

      await currentSlide(page).getByRole("button", { name: "Settings" }).click();
      await openSettingsSection(page, "Help / Info");
      await page.getByRole("button", { name: "Show Guide" }).click();
      await expect(guide(page)).toBeVisible();
      await page.waitForTimeout(700);

      expectSameMeasurements(await measurements(page), before, "with the guide open");
      expect.soft(await currentIndex(page), "slide").toBe(1);
      expect.soft(await shownScale(page), "scale").toBeLessThan(0.76);

      // Real input in the scaled app: pressing half way along the progress bar goes half way through the video
      const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
      await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await expect.soft
        .poll(
          () =>
            currentSlide(page)
              .locator("video")
              .first()
              .evaluate((video: HTMLVideoElement) => video.currentTime / video.duration),
          "seek",
        )
        .toBeCloseTo(0.5, 1);

      await goToGuidePage(page, "Settings");
      await expect(page.locator(".SideDrawer")).toBeInViewport();
      await goToGuidePage(page, "Watching");
      await expect(page.locator(".SideDrawer")).not.toBeInViewport();

      await page.keyboard.press("Escape");
      await expect(guide(page)).toHaveCount(0);
      await page.waitForTimeout(700);
      expectSameMeasurements(await measurements(page), before, "once it’s closed");
      expect.soft(await currentIndex(page), "slide after").toBe(1);
      await expect.soft(currentSlide(page).locator("video").first(), "same video").toHaveAttribute("data-same", "true");
    });
  }
}

/** Records the app's scale each frame until it's stopped changing, once `action` has been done */
async function scalesDuring(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const scales: number[] = [];
    Object.assign(window, { scales });
    const end = performance.now() + 1500;
    requestAnimationFrame(function sample() {
      scales.push(Number(getComputedStyle(document.documentElement).getPropertyValue("--page-scale")));
      if (performance.now() < end) requestAnimationFrame(sample);
      else Object.assign(window, { sampled: true });
    });
  });
  await action();
  await page.waitForFunction(() => "sampled" in window);
  return page.evaluate(() => (window as unknown as { scales: number[] }).scales);
}

test("closes by growing the app back", async ({ page, request }) => {
  await bootGuide(page, request);
  await page.waitForTimeout(500);
  const scales = await scalesDuring(page, () => page.keyboard.press("Escape"));
  expect(scales[0]).toBeLessThan(0.76);
  expect(scales[scales.length - 1]).toBe(1);
  expect(scales).toEqual([...scales].sort((a, b) => a - b));
  // Not all at once
  expect(scales.some((scale) => scale > scales[0] + 0.02 && scale < 0.98)).toBe(true);
  await expect(guide(page)).toHaveCount(0);
});

test("plays the video as it closes, without its play button showing first", async ({ page, request }) => {
  await bootGuide(page, request, { autoPlay: true });
  await page.evaluate(() => {
    requestAnimationFrame(function check() {
      const button = document.querySelector('[data-current-video="true"] .vjs-big-play-button');
      if (button?.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        Object.assign(window, { playButtonSeen: true });
      requestAnimationFrame(check);
    });
  });
  await guideButton(page, "Close the guide").click();
  await expect(guide(page)).toHaveCount(0);
  await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  expect(await page.evaluate(() => "playButtonSeen" in window)).toBe(false);
});

// @see docs/guide.md § "Scaling the app"
test("the feed can be scrolled, and stays on the video scrolled to once it’s closed", async ({ page, request }) => {
  await bootGuide(page, request);
  expect(await currentIndex(page)).toBe(0);
  const slide = await box(currentSlide(page));
  await page.mouse.move(slide.x + slide.width / 2, slide.y + slide.height / 2);
  await page.mouse.wheel(0, slide.height * 0.8);
  await expect.poll(() => currentIndex(page)).toBe(1);
  await page.keyboard.press("Escape");
  await expect(guide(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect.poll(() => currentIndex(page)).toBe(1);
});

// @see docs/guide.md § "Layouts"
test.describe("one note at a time, on an upright phone", () => {
  test.use({ viewport: PHONE });

  test.describe("with a finger", () => {
    test.use({ hasTouch: true });

    test("the feed can be swiped", async ({ page, request }) => {
      await bootGuide(page, request);
      const app = await settledAppBox(page);
      await swipeUp(page, { x: app.x + app.width / 3, y: app.y + app.height * 0.85 }, app.height * 0.75);
      await expect.poll(() => currentIndex(page)).toBe(1);
    });
  });

  test("puts the note in the middle of the space below the app, or its steps’ buttons", async ({ page, request }) => {
    await bootGuide(page, request);
    const expectCentred = async (above: number) => {
      const note = await box(guide(page).locator(".one-note .note"));
      const below = (await box(guide(page).locator(".dots"))).y;
      expect(Math.abs(note.y - above - (below - note.y - note.height))).toBeLessThan(3);
    };
    const app = await settledAppBox(page);
    await expectCentred(app.y + app.height);
    await goToGuidePage(page, "Seek video");
    await settledAppBox(page);
    const steps = await box(guide(page).locator(".steps"));
    await expectCentred(steps.y + steps.height);
  });

  test("arrows go through every page and back", async ({ page, request }) => {
    await bootGuide(page, request);
    await expect(guideButton(page, "Previous note")).toBeDisabled();
    const forwards: string[] = [];
    const steps = new Set<string | null>();
    for (;;) {
      forwards.push((await shownNote(page).textContent()) ?? "");
      steps.add(await guide(page).getAttribute("data-step"));
      if (await guideButton(page, "Next note").isDisabled()) break;
      await guideButton(page, "Next note").click();
    }
    expect([...steps]).toEqual(["watching", "hold", "keys", "scrub", "channels", "overview", "settings"]);
    const backwards = [forwards[forwards.length - 1]];
    while (await guideButton(page, "Previous note").isEnabled()) {
      await guideButton(page, "Previous note").click();
      backwards.unshift((await shownNote(page).textContent()) ?? "");
    }
    expect(backwards).toEqual(forwards);
  });

  test("says how to go to the next video without a touch screen, with no swipe shown", async ({ page, request }) => {
    await bootGuide(page, request);
    await expect(guide(page).locator(".one-note .note")).toHaveText(
      "Next videoScroll down or press ↓ to see the next video. Scroll up or press ↑ to go back.",
    );
    await expect(guide(page).locator(".swipe")).toHaveCount(0);
  });

  test.describe("with a touch screen", () => {
    test.use({ hasTouch: true });

    test("shows the swipe to the next video", async ({ page, request }) => {
      await bootGuide(page, request);
      await expect(guide(page).locator(".one-note .note")).toContainText("Swipe up. Swipe down to go back.");
      await expect(guide(page).locator(".one-note .shortcuts")).toContainText("↓ next");
      await expect(guide(page).locator(".swipe")).toBeVisible();
    });
  });

  test("outlines only what the note shown is about", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToNote(page, "Hold for more");
    // One that always has options, though the volume button above it often does too
    await expectOutlined(page, currentSlide(page).locator(".ActionButton.rotate:not(.icon-only)"));
    await expect(guide(page).locator(".ring")).toHaveCount(1);
  });

  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
  ]) {
    test(`keeps what tapping each part of the video does within that part, ${width}px wide`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize({ width, height });
      await bootGuide(page, request);
      await goToNote(page, "Tap the video");
      const app = await settledAppBox(page);
      const labels = await guide(page).locator(".tap-area .label").all();
      expect(labels).toHaveLength(3);
      for (const [i, label] of labels.entries()) {
        const { x, y, width } = await box(label);
        expect(x).toBeGreaterThanOrEqual(app.x + (app.width * i) / 3);
        expect(x + width).toBeLessThanOrEqual(app.x + (app.width * (i + 1)) / 3);
        expect(y).toBeGreaterThan(app.y);
      }
    });
  }

  test("tabs collapse into a menu when they don’t fit", async ({ page, request }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await bootGuide(page, request);
    await guide(page).getByRole("button", { name: "Choose a page of the guide" }).click();
    // Escape closes the menu first, then the guide
    await page.keyboard.press("Escape");
    await expect(guide(page)).toBeVisible();
    await goToGuidePage(page, "Overview");
    await expect(shownNote(page)).toHaveText("It starts at the edge");
    await expect(currentSlide(page)).toBeVisible();
    await page.setViewportSize({ width: 560, height: 900 });
    await expect(guide(page).locator(".screen-tab", { hasText: "Overview" })).toBeVisible();
  });
});

test("shows the keys over the video as it does those in the notes", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await bootGuide(page, request);
  await settledAppBox(page);
  const scale = await page.evaluate(() =>
    Number(getComputedStyle(document.documentElement).getPropertyValue("--page-scale")),
  );
  // How thick the outline is, and how round the corners are, on the screen
  const look = (key: Locator, scale: number) =>
    key.first().evaluate((element, scale) => {
      const { boxShadow, borderRadius, fontWeight } = getComputedStyle(element);
      const outline = /^(rgba?\(.*?\)) 0px 0px 0px ([\d.]+)px inset$/.exec(boxShadow);
      const onScreen = (length: string | undefined) => Math.round(Number.parseFloat(length ?? "") * scale * 10) / 10;
      return { colour: outline?.[1], outline: onScreen(outline?.[2]), radius: onScreen(borderRadius), fontWeight };
    }, scale);
  const inNotes = await look(guide(page).locator(".note.shown .Key"), 1);
  expect(inNotes.outline).toBe(1);
  expect(await look(guide(page).locator(".tap-area .Key"), scale)).toEqual(inNotes);
});

test("shows a page’s notes on both sides of a wide screen’s app", async ({ page, request }) => {
  await bootGuide(page, request);
  const app = await box(guide(page).locator(".frame").first());
  const notes = await guide(page).locator(".note").all();
  const sides = await Promise.all(
    notes.map(async (note) => {
      const { x, width } = await box(note);
      if (x + width <= app.x) return "left";
      return x >= app.x + app.width ? "right" : "over the app";
    }),
  );
  expect(new Set(sides)).toEqual(new Set(["left", "right"]));
});

// @see docs/guide.md § "Following the app"
test.describe("following the app", () => {
  test.use({ viewport: PHONE });

  test("goes to the page for what’s opened in the app", async ({ page, request }) => {
    await bootGuide(page, request);
    await currentSlide(page).getByRole("button", { name: "Settings" }).click();
    await expect(guide(page)).toHaveAttribute("data-step", /settings|channels/);
    await openSettingsSection(page, "Channels");
    await expect(guide(page)).toHaveAttribute("data-step", "channels");
  });

  test("goes to the note for a button’s held options, which open inside the app", async ({ page, request }) => {
    await bootGuide(page, request);
    const { x, y, width, height } = await box(currentSlide(page).locator(".ActionButton.volume button").first());
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect(shownNote(page)).toHaveText("Hold for more");
    await page.mouse.up();
    const panel = await layoutBox(page.locator(".hold-side-panel").first());
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(PHONE.width);
  });

  test("keeps the outline on something that moves", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToNote(page, "Hide everything");
    const button = currentSlide(page).locator(".ActionButton.ui-visibility");
    await expectOutlined(page, button);
    const before = await box(button);
    await makeLeftHanded(page);
    await expect.poll(async () => (await box(button)).x).not.toBeCloseTo(before.x, 0);
    await expectOutlined(page, button);
  });
});

/** Moves the buttons to the other side from the settings, and goes back to the same note */
async function makeLeftHanded(page: Page) {
  await goToGuidePage(page, "Settings");
  await page.locator(".SideDrawer label", { hasText: "Left-handed UI" }).first().click();
  await expect(page.locator(".SideDrawer").getByLabel("Left-handed UI")).toBeChecked();
  await goToGuidePage(page, "Watching");
  await goToNote(page, "Hide everything");
}

const WIDE = { width: 1280, height: 720 };

/** Where the app's shown on the guide's layer */
const appBox = (page: Page) => box(guide(page).locator(".frame.outline"));

/** Waits for the app to have finished moving to where a page of the guide wants it */
async function settledAppBox(page: Page) {
  // It takes a couple of frames to start
  await page.waitForTimeout(100);
  await expect.poll(() => page.evaluate(() => document.documentElement.getAnimations().length)).toBe(0);
  return appBox(page);
}

/** Drags the frames up from the progress bar, doing `beforeLettingGo` with them pulled out */
async function pullUpFrames(page: Page, beforeLettingGo?: () => Promise<void>) {
  const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
  const x = bar.x + bar.width * 0.7;
  await page.mouse.move(x, bar.y + bar.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, bar.y - 165, { steps: 8 });
  // How far out they go is measured once they're showing
  await expect(timelinePanel(page)).toBeVisible();
  await page.waitForTimeout(150);
  await page.mouse.move(x, bar.y - 170, { steps: 3 });
  await beforeLettingGo?.();
  await page.mouse.up();
}

const centre = ({ x, y, width, height }: Awaited<ReturnType<typeof box>>) => [x + width / 2, y + height / 2] as const;

// @see docs/guide.md § "Layouts"
test.describe("around the app, on a wide screen", () => {
  test.use({ viewport: WIDE });

  for (const leftHanded of [false, true]) {
    test(`moves the app away from the side the ${leftHanded ? "left" : "right"}-handed buttons and panels are on`, async ({
      page,
      request,
    }) => {
      await bootGuide(page, request, { leftHandedUi: leftHanded });
      const watching = await settledAppBox(page);
      expect(watching.x + watching.width / 2).toBeCloseTo(WIDE.width / 2, -1);

      for (const name of ["Channels", "Overview", "Settings"]) {
        await goToGuidePage(page, name);
        await expect(guide(page).locator(".note.shown").first()).toBeVisible();
        const app = await settledAppBox(page);
        const space = [app.x, WIDE.width - app.x - app.width];
        if (leftHanded) space.reverse();
        expect(space[0], name).toBeLessThan(40);
        expect(space[1], name).toBeGreaterThan(200);
        for (const note of await guide(page).locator(".note.shown").all()) {
          const { x, width } = await box(note);
          if (leftHanded) expect(x + width, name).toBeLessThanOrEqual(app.x);
          else expect(x, name).toBeGreaterThanOrEqual(app.x + app.width);
        }
      }
    });
  }

  test("puts the notes about the progress bar below the app", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Seek video");
    await goToGuideStep(page, "Show frames");
    await expect(guide(page).locator(".note.shown").first()).toBeVisible();
    const app = await settledAppBox(page);
    for (const note of await guide(page).locator(".note.shown").all()) {
      expect((await box(note)).y).toBeGreaterThanOrEqual(app.y + app.height);
    }
  });

  test("doesn’t move the app under a drag that opens something", async ({ page, request }) => {
    await bootGuide(page, request);
    const before = await settledAppBox(page);
    await pullUpFrames(page, async () => {
      await expect(guide(page)).toHaveAttribute("data-step", "scrub");
      await page.waitForTimeout(400);
      expect(await appBox(page)).toEqual(before);
    });
    await expect(timelinePanel(page)).toBeVisible();
    expect((await settledAppBox(page)).y).toBeLessThan(before.y - 10);
  });
});

// @see docs/guide.md § "Layouts"
test.describe("on a small phone", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("has only the shortcuts and their button on their page, with no app for them to work", async ({
    page,
    request,
  }) => {
    await bootGuide(page, request);
    const app = page.locator("body");
    await goToGuidePage(page, "Shortcuts");
    await expect(app).toHaveCSS("visibility", "hidden");
    const list = await box(guide(page).locator(".KeyboardShortcutsList .list"));
    const button = await box(guideButton(page, "Edit shortcuts"));
    expect(list.y).toBeLessThan(100);
    expect(button.y + button.height).toBeLessThanOrEqual(640);
    expect(button.y + button.height).toBeGreaterThan(600);
    // Out of sight, they'd leave things open to be found later
    await page.keyboard.press("v");
    await page.keyboard.press("/");
    await page.waitForTimeout(400);
    await expect(page.locator(".feed-overview-panel, .command-palette")).toHaveCount(0);

    await goToGuidePage(page, "Watching");
    await expect(app).toHaveCSS("visibility", "visible");
    await expect(app).toHaveCSS("opacity", "1");
    await goToGuidePage(page, "Shortcuts");
    await page.keyboard.press("Escape");
    await expect(guide(page)).toHaveCount(0);
    await expect(app).toHaveCSS("visibility", "visible");
  });

  test("has room below the app for the longest notes", async ({ page, request }) => {
    await bootGuide(page, request);
    const expectFits = async () => {
      const app = await settledAppBox(page);
      const note = await box(guide(page).locator(".one-note .note"));
      expect(note.y).toBeGreaterThanOrEqual(app.y + app.height);
      expect(note.y + note.height).toBeLessThanOrEqual((await box(guide(page).locator(".dots"))).y + 1);
    };
    await goToGuidePage(page, "Channels");
    await expect(shownNote(page)).toHaveText("What’s a channel?");
    await expectFits();
    await goToGuidePage(page, "Overview");
    await expect(guide(page).locator(".one-note .note")).toContainText(
      "(or press v). Or slide the bar up or down to scroll through the videos. Press Home to go to the first video and End for the last.",
    );
    await expectFits();
    await goToGuidePage(page, "Seek video");
    await goToGuideStep(page, "Desktop quick seek");
    for (const title of ["Hold for jumps", "Hold for speeds", "Keep it open"]) {
      await goToNote(page, title);
      await expectFits();
    }
  });
});

test.describe("on a phone held sideways", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  for (const [width, height] of [
    [844, 390],
    [568, 320],
  ])
    test(`shows one note at a time, to the right of the app, with room for them all (${width}px wide)`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize({ width, height });
      await bootGuide(page, request);
      await expect(shownNote(page)).toHaveText("Next video");
      const app = await settledAppBox(page);
      // Every note's in the same place, clear of the app and of what's above and below it
      for (;;) {
        const title = (await shownNote(page).textContent()) ?? "";
        const note = await box(guide(page).locator(".one-note .note"));
        const arrow = await box(guideButton(page, "Next note"));
        expect(note.x, title).toBeGreaterThan(app.x + app.width);
        expect(note.x + note.width, title).toBeLessThanOrEqual(width);
        expect(note.y + note.height, title).toBeLessThanOrEqual(arrow.y + 1);
        expect(arrow.y + arrow.height, title).toBeLessThanOrEqual(height);
        expect(arrow.x + arrow.width, title).toBeLessThanOrEqual(width);
        const steps = guide(page).locator(".steps");
        const above = (await steps.count()) ? await box(steps) : null;
        expect(note.y, title).toBeGreaterThanOrEqual(above ? above.y + above.height : 56);
        if (above) expect(above.x + above.width, title).toBeLessThanOrEqual(width);
        if (await guideButton(page, "Next note").isDisabled()) break;
        await guideButton(page, "Next note").click();
        expect(await settledAppBox(page), title).toEqual(app);
      }
    });

  test("has its tabs no further apart than on a wide screen", async ({ page, request }) => {
    await bootGuide(page, request);
    const tabs = guide(page).locator(".screen-tab");
    const gap = async () => {
      await settledAppBox(page);
      const paddings = await tabs.first().evaluate((tab) => parseFloat(getComputedStyle(tab).paddingRight) * 2);
      const [first, second] = [await box(tabs.nth(0)), await box(tabs.nth(1))];
      return second.x - first.x - first.width + paddings;
    };
    const small = await gap();
    await page.setViewportSize(WIDE);
    expect(small).toBeLessThanOrEqual((await gap()) + 0.1);
  });

  test("has only the shortcuts on their page", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Shortcuts");
    await expect(page.locator("body")).toHaveCSS("visibility", "hidden");
    expect((await box(guide(page).locator(".KeyboardShortcutsList .list"))).width).toBeGreaterThan(750);
  });
});

// @see docs/guide.md § "Layouts"
test("shows one note at a time where either side of the screen is small, on whichever side has room", async ({
  page,
  request,
}) => {
  await bootGuide(page, request);
  const oneNote = guide(page).locator(".one-note");
  for (const [width, height, place] of [
    [1280, 720, null],
    [1280, 480, "side"],
    [900, 700, "side"],
    [800, 1100, "below"],
    [1000, 1300, null],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(oneNote).toHaveCount(place ? 1 : 0);
    if (!place) continue;
    const app = await settledAppBox(page);
    const note = await box(oneNote);
    if (place === "side") expect(note.x).toBeGreaterThanOrEqual(app.x + app.width);
    else expect(note.y).toBeGreaterThanOrEqual(app.y + app.height);
  }
});

// @see docs/guide.md § "Notes"
test.describe("notes that go with what’s showing", () => {
  test.use({ viewport: WIDE });

  test("explains the menu once it’s open, then the jumps if they’re chosen", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Seek video");
    const slide = await box(currentSlide(page));
    // Where it suggests, until it's held
    const dot = guide(page).locator(".marks circle");
    await expect(dot).toHaveCount(1);
    const [dotX, dotY] = centre(await box(dot));
    expect(dotX).toBeCloseTo(slide.x + slide.width / 2, 0);
    expect(dotY).toBeCloseTo(slide.y + slide.height * 0.75, 0);
    await page.mouse.move(dotX, dotY);
    await page.mouse.down();
    await expect(shownNotes(page)).toHaveText([
      "Hold the video",
      "Slide left or right",
      "Slide up or down",
      "Jump instead",
    ]);
    await expect(dot).toHaveCount(0);

    const [x, y] = centre(await box(holdList(page).locator(".skip.forwards svg")));
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.up();
    await expect(holdList(page)).toHaveClass(/jumps/);
    await expect(shownNotes(page)).toHaveText(["Hold the video", "Jump by an amount", "Close the jumps"]);

    // (Not click(): the player's what takes presses on the list)
    const close = centre(await box(holdList(page).locator(".CloseIcon")));
    await page.mouse.click(...close);
    await expect(shownNotes(page)).toHaveText(["Hold the video"]);
    await expect(dot).toHaveCount(1);
  });

  test("says what a channel is above the notes about the list of them", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Channels");
    const about = guide(page).locator(".note.shown", { hasText: "What’s a channel?" });
    const active = guide(page).locator(".note.shown", { hasText: "What you’re watching" });
    await expect(active).toContainText(
      /Click one to watch it or press .+ to view the next channel and .+ to view the previous\./,
    );
    await settledAppBox(page);
    const { y, height } = await box(about);
    for (const note of await guide(page).locator(".note.shown").all()) {
      if ((await note.textContent()) !== (await about.textContent()))
        expect((await box(note)).y).toBeGreaterThanOrEqual(y + height);
    }
  });

  test("explains the lists on a keyboard, and how to close one that’s kept open", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Seek video");
    await goToGuideStep(page, "Desktop quick seek");
    const jumps = ["Hold for jumps", "Choose from the list", "Jump"];
    const speeds = ["Hold for speeds", "Rewind or fast forward"];
    const always = [...jumps, ...speeds, "Keep it open"];
    await expect(shownNotes(page)).toHaveText(always);
    // The jumps' on the left and the speeds' on the right, pointing at nothing even with the list open
    const app = await settledAppBox(page);
    const noteBox = (title: string) =>
      box(guide(page).locator(".note", { has: page.getByRole("heading", { name: title, exact: true }) }));
    for (const title of jumps) expect((await noteBox(title)).x).toBeLessThan(app.x);
    for (const title of speeds) expect((await noteBox(title)).x).toBeGreaterThan(app.x + app.width - 1);

    await page.keyboard.down("Shift");
    await expect(jumpList(page)).toBeVisible();
    await expect(shownNotes(page)).toHaveText(always);
    await expect(guide(page).locator(".marks g")).toHaveCount(0);
    await page.keyboard.up("Shift");

    await page.keyboard.press("Shift");
    await page.keyboard.press("Shift");
    await expect(shownNotes(page)).toHaveText([...jumps, ...speeds, "Close the list"]);
    await jumpList(page).getByRole("button", { name: "Close" }).click();
    await expect(shownNotes(page)).toHaveText(always);
  });

  // @see docs/guide.md § "Following the app"
  test("goes to the lists’ step once one’s used, not for Shift by itself", async ({ page, request }) => {
    await bootGuide(page, request);
    await page.keyboard.down("Shift");
    await expect(jumpList(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(guide(page)).toHaveAttribute("data-step", "watching");
    await page.keyboard.down("ArrowRight");
    await expect(guide(page)).toHaveAttribute("data-step", "keys");
    await page.keyboard.up("ArrowRight");
    await page.keyboard.up("Shift");
  });

  for (const viewport of [{ width: 1280, height: 720 }, PHONE]) {
    test(`switches between the quick seek steps by using either, ${viewport.width}px wide`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize(viewport);
      await bootGuide(page, request);
      await goToGuidePage(page, "Seek video");
      for (const keys of [["Shift"], ["Shift", skimKey]]) {
        await expect(guide(page)).toHaveAttribute("data-step", "hold");
        for (const key of keys) await page.keyboard.down(key);
        await expect(jumpList(page)).toBeVisible();
        await expect(guide(page)).toHaveAttribute("data-step", "keys");
        for (const key of keys) await page.keyboard.up(key);
        await expect(jumpList(page)).toHaveCount(0);
        await expect(guide(page)).toHaveAttribute("data-step", "keys");
        await settledAppBox(page);
        const video = await box(currentSlide(page));
        await page.mouse.move(video.x + video.width / 2, video.y + video.height / 2);
        await page.mouse.down();
        await expect(guide(page)).toHaveAttribute("data-step", "hold");
        await page.mouse.up();
      }
    });
  }

  test("explains the frames, and their pins, while they’re there", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Seek video");
    await goToGuideStep(page, "Show frames");
    await settledAppBox(page);
    await expect(shownNotes(page)).toHaveText(["Drag to scrub", "Drag up for frames"]);

    await pullUpFrames(page);
    await expect(shownNotes(page).filter({ hasText: "More or fewer frames" })).toBeVisible();

    const frame = currentSlide(page).locator(".timeline-frame").nth(6);
    // Shown beside their notes, with no lines to them to cross the others
    const lines = guide(page).locator(".marks path:not(.halo)");
    const pictures = guide(page).locator(".note.shown .picture .Pin");
    await expect(lines).toHaveCount(4);
    await frame.hover();
    await expect(shownNotes(page).filter({ hasText: "Where the frame is" })).toBeVisible();
    await expect(pictures).toHaveCount(1);
    await expect(lines).toHaveCount(4);
    await frame.click();
    await expect(shownNotes(page).filter({ hasText: "Go back" })).toBeVisible();
    await expect(pictures).toHaveCount(2);
    await expect(lines).toHaveCount(3);
    await expect(shownNotes(page).filter({ hasText: "Drag up for frames" })).toHaveCount(0);

    await currentSlide(page).locator(".timeline-frames-tab .tab-expand").click();
    await expect(shownNotes(page).filter({ hasText: "Hide the frames" })).toBeVisible();
    await expect(shownNotes(page).filter({ hasText: "More or fewer frames" })).toHaveCount(0);
  });

  test("hides one about a setting that’s scrolled away, or in another section", async ({ page, request }) => {
    await bootGuide(page, request);
    await goToGuidePage(page, "Settings");
    const leftHanded = shownNotes(page).filter({ hasText: "Left-handed?" });
    const buttons = shownNotes(page).filter({ hasText: "Customise the visible action buttons" });
    await expect(leftHanded).toBeVisible();
    await page.locator(".SideDrawer .body").evaluate((body) => {
      body.scrollTop = body.scrollHeight;
    });
    await expect(leftHanded).toHaveCount(0);

    await openSettingsSection(page, "Media Player");
    await expect(shownNotes(page)).toHaveText(["More sections", "See this again"]);
    await expect(buttons).toHaveCount(0);
  });
});

// @see docs/guide.md § "Selecting text"
test.describe("selecting text", () => {
  test.use({ viewport: WIDE });

  /** The two sources of text differ in the spaces they have between elements */
  const withoutSpaces = (text: string) => text.replace(/\s+/g, "");

  /** What's selected by dragging from one place to another */
  async function selectedByDragging(page: Page, from: [number, number], to: [number, number]) {
    // Pressing what's already selected would drag it instead
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 6 });
    await page.mouse.up();
    return withoutSpaces(await page.evaluate(() => getSelection()?.toString() ?? ""));
  }

  for (const [name, selector, screen] of [
    ["a note", ".note", "Watching"],
    ["the caption", ".caption", "Watching"],
    ["the shortcuts", ".shortcuts-list", "Shortcuts"],
  ]) {
    test(`selects only ${name} when dragging out of it, over the app`, async ({ page, request }) => {
      await bootGuide(page, request);
      await goToGuidePage(page, screen);
      const block = guide(page).locator(selector).first();
      await expect(block).toBeVisible();
      await settledAppBox(page);
      const text = withoutSpaces(await block.innerText());
      const { x, y, width, height } = await box(block);
      const app = centre(await appBox(page));
      const selections: string[] = [];
      // From several places, as in the scaled layer the browser drops a drag from the odd pixel
      for (const across of [0.2, 0.3, 0.45]) {
        for (const to of [
          [x + width + 60, y + height - 4],
          [app[0], app[1]],
        ] as [number, number][]) {
          selections.push(await selectedByDragging(page, [x + width * across, y + height / 2], to));
        }
      }
      expect(selections.join("")).not.toBe("");
      for (const selected of selections) expect(text).toContain(selected);
    });
  }

  test("selects nothing when dragging from outside the text", async ({ page, request }) => {
    await bootGuide(page, request);
    const app = await settledAppBox(page);
    expect(
      await selectedByDragging(page, [app.x - 20, app.y + app.height + 30], [app.x + app.width + 40, app.y + 20]),
    ).toBe("");
  });

  test("has nothing for a click beside the app to select, and lets go of what was", async ({ page, request }) => {
    await bootGuide(page, request);
    const app = await settledAppBox(page);
    // Firefox selects everything that can be when what's clicked can't, so nothing must be until it's pressed
    const selectable = () =>
      guide(page)
        .locator(".guide-text")
        .evaluateAll((blocks) => blocks.filter((block) => getComputedStyle(block).userSelect !== "none").length);
    expect(await selectable()).toBe(0);
    const text = await box(guide(page).locator(".note.shown p").first());
    await page.mouse.click(text.x + text.width / 2, text.y + 8, { clickCount: 3 });
    expect(await page.evaluate(() => getSelection()?.toString())).not.toBe("");
    expect(await selectable()).toBe(1);
    await page.mouse.click(app.x - 20, app.y + app.height + 30);
    expect(await page.evaluate(() => getSelection()?.toString())).toBe("");
    expect(await selectable()).toBe(0);
  });
});

// @see docs/guide.md § "Shortcuts page"
test.describe("the shortcuts page", () => {
  test.use({ viewport: WIDE });

  test("lists the shortcuts beside the app, where they can be tried", async ({ page, request }) => {
    await bootFeed(page, request);
    await page.keyboard.press("Shift+?");
    await expect(guide(page)).toHaveAttribute("data-step", "watching");
    await goToGuidePage(page, "Shortcuts");
    await expect(guide(page)).toHaveAttribute("data-step", "shortcuts");
    const list = guide(page).getByRole("region", { name: "Keyboard Shortcuts" });
    await expect(list.getByText("Toggle fullscreen")).toBeAttached();
    const app = await settledAppBox(page);
    expect((await box(list)).x).toBeGreaterThanOrEqual(app.x + app.width);
    // Its scroll bar's at the screen's edge, clear of the tables, with the button in the middle under them
    const scroller = await box(list.locator(".list"));
    const table = await box(list.locator("table").first());
    const button = await box(list.getByRole("button", { name: "Edit shortcuts" }));
    expect(scroller.x + scroller.width).toBeCloseTo(WIDE.width, 0);
    expect(table.x + table.width).toBeLessThanOrEqual(WIDE.width - 16);
    expect(Math.abs(button.x + button.width / 2 - table.x - table.width / 2)).toBeLessThan(10);

    await page.keyboard.press("v");
    await expect(page.locator(".feed-overview-panel")).toBeInViewport();
    await expect(guide(page)).toHaveAttribute("data-step", "shortcuts");

    await list.getByRole("button", { name: "Edit shortcuts" }).click();
    await expect(guide(page)).toHaveCount(0);
    await expect(page.locator(".SideDrawer .title-picker-toggle")).toContainText("Keyboard Shortcuts");
  });

  test("leaves a video that was paused paused once it’s closed", async ({ page, request }) => {
    await bootFeed(page, request);
    const paused = async () => (await videoState(currentSlide(page))).paused;
    const openAndClose = async () => {
      await page.keyboard.press("Shift+?");
      await expect(guide(page)).toBeVisible();
      await expect.poll(paused).toBe(true);
      await page.keyboard.press("Escape");
      await expect(guide(page)).toHaveCount(0);
    };
    await openAndClose();
    await expect.poll(paused).toBe(false);

    await pauseCurrentVideo(page);
    await openAndClose();
    await page.waitForTimeout(300);
    expect(await paused()).toBe(true);
  });
});
