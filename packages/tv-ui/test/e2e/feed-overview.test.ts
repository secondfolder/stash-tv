import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { bootFeed, changeSlideWithKeyboard, mousePointer, touchPointer, videoState } from "./helpers/gestures";
import { setTvConfig } from "./helpers/stash";
import { box, currentIndex, currentSlide } from "./helpers/feed";
import { allMarkersChannel, allScenesChannel } from "../helpers/all-media";

/**
 * The feed overview: the handle showing where the feed is, jumping with it, and the columns and grid pulled out of
 * the screen's edge.
 *
 * @see docs/thumbnail-panels.md § "Feed overview"
 */

const handle = (page: Page) => page.getByTestId("FeedOverview--handle");
const panel = (page: Page) => page.getByTestId("ThumbnailPanel");
const tiles = (page: Page) => page.getByTestId("FeedOverview--tile");
const currentTile = (page: Page) => page.locator('[data-testid="FeedOverview--tile"].current');
const columnCount = (page: Page) =>
  tiles(page).evaluateAll(
    (elements) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().left))).size,
  );

/** Press the handle and drag it by the given amounts, in steps, leaving it held */
async function dragHandle(page: Page, dx: number, dy: number) {
  const { x, y, width, height } = await box(handle(page));
  const start = { x: x + width / 2, y: y + height / 2 };
  // Moving the mouse shows the UI if it's auto-hidden, and the handle with it
  await page.mouse.move(start.x, start.y);
  await expect(page.getByTestId("FeedOverview")).not.toHaveClass(/ui-hidden/);
  await expect(handle(page)).toHaveCSS("opacity", "1");
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 12 });
}

// Only what Safari goes by can be checked here: the colour itself only shows on an iPhone
// @see docs/thumbnail-panels.md § "Feed overview"
test("has no visible box over the whole screen, which Safari would keep its bars coloured for", async ({ page }) => {
  await page.goto("/");
  await expect(handle(page)).toBeVisible();
  await expect(page.getByTestId("FeedOverview")).toHaveCSS("visibility", "hidden");
});

/** Pull the panel out from the handle to `width`, and let go */
async function pullTo(page: Page, width: number) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("No viewport");
  const { x, width: handleWidth } = await box(handle(page));
  await dragHandle(page, viewport.width - width - (x + handleWidth / 2), 0);
  await page.mouse.up();
}

/** A pen (a Wacom tablet's, say), which Playwright's mouse can't be: Chrome's DevTools protocol's mouse events can */
async function pen(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "mouseMoved" | "mousePressed" | "mouseReleased", x: number, y: number) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      pointerType: "pen",
      button: type === "mouseMoved" ? "none" : "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
  let at = { x: 0, y: 0 };
  let pressed = false;
  return {
    move: async (x: number, y: number, steps = 1) => {
      for (let step = 1; step <= steps; step++) {
        const point = { x: at.x + ((x - at.x) * step) / steps, y: at.y + ((y - at.y) * step) / steps };
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          ...point,
          pointerType: "pen",
          button: pressed ? "left" : "none",
          buttons: pressed ? 1 : 0,
        });
      }
      at = { x, y };
    },
    down: async () => {
      pressed = true;
      await send("mousePressed", at.x, at.y);
    },
    up: async () => {
      pressed = false;
      await send("mouseReleased", at.x, at.y);
    },
  };
}

/** The panel's width once it's stopped moving */
async function settledWidth(page: Page) {
  let width = -1;
  await expect
    .poll(async () => {
      const before = width;
      await page.waitForTimeout(150);
      width = (await box(panel(page))).width;
      return width === before;
    })
    .toBe(true);
  return width;
}

test.describe("Feed overview", () => {
  // Pages of 2 leave the default fixtures' 8 scenes with parts of the feed not loaded
  test.beforeEach(async ({ page, request }) => bootFeed(page, request, { pageSize: 2 }));
  test.afterEach(async ({ request }) => setTvConfig(request, null));

  test("the page has no scroll bar", async ({ page }) => {
    expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBe(0);
  });

  test("the handle moves down the edge as the feed moves on", async ({ page }) => {
    const before = await box(handle(page));
    await changeSlideWithKeyboard(page, "next");
    await expect(handle(page)).toHaveAttribute("aria-valuenow", "2");
    expect((await box(handle(page))).y).toBeGreaterThan(before.y);
  });

  test("the handle is shorter the more items there are: an eighth of the way for 8 is about a third of its track", async ({
    page,
  }) => {
    const track = await box(page.locator(".feed-track"));
    const bar = await box(handle(page).locator(".handle-bar-shape"));
    // Half the track for 2 items, then shorter on a log scale: 2 / (1 + log2(8)) of the way from the minimum to half
    expect(bar.height).toBeGreaterThan(track.height / 4);
    expect(bar.height).toBeLessThan(track.height / 2);
  });

  test("hovering over the handle swells out its middle, revealing a grip above a chevron pointing in", async ({
    page,
  }) => {
    const shape = handle(page).locator(".handle-bar-shape");
    const pathBox = () =>
      shape.locator(".edge-tab-fill").evaluate((path: SVGPathElement) => {
        const { width, height } = path.getBBox();
        return { width, height };
      });
    const before = await pathBox();
    expect(before.width).toBeCloseTo(8, 0);
    const { x, y, width, height } = await box(handle(page));
    await page.mouse.move(x + width / 2, y + height / 2);
    await expect(shape).toHaveAttribute("data-swell", "1.00");
    expect((await pathBox()).width).toBeCloseTo(22, 0);
    await expect(shape.locator(".handle-swell-content")).toHaveCSS("opacity", "1");
    // A grip, to show it can be dragged, above the chevron
    const [grip, chevron] = [await box(shape.locator(".handle-grip")), await box(shape.locator(".handle-chevron"))];
    expect(grip.y + grip.height).toBeLessThanOrEqual(chevron.y);
    // Out of one shape with the bar, the same length as it was: it's the bar's middle that swells, not a tab over it
    expect((await pathBox()).height).toBeCloseTo(before.height, 0);

    await page.mouse.move(x - 200, y + height / 2);
    await expect(shape).toHaveAttribute("data-swell", "0.00");
  });

  test("hovering over the handle with a pen swells it out too", async ({ page }) => {
    const shape = handle(page).locator(".handle-bar-shape");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    // The UI shows for the pen, as for a mouse
    const tablet = await pen(page);
    await tablet.move(viewport.width / 2, viewport.height / 2);
    await expect(handle(page)).toHaveCSS("opacity", "1");
    const { x, y, width, height } = await box(handle(page));
    // Chrome follows the protocol's pen hover with a mouse one, which a real tablet doesn't: only the pen's count
    await page.evaluate(() => {
      for (const type of ["pointerover", "pointerenter", "pointerout", "pointerleave"]) {
        window.addEventListener(
          type,
          (event) => {
            if ((event as PointerEvent).pointerType === "mouse") event.stopImmediatePropagation();
          },
          true,
        );
      }
    });
    await tablet.move(x + width / 2, y + height / 2, 4);
    await expect(shape).toHaveAttribute("data-swell", "1.00");
  });

  test("the handle takes presses 48px in from the edge of the safe area, and out over the safe area to the screen's edge", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    // A safe area on the handle's side, as in landscape on a phone with a notch
    await page.addStyleTag({ content: ":root { --safe-inset-right: 30px !important; }" });
    await expect
      .poll(async () =>
        Math.round((await box(page.locator(".feed-track"))).x + (await box(page.locator(".feed-track"))).width),
      )
      .toBe(viewport.width - 30);
    const handleBox = await box(handle(page));
    const y = handleBox.y + handleBox.height / 2;
    const takes = (x: number) =>
      page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".feed-handle"), { x, y });
    const safeEdge = viewport.width - 30;
    expect(await takes(viewport.width - 1)).toBe(true);
    expect(await takes(safeEdge + 15)).toBe(true);
    expect(await takes(safeEdge - 46)).toBe(true);
    expect(await takes(safeEdge - 52)).toBe(false);
  });

  test("with the screen rotated sideways on an iPhone (the page wider than the screen by its status bar), the handle beside the action buttons still takes presses", async ({
    page,
    request,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("app-state-local", JSON.stringify({ state: { viewportRotation: 270 }, version: 6 }));
    });
    // The page is as wide as the screen plus the status bar's inset (`env(safe-area-inset-top)`, 0 in Chromium), and
    // moved down half that: as `useViewportRotate.css` places it on an iPhone
    await page.addInitScript(() =>
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = `
        html.viewport-sideways, html.viewport-sideways body { width: calc(100svh + 50px) !important; }
        html.viewport-sideways { top: calc(50% + 25px) !important; }
      `;
        document.head.append(style);
      }),
    );
    await page.setViewportSize({ width: 400, height: 700 });
    await bootFeed(page, request, { pageSize: 2 });
    // The handle's at the top of the track (the rotated page's right edge, along the top of the screen), beside the
    // buttons. Its bar, where it's drawn, takes presses
    const bar = handle(page).locator(".handle-bar-shape");
    await expect
      .poll(async () => {
        const shape = await bar.boundingBox();
        if (!shape) return false;
        // Physical coordinates: the rotated page's right edge is the screen's top, its top the screen's left
        return page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".feed-handle"), {
          x: shape.x + shape.width * 0.8,
          y: shape.y + 4,
        });
      })
      .toBe(true);
  });

  test("where the handle's level with an action button, the button can still be pressed right to its edge", async ({
    page,
  }) => {
    // At the end of the channel the handle's at the bottom of the track, beside the action buttons
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await dragHandle(page, 0, viewport.height);
    await page.mouse.up();
    await expect.poll(() => currentIndex(page)).toBe(7);
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await expect(handle(page)).toHaveCSS("opacity", "1");

    const handleBox = await box(handle(page));
    // The stack's buttons, not the little ones previewing a folder's contents
    const buttons = currentSlide(page).locator(".ActionButtonStack .ActionButton:not(.folder *)");
    const beside: { x: number; y: number }[] = [];
    for (const button of await buttons.all()) {
      const buttonBox = await box(button);
      const middle = buttonBox.y + buttonBox.height / 2;
      if (
        middle > handleBox.y &&
        middle < handleBox.y + handleBox.height &&
        buttonBox.x + buttonBox.width > handleBox.x
      ) {
        beside.push({ x: buttonBox.x + buttonBox.width - 2, y: middle });
      }
    }
    expect(beside.length).toBeGreaterThan(0);
    await expect
      .poll(() =>
        page.evaluate(
          (points) => points.every(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".ActionButton")),
          beside,
        ),
      )
      .toBe(true);
    // Beside them, the handle still takes presses (with the UI shown: moving the mouse wakes it, if it's gone idle)
    await page.mouse.move(viewport.width / 2, viewport.height / 3);
    await expect(page.getByTestId("FeedOverview")).not.toHaveClass(/ui-hidden/);
    const bar = await box(handle(page).locator(".handle-bar-shape"));
    // (the bar's the outer 8px of its shape, on the screen's edge)
    const atBar = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".feed-handle"), {
      x: bar.x + bar.width - 4,
      y: beside[0].y,
    });
    expect(atBar).toBe(true);
  });

  test("dragging the handle moves it a little before the next item, held back as if by a rubber band", async ({
    page,
  }) => {
    const track = await box(page.locator(".feed-track"));
    const before = await box(handle(page));
    // An eighth of the way to the next of 8 items: not there yet, but it moves
    const step = (track.height - (await box(handle(page).locator(".handle-bar-shape"))).height) / 7;
    await dragHandle(page, 0, step / 4);
    await expect(page.getByTestId("FeedOverview--jump-bubble")).toContainText("1 of 8");
    await expect.poll(async () => (await box(handle(page))).y - before.y).toBeGreaterThan(1);
    expect((await box(handle(page))).y - before.y).toBeLessThan(step / 4);
    // Past half way it gives, and goes over to the next
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2 + step * 0.75, { steps: 5 });
    await expect(page.getByTestId("FeedOverview--jump-bubble")).toContainText("2 of 8");
    await page.mouse.up();
  });

  test("dragging the handle down shows where it would go, then jumps there, loaded or not", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await dragHandle(page, 0, viewport.height);
    const bubble = page.getByTestId("FeedOverview--jump-bubble");
    await expect(bubble).toContainText("8 of 8");
    // Not a pull: the panel hasn't been out, so there's no tab
    await expect(page.getByTestId("FeedOverview--tab")).toHaveCount(0);
    await page.mouse.up();

    await expect.poll(() => currentIndex(page)).toBe(7);
    await expect(currentSlide(page)).toContainText("Horizon Hush");
    await expect(bubble).toHaveCount(0);
  });

  test("pulling the handle in opens a column, centred on what's playing, and further the grid", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");

    await pullTo(page, 140);
    await expect(panel(page)).toBeVisible();
    // A strip one thumbnail wide, the playing item's outlined
    const strip = await box(panel(page));
    expect(strip.width).toBeLessThan(viewport.width / 2);
    await expect(currentTile(page)).toBeVisible();
    const stripTiles = await tiles(page).evaluateAll(
      (elements) => new Set(elements.map((element) => element.getBoundingClientRect().left)).size,
    );
    expect(stripTiles).toBe(1);

    await pullTo(page, viewport.width - 20);
    await expect.poll(async () => (await box(panel(page))).width).toBeGreaterThan(viewport.width - 2);
    await expect(page.getByRole("slider", { name: "Thumbnail size" })).toBeVisible();
    const gridColumns = await tiles(page).evaluateAll(
      (elements) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().left))).size,
    );
    expect(gridColumns).toBeGreaterThan(1);
  });

  test("pressed while it's still settling, without being dragged, it carries on to where it was going", async ({
    page,
  }) => {
    await pullTo(page, 200);
    const column = await settledWidth(page);
    await page.getByTestId("FeedOverview--backdrop").click({ position: { x: 5, y: 300 } });
    await expect(panel(page)).toHaveCount(0);

    // Pressed part way there from inside the page, as it settles in less time than Playwright's calls may take
    const pressedAt = await page.evaluate(async () => {
      const find = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      const press = (element: HTMLElement) => {
        for (const type of ["pointerdown", "pointerup"])
          element.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch", pointerId: 9 }));
      };
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = () => {}; // There's no real pointer to capture
      press(find("FeedOverview--handle")!);
      let width = 0;
      for (let frame = 0; frame < 60 && width < 40; frame++) {
        await new Promise(requestAnimationFrame);
        width = find("ThumbnailPanel")?.getBoundingClientRect().width ?? 0;
      }
      press(find("ThumbnailPanel")!);
      Element.prototype.setPointerCapture = capture;
      return width;
    });
    expect(pressedAt).toBeLessThan(column);

    expect(await settledWidth(page)).toBe(column);
  });

  test("pulled further it adds columns, keeping the thumbnails' size, and settles on the nearest", async ({ page }) => {
    await pullTo(page, 140);
    await expect(currentTile(page)).toBeVisible();
    await expect.poll(() => columnCount(page)).toBe(1);
    const oneColumn = await settledWidth(page);
    const thumbnailWidth = (await box(currentTile(page))).width;

    // Pulled about a column further (a column is about 210px)
    await dragHandle(page, -230, 0);
    await expect.poll(() => columnCount(page)).toBe(2);
    await page.mouse.up();
    expect(Math.round((await settledWidth(page)) - oneColumn)).toBe(Math.round(thumbnailWidth + 6));
    expect((await box(currentTile(page))).width).toBeCloseTo(thumbnailWidth, 0);
  });

  test("a pull is held to the nearest number of columns by a rubber band", async ({ page }) => {
    await pullTo(page, 140);
    await expect.poll(() => columnCount(page)).toBe(1);
    const settled = await settledWidth(page);

    // Pulled a little way: the panel moves, but less than the pointer
    await dragHandle(page, -60, 0);
    const held = (await settledWidth(page)) - settled;
    expect(held).toBeGreaterThan(5);
    expect(held).toBeLessThan(50);
    expect(await columnCount(page)).toBe(1);
    await page.mouse.up();
    await expect.poll(async () => (await box(panel(page))).width).toBe(settled);
  });

  test("pulled past half way to the next number of columns, it goes all the way there", async ({ page }) => {
    await pullTo(page, 140);
    await expect.poll(() => columnCount(page)).toBe(1);
    const oneColumn = await settledWidth(page);
    const columnWidth = (await box(currentTile(page))).width + 6;

    // Three fifths of the way to two columns, still held
    await dragHandle(page, -columnWidth * 0.6, 0);
    expect(Math.round((await settledWidth(page)) - oneColumn)).toBe(Math.round(columnWidth));
    await page.mouse.up();
  });

  test("while it's pulled about the thumbnails stay centred and evenly spaced", async ({ page }) => {
    await pullTo(page, 140);
    await dragHandle(page, -230, 0);
    await expect.poll(() => columnCount(page)).toBe(2);
    await page.mouse.up();
    await settledWidth(page);

    // Pulled a little further by its tab (two columns of 8 fit, so there's no scroll thumb), held short of three
    const tab = await box(page.getByTestId("FeedOverview--tab"));
    await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
    await page.mouse.down();
    await page.mouse.move(tab.x + tab.width / 2 - 40, tab.y + tab.height / 2, { steps: 8 });
    await settledWidth(page);
    const panelBox = await box(panel(page).locator(".thumbnail-panel-scroll"));
    const lefts = [
      ...new Set(
        await tiles(page).evaluateAll((elements) =>
          elements.map((element) => {
            const { left, right } = element.getBoundingClientRect();
            return JSON.stringify([left, right]);
          }),
        ),
      ),
    ]
      .map((json) => JSON.parse(json) as [number, number])
      .sort((a, b) => a[0] - b[0]);
    const spaces = [lefts[0][0] - panelBox.x, lefts[1][0] - lefts[0][1], panelBox.x + panelBox.width - lefts[1][1]];
    expect(spaces[0]).toBeGreaterThan(8);
    expect(spaces[1]).toBeCloseTo(spaces[0], 0);
    expect(spaces[2]).toBeCloseTo(spaces[0], 0);
    await page.mouse.up();
  });

  test("pushed in a little, the thumbnails keep their height and spaces, squeezed narrower", async ({ page }) => {
    await pullTo(page, 140);
    await dragHandle(page, -230, 0);
    await expect.poll(() => columnCount(page)).toBe(2);
    await page.mouse.up();
    await settledWidth(page);
    const tileBoxes = async () =>
      [
        ...new Set(
          await tiles(page).evaluateAll((elements) =>
            elements.slice(0, 2).map((element) => {
              const { left, width, height } = element.getBoundingClientRect();
              return JSON.stringify({ left, width, height });
            }),
          ),
        ),
      ]
        .map((json) => JSON.parse(json) as { left: number; width: number; height: number })
        .sort((a, b) => a.left - b.left);
    const before = await tileBoxes();

    // Pushed in by its tab, held short of dropping a column
    const tab = await box(page.getByTestId("FeedOverview--tab"));
    await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
    await page.mouse.down();
    await page.mouse.move(tab.x + tab.width / 2 + 40, tab.y + tab.height / 2, { steps: 8 });
    await settledWidth(page);
    expect(await columnCount(page)).toBe(2);
    const after = await tileBoxes();
    // Narrower, as tall, as far apart, and all in the panel
    expect(after[0].width).toBeLessThan(before[0].width - 5);
    expect(after[0].height).toBeCloseTo(before[0].height, 0);
    expect(after[1].left - (after[0].left + after[0].width)).toBeCloseTo(
      before[1].left - (before[0].left + before[0].width),
      0,
    );
    const scroll = await box(panel(page).locator(".thumbnail-panel-scroll"));
    expect(after[0].left).toBeGreaterThanOrEqual(scroll.x);
    await page.mouse.up();
  });

  test("a column has the grid's header too, its size slider changing the thumbnails' size", async ({ page }) => {
    await pullTo(page, 140);
    await expect(panel(page).locator(".panel-title")).toHaveText("All scenes");
    const slider = page.getByRole("slider", { name: "Thumbnail size" });
    await expect(slider).toBeVisible();
    // The channel and the position on the left, the size on the right, wrapping as it needs to, inside the column
    const header = await box(panel(page).locator(".ThumbnailPanelHeader"));
    const title = await box(panel(page).locator(".panel-title"));
    const position = await box(panel(page).locator(".panel-info"));
    const size = await box(panel(page).locator(".thumbnail-size"));
    expect(title.x - header.x).toBeLessThan(20);
    expect(position.x - header.x).toBeLessThan(title.width + 40);
    expect(header.x + header.width - (size.x + size.width)).toBeLessThan(20);
    expect(size.width).toBeLessThanOrEqual(160);
    // No ×: it closes by dragging it back, tapping beside it, or a thumbnail
    await expect(panel(page).getByRole("button", { name: "Close" })).toHaveCount(0);
    // Once it's settled: on its way out, the panel's narrower than the column, which is squeezed to fit it
    const panelWidth = await settledWidth(page);
    const before = (await box(currentTile(page))).width;

    // Dragging its knob changes the size, and doesn't pull the panel
    const knob = await box(slider);
    await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
    await page.mouse.down();
    await page.mouse.move(knob.x + knob.width / 2 + 30, knob.y + knob.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await box(currentTile(page))).width).toBeGreaterThan(before);
    // Still one column, wider by as much as the thumbnail, once it's settled
    expect(await columnCount(page)).toBe(1);
    const settled = await settledWidth(page);
    const grown = (await box(currentTile(page))).width - before;
    expect(Math.round(settled - panelWidth)).toBe(Math.round(grown));
  });

  test("with more than one channel, its name in the header is a menu of them, choosing one showing it, staying open", async ({
    page,
    request,
  }) => {
    await bootFeed(page, request, {
      channels: [allScenesChannel, allMarkersChannel],
      lastViewedChannelId: "all-scenes",
    });
    await pullTo(page, 140);
    // Its width's compared once a channel's chosen: settled, not on its way out
    await settledWidth(page);
    const toggle = panel(page).getByRole("button", { name: /Choose a channel/ });
    await expect(toggle).toHaveText(/^All scenes/);
    const list = panel(page).getByRole("list", { name: "Channels" });
    await expect(list).toBeHidden();

    await toggle.click();
    await expect(list).toBeVisible();
    await expect(list.getByRole("button")).toHaveText(["All scenes", "All markers"]);
    await expect(list.getByRole("button", { name: "All scenes" })).toHaveAttribute("aria-current", "true");
    // Over the thumbnails, inside the panel
    const [listBox, panelBox] = [await box(list), await box(panel(page))];
    expect(listBox.x).toBeGreaterThanOrEqual(panelBox.x - 1);
    expect(listBox.x + listBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);

    // Escape collapses it, leaving the panel open
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(panel(page)).toBeVisible();

    // Choosing another shows it, the panel staying open, as wide as it was
    const width = Math.round(panelBox.width);
    await toggle.click();
    await list.getByRole("button", { name: "All markers" }).click();
    await expect(panel(page).getByRole("button", { name: /Choose a channel/ })).toHaveText(/^All markers/);
    await expect(panel(page)).toBeVisible();
    expect(Math.round((await box(panel(page))).width)).toBe(width);
    await expect(tiles(page).first()).toBeVisible();
  });

  test("tapping beside the panel closes it, and the backdrop there darkens with the panel, not with the thumbnails' size", async ({
    page,
  }) => {
    await pullTo(page, 140);
    const backdrop = page.getByTestId("FeedOverview--backdrop");
    await settledWidth(page);
    const opacity = await backdrop.evaluate((element) => getComputedStyle(element).opacity);

    const slider = page.getByRole("slider", { name: "Thumbnail size" });
    await slider.focus();
    await page.keyboard.press("PageUp");
    await settledWidth(page);
    expect(await backdrop.evaluate((element) => getComputedStyle(element).opacity)).toBe(opacity);

    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await page.mouse.click(viewport.width / 4, viewport.height / 2);
    await expect(panel(page)).toHaveCount(0);
  });

  test("dragging the size slider resizes the thumbnails as it goes, saving the size once, when it stops", async ({
    page,
  }) => {
    await pullTo(page, 140);
    await settledWidth(page);
    // Kept on the device
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      document.body.dataset.saves = "0";
      Storage.prototype.setItem = function (key, value) {
        if (key === "app-state-local") document.body.dataset.saves = String(Number(document.body.dataset.saves) + 1);
        setItem.call(this, key, value);
      };
    });
    const saves = () => page.evaluate(() => Number(document.body.dataset.saves));
    const before = (await box(currentTile(page))).width;

    const knob = await box(page.getByRole("slider", { name: "Thumbnail size" }));
    await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
    await page.mouse.down();
    for (let step = 1; step <= 10; step++) {
      await page.mouse.move(knob.x + knob.width / 2 + step * 4, knob.y + knob.height / 2);
    }
    await expect.poll(async () => (await box(currentTile(page))).width).toBeGreaterThan(before);
    expect(await saves()).toBe(0);
    await page.mouse.up();

    await expect.poll(saves).toBe(1);
    await page.waitForTimeout(600);
    expect(await saves()).toBe(1);
  });

  test("a pin on the scroll bar shows where what's playing is once it's scrolled out of view, and scrolls back to it", async ({
    page,
  }) => {
    await pullTo(page, 140);
    await expect(currentTile(page)).toBeVisible();
    // Settled: while it settles, it keeps what's playing where it was, scrolling back to it
    await settledWidth(page);
    // Faded out while what's playing is in view
    const pin = page.getByTestId("FeedOverview--playing-pin");
    await expect(pin).not.toHaveClass(/shown/);
    await expect(pin).toHaveCSS("opacity", "0");

    // Scrolled to the end, what's playing (the first) is out of view: the pin's where the thumb's middle is with
    // it in view, at the top
    await panel(page)
      .locator(".thumbnail-panel-scroll")
      .evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
    await expect(pin).toHaveClass(/shown/);
    await expect(pin).toHaveCSS("opacity", "1");
    const track = await box(page.locator(".feed-track"));
    const thumb = await box(handle(page).locator(".handle-bar"));
    const pinBox = await box(pin);
    expect(Math.abs(pinBox.y + pinBox.height / 2 - (track.y + thumb.height / 2))).toBeLessThan(2);

    await pin.click();
    await expect(currentTile(page)).toBeInViewport();
    await expect(pin).not.toHaveClass(/shown/);
    await expect(pin).toHaveCSS("opacity", "0");
  });

  test("open, the handle is the panel's scroll thumb, as long as the part in view, and gone when it all fits", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    // One column of 8 is taller than the screen
    await pullTo(page, 140);
    await expect(handle(page)).toBeVisible();
    const track = await box(page.locator(".feed-track"));
    const scroll = await panel(page)
      .locator(".thumbnail-panel-scroll")
      .evaluate((element) => element.clientHeight / element.scrollHeight);
    expect(scroll).toBeLessThan(1);
    await expect
      .poll(async () => (await box(handle(page).locator(".handle-bar"))).height / track.height)
      .toBeCloseTo(scroll, 1);

    // Dragging it scrolls the panel
    const before = await panel(page)
      .locator(".thumbnail-panel-scroll")
      .evaluate((element) => element.scrollTop);
    await dragHandle(page, 0, track.height / 2);
    await page.mouse.up();
    expect(
      await panel(page)
        .locator(".thumbnail-panel-scroll")
        .evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(before);

    // The grid fits all 8, so there's nothing to scroll (the shortcut goes from a column to the grid)
    await page.keyboard.press("v");
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    await expect(handle(page)).toBeHidden();
  });

  test("the tab on the panel's edge opens the panel right out to the grid, or closes it, and inside the grid only closes it", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await pullTo(page, 140);
    await expect.poll(() => columnCount(page)).toBe(1);
    const tab = page.getByTestId("FeedOverview--tab");
    const expand = page.getByTestId("FeedOverview--expand");
    const collapse = page.getByTestId("FeedOverview--collapse");
    // On the panel's inner edge, sticking out of it, in the middle
    await settledWidth(page);
    const [tabBox, panelBox] = [await box(tab), await box(panel(page))];
    expect(Math.round(tabBox.x + tabBox.width - panelBox.x)).toBe(0);
    expect(Math.abs(tabBox.y + tabBox.height / 2 - viewport.height / 2)).toBeLessThan(2);
    // Between its halves, a grip, to show it can be dragged: tapped, it does nothing
    const grip = page.getByTestId("FeedOverview--grip");
    const [expandBox, gripBox, collapseBox] = [await box(expand), await box(grip), await box(collapse)];
    expect(expandBox.y + expandBox.height).toBeLessThanOrEqual(gripBox.y + 1);
    expect(gripBox.y + gripBox.height).toBeLessThanOrEqual(collapseBox.y + 1);
    await grip.click();
    await page.waitForTimeout(400);
    expect(await columnCount(page)).toBe(1);

    await expand.click();
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    // Filling the screen, it's inside the panel, against the other edge, and only closes it
    await expect(expand).toHaveCount(0);
    await expect(collapse).toBeVisible();
    expect(Math.round((await box(tab)).x)).toBe(0);

    await collapse.click();
    await expect(panel(page)).toHaveCount(0);
  });

  // The tab's gone once the panel's closed: dragged closed by it, the drag must still be followed, and end. A finger's
  // events go only to what it pressed, so they'd be lost with it
  for (const device of [
    { name: "a mouse", touch: false },
    { name: "a finger", touch: true },
  ] as const) {
    test.describe(`dragged by its tab with ${device.name}`, () => {
      test.use({ hasTouch: device.touch });

      test("dragged closed and back out without letting go, it opens again, and dragged closed it closes", async ({
        page,
      }) => {
        const viewport = page.viewportSize();
        if (!viewport) throw new Error("No viewport");
        await pullTo(page, 140);
        const width = await settledWidth(page);
        const grip = await box(page.getByTestId("FeedOverview--grip"));
        const at = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
        const finger = device.touch ? touchPointer(page) : mousePointer(page);
        await finger.down(at);
        await finger.moveTo({ x: viewport.width - 1, y: at.y }, { steps: 12 });
        await expect.poll(async () => (await box(panel(page))).width).toBeLessThan(5);
        // With no panel to come out of, it's see-through, as it goes when it's let go
        const tab = page.getByTestId("FeedOverview--tab");
        await expect(tab).toHaveAttribute("data-detached", "true");
        await expect(tab).toHaveCSS("opacity", "0.5");
        await finger.moveTo(at, { steps: 12 });
        await expect(tab).not.toHaveAttribute("data-detached");
        await expect(tab).toHaveCSS("opacity", "1");
        await finger.up();
        await expect.poll(async () => Math.round((await box(panel(page))).width)).toBe(Math.round(width));

        await finger.down(at);
        await finger.moveTo({ x: viewport.width - 1, y: at.y }, { steps: 12 });
        await finger.moveTo({ x: viewport.width - 1, y: viewport.height / 3 }, { steps: 4 });
        await finger.up();
        await expect(panel(page)).toHaveCount(0);
        await pullTo(page, 140);
        await expect.poll(() => columnCount(page)).toBe(1);
      });
    });
  }

  /** Drag the open panel closed by its tab's grip and, still holding it, wait for its shape to settle. Its shape before */
  async function dragTabClosed(page: Page, width = 140) {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    const tab = page.getByTestId("FeedOverview--tab");
    await pullTo(page, width);
    await settledWidth(page);
    const attached = await tab.locator(".edge-tab-fill").getAttribute("d");
    const grip = await box(page.getByTestId("FeedOverview--grip"));
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(viewport.width - 1, grip.y + grip.height / 2, { steps: 12 });
    await expect(tab).toHaveAttribute("data-detached", "true");
    await expect(tab).toHaveCSS("opacity", "0.5");
    await page.waitForTimeout(300);
    return attached;
  }

  test("dragged closed by its tab, against the screen's edge it keeps its shape, as if it came out of the screen", async ({
    page,
  }) => {
    const attached = await dragTabClosed(page);
    expect(await page.getByTestId("FeedOverview--tab").locator(".edge-tab-fill").getAttribute("d")).toBe(attached);
    await page.mouse.up();
    await expect(panel(page)).toHaveCount(0);
  });

  test("dragged closed by its tab inside a safe area, it's on nothing, so its sides turn in", async ({ page }) => {
    await page.addStyleTag({ content: ":root { --safe-inset-right: 30px !important; }" });
    await expect
      .poll(async () =>
        Math.round((await box(page.locator(".feed-track"))).x + (await box(page.locator(".feed-track"))).width),
      )
      .toBe(page.viewportSize()!.width - 30);
    // Pulled out from the safe area's edge
    const attached = await dragTabClosed(page, 140 + 30);
    expect(await page.getByTestId("FeedOverview--tab").locator(".edge-tab-fill").getAttribute("d")).not.toBe(attached);
    await page.mouse.up();
  });

  test("dragged with a pen, the thumbnails scroll, as with a mouse", async ({ page }) => {
    await pullTo(page, 140);
    await settledWidth(page);
    const scroller = panel(page).locator(".thumbnail-panel-scroll");
    const third = await box(tiles(page).nth(2));
    const tablet = await pen(page);
    await tablet.move(third.x + third.width / 2, third.y + third.height / 2);
    await tablet.down();
    await tablet.move(third.x + third.width / 2, third.y + third.height / 2 - 150, 10);
    expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
    await tablet.up();
    await page.waitForTimeout(300);
    expect(await currentIndex(page)).toBe(0);
  });

  test("dragged with a mouse, the thumbnails scroll, and letting go over one doesn't play it", async ({ page }) => {
    await pullTo(page, 140);
    await settledWidth(page);
    const scroller = panel(page).locator(".thumbnail-panel-scroll");
    const third = await box(tiles(page).nth(2));
    await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2);
    await page.mouse.down();
    await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2 - 150, { steps: 10 });
    expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
    await page.mouse.up();

    await page.waitForTimeout(300);
    await expect(panel(page)).toBeVisible();
    expect(await currentIndex(page)).toBe(0);
  });

  test("pinching the grid makes the thumbnails bigger, fitting fewer columns", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await pullTo(page, viewport.width - 20);
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    const columns = () =>
      tiles(page).evaluateAll(
        (elements) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().left))).size,
      );
    const before = await columns();

    // A trackpad's pinch comes as a wheel with Ctrl held
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -60);
    await page.keyboard.up("Control");

    await expect.poll(columns).toBeLessThan(before);
  });

  test("tapping a thumbnail plays it and closes the panel", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await pullTo(page, viewport.width - 20);
    const third = tiles(page).nth(2);
    await expect(third).not.toHaveClass(/loading/);
    await third.click();

    await expect(panel(page)).toHaveCount(0);
    await expect.poll(() => currentIndex(page)).toBe(2);
  });

  test("holding a thumbnail plays its preview in place, without playing the item", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await pullTo(page, viewport.width - 20);
    // Settled, so the thumbnail doesn't move from under the pointer
    await expect.poll(async () => (await box(panel(page))).width).toBe(viewport.width);
    const third = tiles(page).nth(2);
    await expect(third).toHaveAttribute("aria-label", /.+/);
    const { x, y, width, height } = await box(third);

    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect(page.getByTestId("FeedOverview--preview")).toBeVisible();
    expect(await page.getByTestId("FeedOverview--preview").evaluate((video: HTMLVideoElement) => video.muted)).toBe(
      true,
    );
    await page.mouse.up();

    await expect(page.getByTestId("FeedOverview--preview")).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    expect(await currentIndex(page)).toBe(0);
  });

  test("the grid pauses the video it covers, and closing it plays it again", async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await pullTo(page, viewport.width - 20);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(true);

    // Dragged back into the edge, by its header
    const title = await box(panel(page).locator(".panel-title"));
    await page.mouse.move(title.x + 10, title.y + title.height / 2);
    await page.mouse.down();
    await page.mouse.move(viewport.width, title.y + title.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  });

  test("looks right", async ({ page }, testInfo) => {
    const dir = process.env.E2E_SCREENSHOT_DIR;
    test.skip(!dir, "Only for looking at the overview by eye");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("No viewport");
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-closed.png` });
    await dragHandle(page, 0, viewport.height / 2);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-jump.png` });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await pullTo(page, 140);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-strip.png` });
    await pullTo(page, viewport.width - 20);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-grid.png` });
  });
});
