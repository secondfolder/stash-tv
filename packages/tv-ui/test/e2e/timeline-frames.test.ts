import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { bootFeed, mousePointer, seekCurrentVideo, touchPointer, videoState } from "./helpers/gestures";
import { setTvConfig } from "./helpers/stash";
import { box, currentSlide } from "./helpers/feed";

/**
 * The timeline frames: dragging up while scrubbing the progress bar raises a strip of frames from the video, then a
 * grid. Moving the video with it open pins where it was on the progress bar, to go back to.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 * @see docs/thumbnail-panels.md § "Pins"
 */

const progressBar = (page: Page) => currentSlide(page).locator(".vjs-progress-control");
const frames = (page: Page) => currentSlide(page).getByTestId("TimelineFrames--frame");
const panel = (page: Page) => currentSlide(page).getByTestId("ThumbnailPanel");

/** Marks where the video was before it was moved with the frames open: pressed, it goes back there */
const returnPin = (page: Page) => currentSlide(page).getByTestId("TimelineFrames--return-pin");
/** Points at where the frame the mouse is over is */
const hoveredFramePin = (page: Page) => currentSlide(page).getByTestId("TimelineFrames--hovered-frame-pin");

/** Open the strip by dragging up from the progress bar, and let it settle */
async function openStrip(page: Page) {
  await scrubThenDragUp(page, 0.2, 0.2, 250);
  await page.mouse.up();
  await page.waitForTimeout(400);
}

/** Press the progress bar `fraction` of the way along */
async function pressProgressBar(page: Page, fraction: number) {
  const bar = await box(progressBar(page));
  await page.mouse.click(bar.x + bar.width * fraction, bar.y + bar.height / 2);
}

/** How far a pin's point is from where `time` is on the progress bar's line, along it and across it, in px */
async function pinOffset(page: Page, pin: ReturnType<typeof returnPin>, time: number) {
  const [pinBox, line] = [await box(pin), await box(currentSlide(page).locator(".vjs-progress-holder"))];
  const duration = await currentSlide(page)
    .locator("video")
    .evaluate((video: HTMLVideoElement) => video.duration);
  return {
    along: Math.abs(pinBox.x + pinBox.width / 2 - (line.x + (line.width * time) / duration)),
    across: Math.abs(pinBox.y + pinBox.height - line.y),
  };
}

/** Press the progress bar at `fraction` of the way along, scrub to `toFraction`, then drag up by `up`, leaving it held */
async function scrubThenDragUp(page: Page, fraction: number, toFraction: number, up: number) {
  // Moving the mouse shows the UI if it's auto-hidden, and the progress bar with it, which moves as it shows
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("No viewport");
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.move(viewport.width / 3, viewport.height / 2, { steps: 3 });
  await expect(currentSlide(page)).not.toHaveClass(/hide-controls/);
  await page.waitForTimeout(300);
  const bar = await box(progressBar(page));
  const y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x + bar.width * fraction, y);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width * toFraction, y, { steps: 5 });
  await page.mouse.move(bar.x + bar.width * toFraction, y - up, { steps: 10 });
}

/**
 * A narrower screen, the same height: the frames are as big (they're sized by its shorter side), so more of the mock's
 * twelve are out of view, for something to scroll to
 */
async function narrowScreen(page: Page) {
  await page.setViewportSize({ width: 800, height: 720 });
  await page.waitForTimeout(300);
}

/** The screen's top safe area, in px (`--safe-inset-top`, measured as the app's `useSafeInsets()` does: off padding) */
async function safeInsetTop(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position: fixed; visibility: hidden; padding-top: var(--safe-inset-top)";
    document.body.append(probe);
    const top = parseFloat(getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
    return top;
  });
}

/** Open the strip with the `timeline-frames` action button, once the frames have loaded (when the slide's current) */
async function openFromButton(page: Page) {
  const button = currentSlide(page).getByRole("button", { name: "Show video frames" });
  await expect(async () => {
    if ((await panel(page).count()) === 0) await button.click();
    await expect(panel(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.waitForTimeout(400);
}

async function currentTime(page: Page) {
  return currentSlide(page)
    .locator("video")
    .evaluate((video: HTMLVideoElement) => video.currentTime);
}

test.describe("Timeline frames", () => {
  test.beforeEach(async ({ page, request }) => {
    await bootFeed(page, request);
    await seekCurrentVideo(page, 2);
  });
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  test("dragging up while scrubbing raises a strip of the video's frames, each with its time, and keeps it paused", async ({
    page,
  }) => {
    // Past half the strip's height, so it settles on the strip (the mock's frames are portrait, so it's tall)
    await scrubThenDragUp(page, 0.2, 0.6, 250);
    await expect(panel(page)).toBeVisible();
    await expect(frames(page).first()).toBeVisible();
    // A strip: one row
    const tops = await frames(page).evaluateAll(
      (elements) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().top))).size,
    );
    expect(tops).toBe(1);
    // Where the video was before the scrub, as it's no longer a scrub
    await expect(currentSlide(page).locator(".timeline-frame.current")).toContainText(/^0:02$/);
    await page.mouse.up();

    await page.waitForTimeout(500);
    await expect(panel(page)).toBeVisible();
    expect((await videoState(currentSlide(page))).paused).toBe(true);
  });

  test("pulled up from the progress bar and back down without letting go, its tab stays, detached, and back up it opens again", async ({
    page,
  }) => {
    await scrubThenDragUp(page, 0.2, 0.6, 250);
    const tab = currentSlide(page).getByTestId("TimelineFrames--tab");
    await expect(tab).toBeVisible();
    await expect(tab).not.toHaveAttribute("data-detached");
    const bar = await box(progressBar(page));
    const x = bar.x + bar.width * 0.6;
    await page.mouse.move(x, bar.y + bar.height / 2, { steps: 10 });
    await expect.poll(async () => (await box(panel(page))).height).toBeLessThan(5);
    await expect(tab).toHaveAttribute("data-detached", "true");
    await expect(tab).toHaveCSS("opacity", "0.5");
    await page.mouse.move(x, bar.y - 250, { steps: 10 });
    await expect(tab).not.toHaveAttribute("data-detached");
    await page.mouse.move(x, bar.y + bar.height / 2, { steps: 10 });
    await expect(tab).toHaveAttribute("data-detached", "true");
    await page.mouse.up();
    await expect(panel(page)).toHaveCount(0);
  });

  test("once the drag pulls up the strip it's no longer a scrub: the video goes back to where it was, and moving about doesn't move it", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    const progress = () =>
      currentSlide(page)
        .locator(".vjs-play-progress")
        .evaluate((element) => element.getBoundingClientRect().width);
    const knobAt = async () =>
      (await progress()) / (await box(currentSlide(page).locator(".vjs-progress-holder"))).width;
    const playedAt = () =>
      currentSlide(page)
        .locator("video")
        .evaluate((video: HTMLVideoElement) => video.currentTime / video.duration);
    // Scrubbed well along, then up: back where it was (2s in), the knob too
    await scrubThenDragUp(page, 0.2, 0.8, 250);
    await expect.poll(() => currentTime(page)).toBeLessThan(3);
    await expect.poll(async () => Math.abs((await knobAt()) - (await playedAt()))).toBeLessThan(0.02);
    const knob = await progress();

    // Moving along, still held, moves neither the video nor the knob: the one following the pointer is hidden, and the
    // one where the video is shown
    const bar = await box(progressBar(page));
    await page.mouse.move(bar.x + bar.width * 0.95, bar.y - 250, { steps: 8 });
    await page.waitForTimeout(200);
    expect(await currentTime(page)).toBeLessThan(3);
    expect(Math.abs((await progress()) - knob)).toBeLessThan(2);
    await expect(currentSlide(page).locator(".vjs-mouse-display")).toBeHidden();
    expect(
      await currentSlide(page)
        .locator(".vjs-play-progress")
        .evaluate((element) => getComputedStyle(element, "::before").color),
    ).toBe("rgb(255, 255, 255)");
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(await currentTime(page)).toBeLessThan(3);
    expect((await videoState(currentSlide(page))).paused).toBe(true);
  });

  test("with it open, a drag on the progress bar only scrubs: dragging up or down doesn't pull the panel", async ({
    page,
  }) => {
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const height = (await box(panel(page))).height;
    const bar = await box(progressBar(page));
    const y = bar.y + bar.height / 2;
    await page.mouse.move(bar.x + bar.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(bar.x + bar.width * 0.8, y, { steps: 5 });
    await expect.poll(() => currentTime(page)).toBeGreaterThan(8);

    // Up, then down: the panel stays as it is, and moving along still scrubs
    await page.mouse.move(bar.x + bar.width * 0.8, y - 120, { steps: 8 });
    await page.waitForTimeout(200);
    expect(Math.abs((await box(panel(page))).height - height)).toBeLessThan(1);
    await page.mouse.move(bar.x + bar.width * 0.3, y + 40, { steps: 8 });
    await page.waitForTimeout(200);
    expect(Math.abs((await box(panel(page))).height - height)).toBeLessThan(1);
    await expect.poll(() => currentTime(page)).toBeLessThan(5);
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(Math.abs((await box(panel(page))).height - height)).toBeLessThan(1);
  });

  test("with it still settling, pressing the progress bar leaves it to carry on to where it was going", async ({
    page,
  }) => {
    await openStrip(page);
    const settled = await box(panel(page));
    const bar = await box(progressBar(page));

    await currentSlide(page)
      .getByTestId("TimelineFrames--backdrop")
      .click({ position: { x: 5, y: 100 } });
    await expect(panel(page)).toHaveCount(0);
    await page.evaluate(
      async (y) => {
        const find = (selector: string) => document.querySelector<HTMLElement>(`.current-video ${selector}`)!;
        const progressControl = find(".vjs-progress-control");
        const point = { bubbles: true, pointerType: "touch", pointerId: 9, clientX: 300 };
        const drag = (type: string, clientY: number) =>
          progressControl.dispatchEvent(new PointerEvent(type, { ...point, clientY }));
        const capture = Element.prototype.setPointerCapture;
        Element.prototype.setPointerCapture = () => {}; // There's no real pointer to capture
        const nextFrame = () => new Promise(requestAnimationFrame);
        // Pulled most of the way to the strip and let go, for it to settle the rest of the way
        drag("pointerdown", y);
        for (let up = 20; up <= 200; up += 20) {
          drag("pointermove", y - up);
          await nextFrame();
        }
        drag("pointerup", y - 200);
        await nextFrame();
        await nextFrame();
        drag("pointerdown", y);
        drag("pointerup", y);
        Element.prototype.setPointerCapture = capture;
      },
      bar.y + bar.height / 2,
    );
    await page.waitForTimeout(500);

    expect((await box(panel(page))).height).toBeCloseTo(settled.height, 0);
  });

  test("dragged along with a mouse, the strip scrolls", async ({ page }) => {
    await narrowScreen(page);
    await scrubThenDragUp(page, 0.5, 0.5, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const scroller = panel(page).locator(".thumbnail-panel-scroll");
    const before = await scroller.evaluate((element) => element.scrollLeft);
    const strip = await box(panel(page));
    await page.mouse.move(strip.x + strip.width / 2, strip.y + strip.height / 2);
    await page.mouse.down();
    await page.mouse.move(strip.x + strip.width / 2 + 150, strip.y + strip.height / 2, { steps: 10 });
    await page.mouse.up();
    expect(await scroller.evaluate((element) => element.scrollLeft)).toBeLessThan(before - 100);
    await expect(panel(page)).toBeVisible();
  });

  test("an ordinary scrub, not dragged up, plays from where it was let go, as before", async ({ page }) => {
    await scrubThenDragUp(page, 0.2, 0.6, 0);
    await page.mouse.up();

    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeGreaterThan(5);
  });

  test("closing it leaves the video where it was moved to, and plays on", async ({ page }) => {
    await openStrip(page);
    await pressProgressBar(page, 0.7);
    await expect.poll(() => currentTime(page)).toBeGreaterThan(6);
    expect((await videoState(currentSlide(page))).paused).toBe(true);

    // Dragged back down, by its header
    const header = await box(panel(page).locator(".timeline-frames-header"));
    await page.mouse.move(header.x + 20, header.y + 6);
    await page.mouse.down();
    await page.mouse.move(header.x + 20, page.viewportSize()!.height, { steps: 12 });
    await page.mouse.up();

    await expect(panel(page)).toHaveCount(0);
    await expect(returnPin(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeGreaterThan(6);
  });

  test("scrubbing with it open pins where the video was, and pressing the pin goes back there", async ({ page }) => {
    await openStrip(page);
    // Nothing's moved yet
    await expect(returnPin(page)).toHaveCount(0);
    const start = await currentTime(page);

    await pressProgressBar(page, 0.7);
    await expect(returnPin(page)).toHaveCSS("opacity", "1");
    const { along, across } = await pinOffset(page, returnPin(page), start);
    expect(along).toBeLessThan(2);
    expect(across).toBeLessThan(2);
    // Moved again, it still marks where it was at first
    await pressProgressBar(page, 0.4);
    await expect.poll(() => currentTime(page)).toBeLessThan(6);
    expect((await pinOffset(page, returnPin(page), start)).along).toBeLessThan(2);

    await returnPin(page).click();
    await expect.poll(async () => Math.abs((await currentTime(page)) - start)).toBeLessThan(0.1);
    await expect(returnPin(page)).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    expect((await videoState(currentSlide(page))).paused).toBe(true);
  });

  test("picking a frame moves the video to it, the strip staying open and still, and pins where the video was", async ({
    page,
  }) => {
    await openStrip(page);
    const start = await currentTime(page);
    const frame = currentSlide(page).getByRole("button", { name: /^0:04/ });
    const before = await box(frame);
    await frame.click();

    await expect.poll(async () => Math.abs((await currentTime(page)) - 4)).toBeLessThan(0.1);
    await expect(frame).toHaveClass(/current/);
    await page.waitForTimeout(300);
    expect(Math.abs((await box(frame)).x - before.x)).toBeLessThan(1);
    expect((await pinOffset(page, returnPin(page), start)).along).toBeLessThan(2);
    expect((await videoState(currentSlide(page))).paused).toBe(true);
  });

  test("hovering over a frame pins where it is on the progress bar, until the mouse leaves the frames", async ({
    page,
  }) => {
    await openStrip(page);
    // Dragging the strip up left the mouse over a frame
    const header = await box(panel(page).locator(".timeline-frames-header"));
    await page.mouse.move(header.x + 20, header.y + 8);
    await expect(hoveredFramePin(page)).toHaveCSS("opacity", "0");
    for (const [name, time] of [
      [/^0:03/, 3],
      [/^0:04/, 4],
    ] as const) {
      await currentSlide(page).getByRole("button", { name }).hover();
      await expect(hoveredFramePin(page)).toHaveCSS("opacity", "1");
      const { along, across } = await pinOffset(page, hoveredFramePin(page), time);
      expect(along).toBeLessThan(2);
      expect(across).toBeLessThan(2);
    }
    await page.mouse.move(header.x + 20, header.y + 8);
    await expect(hoveredFramePin(page)).toHaveCSS("opacity", "0");
  });

  test("the strip has the grid's header: the video's title, the time and the frame size", async ({ page }) => {
    await scrubThenDragUp(page, 0.2, 0.6, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(panel(page).locator(".panel-title")).toHaveText(/\S/);
    await expect(panel(page).locator(".panel-info")).toHaveText(/^0:0\d \/ 0:\d\d$/);
    await expect(panel(page).getByRole("slider", { name: "Frame size" })).toBeVisible();
    // The frames below it
    const header = await box(panel(page).locator(".ThumbnailPanelHeader"));
    expect((await box(frames(page).first())).y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  });

  test("pulled a little further, the strip is held back by a rubber band, and settles back when let go", async ({
    page,
  }) => {
    await scrubThenDragUp(page, 0.2, 0.6, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const height = (await box(panel(page))).height;
    const header = await box(panel(page).locator(".timeline-frames-header"));
    await page.mouse.move(header.x + 20, header.y + 8);
    await page.mouse.down();
    await page.mouse.move(header.x + 20, header.y + 8 - 60, { steps: 8 });
    await page.waitForTimeout(200);
    const pulled = (await box(panel(page))).height - height;
    expect(pulled).toBeGreaterThan(5);
    expect(pulled).toBeLessThan(50);
    await page.mouse.up();
    await expect.poll(async () => Math.round((await box(panel(page))).height)).toBe(Math.round(height));
  });

  test("the tab on the panel's top edge opens it right up to the grid, or closes it, and inside the grid only closes it", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await scrubThenDragUp(page, 0.2, 0.7, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const tab = currentSlide(page).getByTestId("TimelineFrames--tab");
    const expand = currentSlide(page).getByTestId("TimelineFrames--expand");
    const collapse = currentSlide(page).getByTestId("TimelineFrames--collapse");
    // On the panel's top edge, sticking out of it, in the middle
    const [tabBox, panelBox] = [await box(tab), await box(panel(page))];
    expect(Math.round(tabBox.y + tabBox.height - panelBox.y)).toBe(0);
    expect(Math.abs(tabBox.x + tabBox.width / 2 - viewport.width / 2)).toBeLessThan(2);
    // Between its halves, a grip, to show it can be dragged: dragged up, it pulls the panel up, as they do
    const grip = currentSlide(page).getByTestId("TimelineFrames--grip");
    const [expandBox, gripBox, collapseBox] = [await box(expand), await box(grip), await box(collapse)];
    expect(expandBox.x + expandBox.width).toBeLessThanOrEqual(gripBox.x + 1);
    expect(gripBox.x + gripBox.width).toBeLessThanOrEqual(collapseBox.x + 1);
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y - 60, { steps: 6 });
    expect((await box(panel(page))).height).toBeGreaterThan(panelBox.height + 20);
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);

    await expand.click();
    await expect.poll(async () => (await box(panel(page))).height).toBeGreaterThan(viewport.height / 2);
    await page.waitForTimeout(300);
    // Filling the screen, it's inside the panel, hanging from its top, and only closes it, its outline brighter and
    // thicker on the panel's dark background
    await expect(expand).toHaveCount(0);
    await expect(tab.locator(".edge-tab-outline")).toHaveCSS("stroke-width", "1.5px");
    expect(Math.round((await box(tab)).y)).toBe(Math.round((await box(panel(page))).y));
    // All of the slide, from its top (inside the safe area) to its bottom, over the control bar: with the video covered,
    // there's nothing to scrub to
    const [gridBox, slideBox, barBox] = [
      await box(panel(page)),
      await box(currentSlide(page)),
      await box(progressBar(page)),
    ];
    expect(Math.round(gridBox.y)).toBe(Math.round(slideBox.y + (await safeInsetTop(page))));
    expect(Math.round(gridBox.y + gridBox.height)).toBe(Math.round(slideBox.y + slideBox.height));
    expect(
      await page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x, y)?.closest(".ThumbnailPanel"),
        [barBox.x + barBox.width / 2, barBox.y + barBox.height / 2],
      ),
    ).toBe(true);

    await collapse.click();
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeLessThan(4);
  });

  test("full, its tab sits in the middle of the header's line when there's room there, each side wrapping if it must, otherwise above it", async ({
    page,
  }) => {
    const tab = currentSlide(page).getByTestId("TimelineFrames--tab");
    const title = () => box(panel(page).locator(".panel-title"));
    const slider = () => box(panel(page).locator(".header-slider").first());
    const openGrid = async () => {
      await scrubThenDragUp(page, 0.2, 0.7, 250);
      await page.mouse.up();
      await page.waitForTimeout(400);
      await currentSlide(page).getByTestId("TimelineFrames--expand").click();
      await page.waitForTimeout(600);
    };

    await openGrid();
    // Wide: the title, the tab and the sliders all on one line, none of them over another
    const [wideTab, wideTitle, wideSlider] = [await box(tab), await title(), await slider()];
    expect(wideTab.y).toBeLessThan(wideTitle.y + wideTitle.height);
    expect(wideTab.y + wideTab.height).toBeGreaterThan(wideTitle.y);
    expect(wideTitle.x + wideTitle.width).toBeLessThanOrEqual(wideTab.x);
    expect(wideTab.x + wideTab.width).toBeLessThanOrEqual(wideSlider.x);
    expect(Math.abs(wideSlider.y + wideSlider.height / 2 - (wideTitle.y + wideTitle.height / 2))).toBeLessThan(8);
    // And the frames below them all
    const header = await box(panel(page).locator(".ThumbnailPanelHeader"));
    expect((await box(frames(page).first())).y).toBeGreaterThanOrEqual(header.y + header.height - 1);

    // Narrower, each side wraps beside it: the title above where in it, a slider above the other
    await page.setViewportSize({ width: 400, height: 720 });
    await page.waitForTimeout(600);
    const info = await box(panel(page).locator(".panel-info"));
    const sliders = panel(page).locator(".header-slider");
    const [wrappedTab, wrappedTitle, firstSlider, secondSlider] = [
      await box(tab),
      await title(),
      await box(sliders.nth(0)),
      await box(sliders.nth(1)),
    ];
    expect(info.y).toBeGreaterThanOrEqual(wrappedTitle.y + wrappedTitle.height - 1);
    expect(secondSlider.y).toBeGreaterThanOrEqual(firstSlider.y + firstSlider.height - 1);
    expect(wrappedTab.y).toBeLessThan(wrappedTitle.y + wrappedTitle.height);
    expect(Math.max(wrappedTitle.x + wrappedTitle.width, info.x + info.width)).toBeLessThanOrEqual(wrappedTab.x);
    expect(wrappedTab.x + wrappedTab.width).toBeLessThanOrEqual(Math.min(firstSlider.x, secondSlider.x));

    // Narrower still, with no room beside it even wrapped: above them
    await page.setViewportSize({ width: 300, height: 720 });
    await page.waitForTimeout(600);
    const [narrowTab, narrowTitle] = [await box(tab), await title()];
    expect(narrowTab.y + narrowTab.height).toBeLessThanOrEqual(narrowTitle.y + 1);
  });

  test("while it's open, the feed overview's handle stays", async ({ page }) => {
    await scrubThenDragUp(page, 0.2, 0.6, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(panel(page)).toBeVisible();
    await expect(page.getByTestId("FeedOverview")).not.toHaveClass(/ui-hidden/);
    await expect(page.getByTestId("FeedOverview--handle")).toBeVisible();
  });

  test("its tab goes inside, hanging from its top, as soon as it would cross into the top's safe area", async ({
    page,
  }) => {
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const safeTop = (await box(currentSlide(page))).y + (await safeInsetTop(page));
    const expand = currentSlide(page).getByTestId("TimelineFrames--expand");
    const grip = await box(currentSlide(page).getByTestId("TimelineFrames--grip"));
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    let sawInside = false;
    for (let y = grip.y; y > 0; y -= 15) {
      await page.mouse.move(grip.x + grip.width / 2, y);
      await page.waitForTimeout(60);
      // Where its tab would be, out of the panel's top, and whether it's inside
      const panelTop = (await box(panel(page))).y;
      const inside = (await expand.count()) === 0;
      if (panelTop - 28 < safeTop - 1) expect(inside).toBe(true);
      if (panelTop - 28 > safeTop + 1) expect(inside).toBe(false);
      sawInside ||= inside;
    }
    expect(sawInside).toBe(true);
    await page.mouse.up();
    await page.waitForTimeout(500);
    // Settled, it's at the grid, or a level of rows with its tab clear of the safe area
    const settledTop = (await box(panel(page))).y;
    if (await expand.count()) expect(settledTop - 28).toBeGreaterThanOrEqual(safeTop - 1);
  });

  test("the timeline-frames action button opens the strip, pausing the video, and pressing it again closes it, playing on from there", async ({
    page,
    request,
  }) => {
    await bootFeed(page, request, {
      actionButtonStackConfig: [{ id: "timeline-frames", type: "button", buttonType: "timeline-frames", pinned: true }],
    });
    await seekCurrentVideo(page, 2);
    await openFromButton(page);
    // Open, it says it hides them
    const button = currentSlide(page).getByRole("button", { name: "Hide video frames" });
    // A strip: one row
    const tops = await frames(page).evaluateAll(
      (elements) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().top))).size,
    );
    expect(tops).toBe(1);
    expect((await videoState(currentSlide(page))).paused).toBe(true);

    // Pinned, it's beside the control bar, below the backdrop, which leaves the progress bar pressable
    const pressAt = await box(button);
    await page.mouse.click(pressAt.x + pressAt.width / 2, pressAt.y + pressAt.height / 2);
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeLessThan(4);
  });

  // The tab's gone once the panel's closed: dragged closed by it, the drag must still be followed, and end. A finger's
  // events go only to what it pressed, so they'd be lost with it
  for (const device of [
    { name: "a mouse", touch: false },
    { name: "a finger", touch: true },
  ] as const) {
    test.describe(`dragged by its tab with ${device.name}`, () => {
      test.use({ hasTouch: device.touch });
      const pointer = (page: Page) => (device.touch ? touchPointer(page) : mousePointer(page));

      test("dragged closed, the timeline-frames action button opens it again", async ({ page, request }) => {
        await bootFeed(page, request, {
          actionButtonStackConfig: [
            { id: "timeline-frames", type: "button", buttonType: "timeline-frames", pinned: true },
          ],
        });
        await seekCurrentVideo(page, 2);
        await openFromButton(page);
        const viewport = page.viewportSize();
        if (!viewport) throw new Error("No viewport");
        const grip = await box(currentSlide(page).getByTestId("TimelineFrames--grip"));
        const finger = pointer(page);
        await finger.down({ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 });
        await finger.moveTo({ x: grip.x + grip.width / 2, y: viewport.height - 1 }, { steps: 12 });
        await finger.moveTo({ x: 30, y: viewport.height - 1 }, { steps: 4 });
        await finger.up();
        await expect(panel(page)).toHaveCount(0);
        await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);

        await openFromButton(page);
        await expect.poll(async () => (await box(panel(page))).height).toBeGreaterThan(50);
      });

      test("let go dragged right closed, its see-through tab fades out quickly rather than going at once", async ({
        page,
        request,
      }) => {
        await bootFeed(page, request, {
          actionButtonStackConfig: [
            { id: "timeline-frames", type: "button", buttonType: "timeline-frames", pinned: true },
          ],
        });
        await seekCurrentVideo(page, 2);
        await openFromButton(page);
        const viewport = page.viewportSize();
        if (!viewport) throw new Error("No viewport");
        const grip = await box(currentSlide(page).getByTestId("TimelineFrames--grip"));
        const finger = pointer(page);
        await finger.down({ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 });
        await finger.moveTo({ x: grip.x + grip.width / 2, y: viewport.height - 1 }, { steps: 12 });
        const tab = currentSlide(page).getByTestId("TimelineFrames--tab");
        await expect(tab).toHaveCSS("opacity", "0.5");
        // Every frame from letting go until it's gone: the tab's opacity, and when
        await page.evaluate(() => {
          const frames: { at: number; opacity: number }[] = [];
          (window as unknown as { fadeFrames: typeof frames }).fadeFrames = frames;
          const start = performance.now();
          const record = () => {
            const shown = document.querySelector<HTMLElement>('[data-testid="TimelineFrames--tab"]');
            if (!shown) return;
            frames.push({ at: performance.now() - start, opacity: Number(getComputedStyle(shown).opacity) });
            requestAnimationFrame(record);
          };
          requestAnimationFrame(record);
        });
        await finger.up();
        await expect(panel(page)).toHaveCount(0);
        const frames = await page.evaluate(
          () => (window as unknown as { fadeFrames: { at: number; opacity: number }[] }).fadeFrames,
        );
        // Fading, from see-through towards nothing, and gone in a fraction of a second
        expect(frames.some((frame) => frame.opacity > 0.05 && frame.opacity < 0.45)).toBe(true);
        for (let index = 1; index < frames.length; index++)
          expect(frames[index].opacity).toBeLessThanOrEqual(frames[index - 1].opacity + 0.001);
        expect(frames.at(-1)!.at).toBeLessThan(400);
      });

      test("let go while it's on its way closed, its tab goes as soon as the panel's out of sight", async ({
        page,
        request,
      }) => {
        await bootFeed(page, request, {
          actionButtonStackConfig: [
            { id: "timeline-frames", type: "button", buttonType: "timeline-frames", pinned: true },
          ],
        });
        await seekCurrentVideo(page, 2);
        await openFromButton(page);
        const height = (await box(panel(page))).height;
        const grip = await box(currentSlide(page).getByTestId("TimelineFrames--grip"));
        const finger = pointer(page);
        await finger.down({ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 });
        // Not yet far enough for it to give way towards closed
        await finger.moveTo({ x: grip.x + grip.width / 2, y: grip.y + height * 0.2 });
        // Every frame from here until it's gone: the panel's height, and whether the tab's there
        await page.evaluate(() => {
          const frames: { height: number; tab: boolean }[] = [];
          (window as unknown as { closingFrames: typeof frames }).closingFrames = frames;
          const record = () => {
            const shown = document.querySelector<HTMLElement>('[data-testid="ThumbnailPanel"]');
            if (!shown) return;
            frames.push({
              height: shown.getBoundingClientRect().height,
              tab: !!document.querySelector('[data-testid="TimelineFrames--tab"]'),
            });
            requestAnimationFrame(record);
          };
          requestAnimationFrame(record);
        });
        // Let go as soon as it's given way: still held, the panel could get all the way closed, where its tab stays
        await finger.moveToAndUp({ x: grip.x + grip.width / 2, y: grip.y + height * 0.7 });
        await expect(panel(page)).toHaveCount(0);
        const frames = await page.evaluate(
          () => (window as unknown as { closingFrames: { height: number; tab: boolean }[] }).closingFrames,
        );
        // It eased down, the tab on it while it could be seen
        expect(frames.some((frame) => frame.height >= 1 && frame.tab)).toBe(true);
        expect(frames.filter((frame) => frame.height < 1 && frame.tab)).toEqual([]);
      });

      test("dragged closed and back up without letting go, it opens again", async ({ page, request }) => {
        await bootFeed(page, request, {
          actionButtonStackConfig: [
            { id: "timeline-frames", type: "button", buttonType: "timeline-frames", pinned: true },
          ],
        });
        await seekCurrentVideo(page, 2);
        await openFromButton(page);
        const viewport = page.viewportSize();
        if (!viewport) throw new Error("No viewport");
        const height = (await box(panel(page))).height;
        const grip = await box(currentSlide(page).getByTestId("TimelineFrames--grip"));
        const at = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
        const finger = pointer(page);
        await finger.down(at);
        await finger.moveTo({ x: at.x, y: viewport.height - 1 }, { steps: 12 });
        await expect.poll(async () => (await box(panel(page))).height).toBeLessThan(5);
        // With no panel to come out of, it's a shape of its own, see-through, as it goes when it's let go
        const tab = currentSlide(page).getByTestId("TimelineFrames--tab");
        await expect(tab).toHaveAttribute("data-detached", "true");
        await expect(tab).toHaveCSS("opacity", "0.5");
        await finger.moveTo(at, { steps: 12 });
        await expect(tab).not.toHaveAttribute("data-detached");
        await expect(tab).toHaveCSS("opacity", "1");
        await finger.up();
        await expect.poll(async () => Math.round((await box(panel(page))).height)).toBe(Math.round(height));
      });
    });
  }

  test("opened with a folder open, it and its backdrop are over the folder's buttons", async ({ page, request }) => {
    await bootFeed(page, request, {
      actionButtonStackConfig: [
        {
          id: "folder",
          type: "folder",
          pinned: false,
          contents: ["loop", "zoom", "timeline-frames"].map((buttonType) => ({
            id: buttonType,
            type: "button",
            buttonType,
            pinned: false,
          })),
        },
      ],
    });
    await seekCurrentVideo(page, 2);
    await currentSlide(page).getByRole("button", { name: "Open folder" }).click();
    const folder = page.locator(".folder-contents-popover");
    await expect(folder.getByRole("button", { name: "Show video frames" })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(async () => {
      if ((await panel(page).count()) === 0) await folder.getByRole("button", { name: "Show video frames" }).click();
      await expect(panel(page)).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.waitForTimeout(400);

    // Whatever's on top at the middle of each of the folder's buttons still showing is the frames' (their backdrop or
    // panel), not the folder's
    const onTop = await folder.locator(".ActionButton").evaluateAll((buttons) =>
      buttons.map((button) => {
        const { left, top, width, height } = button.getBoundingClientRect();
        const element = document.elementFromPoint(left + width / 2, top + height / 2);
        return element?.closest(".folder-contents-popover")
          ? "folder"
          : element?.closest(".timeline-frames-frame")
            ? "frames"
            : element?.className;
      }),
    );
    expect(onTop.length).toBeGreaterThan(0);
    expect(onTop.every((what) => what === "frames")).toBe(true);
  });

  test("while it's open, pressing any action button closes it, as the backdrop does, and doesn't press the button", async ({
    page,
    request,
  }) => {
    await bootFeed(page, request, {
      actionButtonStackConfig: [
        { id: "loop", type: "button", buttonType: "loop", pinned: true },
        { id: "timeline-frames", type: "button", buttonType: "timeline-frames", pinned: false },
      ],
    });
    await seekCurrentVideo(page, 2);
    await openFromButton(page);

    const loop = currentSlide(page).getByRole("button", { name: "Loop scene" });
    const pressAt = await box(loop);
    await page.mouse.click(pressAt.x + pressAt.width / 2, pressAt.y + pressAt.height / 2);
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    // Still not looping
    await expect(loop).toBeVisible();
  });

  test("tapping above the panel closes it, and the backdrop there darkens as it comes up", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await scrubThenDragUp(page, 0.2, 0.7, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(currentSlide(page).getByTestId("TimelineFrames--backdrop")).toHaveCSS("opacity", "0.2");

    await page.mouse.click(viewport.width / 4, 40);
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
    expect(await currentTime(page)).toBeLessThan(4);
  });

  test("the panel's background carries on under the control bar to the slide's bottom, its progress bar still scrubbing", async ({
    page,
  }) => {
    await scrubThenDragUp(page, 0.2, 0.7, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const under = currentSlide(page).getByTestId("TimelineFrames--under");
    const [underBox, panelBox, slideBox, barBox] = [
      await box(under),
      await box(panel(page)),
      await box(currentSlide(page)),
      await box(progressBar(page)),
    ];
    expect(Math.abs(underBox.y - (panelBox.y + panelBox.height))).toBeLessThan(1);
    expect(Math.abs(underBox.y + underBox.height - (slideBox.y + slideBox.height))).toBeLessThan(1);
    expect(underBox.y).toBeLessThan(barBox.y);
    // The progress bar's over it, so pressing it scrubs
    const [x, y] = [barBox.x + barBox.width * 0.9, barBox.y + barBox.height / 2];
    expect(
      await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".vjs-progress-control"), [x, y]),
    ).toBe(true);
    await page.mouse.click(x, y);
    await expect(panel(page)).toBeVisible();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(4);

    // Closing, it slides back up into the panel, rather than vanishing (slowed down, to catch it on its way): what's
    // painted moves, cut off at its top
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.1 });
    await currentSlide(page).getByTestId("TimelineFrames--collapse").click();
    await page.waitForTimeout(300);
    const paintedTop = () =>
      under.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const offset = new DOMMatrix(getComputedStyle(element, "::before").transform).m42;
        return { offset, height: box.height };
      });
    const sliding = await paintedTop();
    expect(sliding.offset).toBeLessThan(-1);
    expect(sliding.offset).toBeGreaterThan(-sliding.height + 1);
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
    await expect(under).toBeHidden();
  });

  test("below the strip, above the progress bar, a scroll bar's thumb scrolls it when dragged", async ({ page }) => {
    await narrowScreen(page);
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const thumb = currentSlide(page).getByTestId("ThumbnailPanel--scroll-thumb");
    const [thumbBox, panelBox, frameBox, barBox] = [
      await box(thumb),
      await box(panel(page)),
      await box(frames(page).first()),
      await box(progressBar(page)),
    ];
    // Between the frames and the progress bar, as long as the part in view is of the whole
    expect(thumbBox.y + thumbBox.height / 2).toBeGreaterThan(frameBox.y + frameBox.height);
    expect(thumbBox.y + thumbBox.height / 2).toBeLessThan(barBox.y);
    expect(thumbBox.width).toBeLessThan(panelBox.width * 0.9);

    const scroller = panel(page).locator(".thumbnail-panel-scroll");
    const before = await scroller.evaluate((element) => element.scrollLeft);
    await page.mouse.move(thumbBox.x + thumbBox.width / 2, thumbBox.y + thumbBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(thumbBox.x + thumbBox.width / 2 + 100, thumbBox.y + thumbBox.height / 2, { steps: 6 });
    // Not selecting text: dragged past the window's edge, the browser would scroll the feed to follow it
    expect(await page.evaluate(() => getSelection()?.type)).toBe("None");
    await page.mouse.up();
    expect(await scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(before + 50);
    // A scroll, not a pull
    expect(Math.round((await box(panel(page))).height)).toBe(Math.round(panelBox.height));
  });

  test("more rows run down each column, then on to the top of the next, each row leaning further along, still scrolling sideways", async ({
    page,
    request,
  }) => {
    await bootFeed(page, request, { timelineFrameWidth: 100 });
    await seekCurrentVideo(page, 2);
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await currentSlide(page).getByTestId("TimelineFrames--expand").click();
    await page.waitForTimeout(600);
    const places = await frames(page).evaluateAll((elements) =>
      elements
        .map((element) => ({
          index: Number((element as HTMLElement).dataset.tileIndex),
          ...(element.getBoundingClientRect().toJSON() as DOMRect),
        }))
        .sort((a, b) => a.index - b.index),
    );
    const rows = new Set(places.map((place) => Math.round(place.top))).size;
    expect(rows).toBeGreaterThan(1);
    // Down the first column
    for (let index = 1; index < rows; index++) expect(places[index].top).toBeGreaterThan(places[index - 1].top);
    // Then the top of the next
    expect(Math.round(places[rows].top)).toBe(Math.round(places[0].top));
    // Every frame further along than the one before, a row leaning only a little
    for (let index = 1; index < places.length; index++)
      expect(places[index].left).toBeGreaterThan(places[index - 1].left);
    expect(places[1].left - places[0].left).toBeLessThan(places[0].width / 2);
    await expect(panel(page).locator(".thumbnail-panel-scroll.horizontal")).toHaveCount(1);
    // They all fit: no scroll bar
    await expect(currentSlide(page).getByTestId("ThumbnailPanel--scroll-thumb")).toHaveCount(0);
  });

  test("a slider beside the frame size shows every frame at its right, skipping more of them to the left, each position showing a different number", async ({
    page,
  }) => {
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await currentSlide(page).getByTestId("TimelineFrames--expand").click();
    await page.waitForTimeout(600);
    const times = () =>
      frames(page).evaluateAll((elements) =>
        elements
          .sort((a, b) => Number((a as HTMLElement).dataset.tileIndex) - Number((b as HTMLElement).dataset.tileIndex))
          .map((element) => element.getAttribute("aria-label")),
      );
    const step = panel(page).getByRole("slider", { name: "Frames shown" });
    // On the right, beside the size
    const [stepBox, sizeBox] = [await box(step), await box(panel(page).getByRole("slider", { name: "Frame size" }))];
    expect(Math.abs(stepBox.y - sizeBox.y)).toBeLessThan(4);
    expect(stepBox.x).toBeLessThan(sizeBox.x);
    expect((await times()).slice(0, 4)).toEqual(["0:00", "0:01", "0:02", "0:03"]);
    // Of 12 frames: every one, every second, third, fourth or sixth (every fifth would show 3, as every fourth does)
    await expect(step).toHaveAttribute("aria-valuemax", "4");
    await expect(step).toHaveAttribute("aria-valuenow", "4");

    // Moved left a step: every second frame
    await step.focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await times()).slice(0, 4)).toEqual(["0:00", "0:02", "0:04", "0:06"]);
    expect(await times()).toHaveLength(6);
    // Right back: every one again
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await times()).length).toBe(12);
    // Right to the left: every sixth, two of them
    await page.keyboard.press("Home");
    await expect.poll(times).toEqual(["0:00", "0:06"]);
  });

  test("the scroll bar's thumb moves and grows or shrinks to its new place as the frames' size changes", async ({
    page,
  }) => {
    await narrowScreen(page);
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const thumb = currentSlide(page).getByTestId("ThumbnailPanel--scroll-thumb");
    const before = (await box(thumb)).width;
    await panel(page).getByRole("slider", { name: "Frame size" }).focus();
    // Animating there, then there. Watched for every frame from before it starts, as polling can miss it
    const thumbElement = await thumb.elementHandle();
    const animated = page.waitForFunction((element) => element!.getAnimations().length > 0, thumbElement, {
      polling: "raf",
    });
    await page.keyboard.press("PageUp");
    await animated;
    await expect.poll(() => thumb.evaluate((element) => element.getAnimations().length)).toBe(0);
    expect((await box(thumb)).width).toBeLessThan(before - 5);
  });

  test("a frame with markers in it always shows their names, with no coloured edge", async ({ page }) => {
    // On to a scene with markers ("Intro" at 1s and "Finale" at 8s)
    for (let index = 0; index < 8 && !(await currentSlide(page).getByText("Intro", { exact: true }).count()); index++) {
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(500);
      await scrubThenDragUp(page, 0.2, 0.2, 250);
      await page.mouse.up();
      await page.waitForTimeout(400);
      if (await currentSlide(page).locator(".frame-marker").count()) break;
      await currentSlide(page).getByTestId("TimelineFrames--collapse").click();
      await expect(panel(page)).toHaveCount(0);
    }
    const marked = currentSlide(page)
      .locator(".timeline-frame")
      .filter({ has: page.locator(".frame-marker") })
      .first();
    // Shown without hovering
    await page.mouse.move(0, 0);
    await expect(marked.locator(".frame-marker").first()).toBeVisible();
    await expect(marked).toHaveAccessibleName(/^0:0\d, (Intro|Finale|Highlight|Opening|Peak)/);
    expect(await marked.evaluate((element) => getComputedStyle(element).boxShadow)).toBe("none");
  });

  test("while it's open, a press reaching the video isn't a tap playing or pausing it", async ({ page }) => {
    await scrubThenDragUp(page, 0.2, 0.2, 250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect((await videoState(currentSlide(page))).paused).toBe(true);
    // However it gets there (in Firefox, a click on the backdrop also played or paused the video): pressed and let go
    // in the middle of the video itself
    await currentSlide(page)
      .locator("video")
      .evaluate((video: HTMLVideoElement) => {
        const { left, top, width, height } = video.getBoundingClientRect();
        const at = {
          clientX: left + width / 2,
          clientY: top + height / 2,
          bubbles: true,
          button: 0,
          pointerId: 7,
          pointerType: "mouse",
          isPrimary: true,
        };
        video.dispatchEvent(new PointerEvent("pointerdown", at));
        video.dispatchEvent(new PointerEvent("pointerup", at));
      });
    await page.waitForTimeout(400);
    expect((await videoState(currentSlide(page))).paused).toBe(true);
    await expect(panel(page)).toBeVisible();
  });

  test("picking a frame in the grid, which covers the progress bar, moves the video to it and goes down to a strip", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await scrubThenDragUp(page, 0.2, 0.3, viewport.height);
    await page.mouse.up();
    // Settled on the grid, filling the slide (before then, a frame cut off by the panel's edge would be scrolled into
    // view, moving the feed)
    const gridHeight = (await box(currentSlide(page))).height - (await safeInsetTop(page));
    await expect.poll(async () => Math.round((await box(panel(page))).height)).toBe(Math.round(gridHeight));
    // Nor is there anything for a pin to point at
    const frame = currentSlide(page).getByRole("button", { name: /^0:09/ });
    await frame.hover();
    await expect(hoveredFramePin(page)).toHaveCSS("opacity", "0");

    await frame.click();

    await expect.poll(async () => (await box(panel(page))).height).toBeLessThan(viewport.height * 0.7);
    await expect(returnPin(page)).toHaveCSS("opacity", "1");
    await expect(frame).toHaveClass(/current/);
    await expect(frame).toBeInViewport();
    expect(Math.abs((await currentTime(page)) - 9)).toBeLessThan(0.1);
  });

  test("looks right", async ({ page }, testInfo) => {
    const dir = process.env.E2E_SCREENSHOT_DIR;
    test.skip(!dir, "Only for looking at the frames by eye");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await scrubThenDragUp(page, 0.2, 0.5, 120);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-timeline-strip.png` });
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await pressProgressBar(page, 0.7);
    await currentSlide(page).getByRole("button", { name: /^0:04/ }).hover();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-timeline-pins.png` });
    const header = await box(panel(page).locator(".timeline-frames-header"));
    await page.mouse.move(header.x + 20, header.y + 8);
    await page.mouse.down();
    await page.mouse.move(viewport.width / 2, 20, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-timeline-grid.png` });
  });
});
