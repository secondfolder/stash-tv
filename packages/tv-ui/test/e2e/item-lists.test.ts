import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { setTvConfig } from "./helpers/stash";
import { box, currentSlide } from "./helpers/feed";
import { stoppedMoving } from "./helpers/layout";
import { allScenesChannel } from "../helpers/all-media";

/**
 * E2E tests: reordering a list of scenes in the list editor, as rows and as a grid, which needs pointer events and
 * layout.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

const listChannel = {
  id: "my-list",
  sources: [{ type: "item-list", entityType: "scene", name: "My list", ids: ["scene-5", "scene-8", "scene-2"] }],
};

/** The list editor's items' titles, in order, as rows or tiles */
function listedItems(page: Page) {
  return page.locator(".ItemListEditorBody").locator(".list-item .item-title, .grid-item .item-title");
}

/** Drags by the handle to the middle of the target, in steps, calling `midway` halfway there */
async function drag(
  page: Page,
  handle: Locator,
  target: Locator,
  midway?: (pointer: { x: number; y: number }) => Promise<void>,
) {
  const from = await box(handle);
  const to = await box(target);
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(start.x + ((end.x - start.x) * step) / 20, start.y + ((end.y - start.y) * step) / 20);
    await page.waitForTimeout(20);
    if (step === 10) await midway?.({ x: start.x + (end.x - start.x) / 2, y: start.y + (end.y - start.y) / 2 });
  }
  await page.mouse.up();
}

async function openListEditor(page: Page) {
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  const row = page
    .locator(".ChannelList .channel")
    .filter({ has: page.locator(".channel-name", { hasText: "My list" }) });
  await row.getByRole("button", { name: "Edit channel" }).click();
  await expect(listedItems(page)).toHaveText(["Ember Evening", "Horizon Hush", "Blueprint Boulevard"]);
  await stoppedMoving(page.locator(".ItemListEditorBody")); // The settings panel's finished sliding in
}

test("reorders a list by dragging its rows", async ({ page, request }) => {
  await setTvConfig(request, { channels: [allScenesChannel, listChannel], lastViewedChannelId: "my-list" });
  await openListEditor(page);

  const row = (title: string) => page.locator(".ItemListEditorBody .list-item").filter({ hasText: title });
  await drag(page, row("Ember Evening").locator(".drag-handle svg"), row("Blueprint Boulevard"));

  await expect(listedItems(page)).toHaveText(["Horizon Hush", "Blueprint Boulevard", "Ember Evening"]);
  // The feed shows it in its new order
  await expect(currentSlide(page)).toHaveAttribute("data-scene-id", "scene-8");
});

test("reorders a list by dragging its thumbnails in the grid, a ghost showing where one goes", async ({
  page,
  request,
}) => {
  await setTvConfig(request, { channels: [allScenesChannel, listChannel], lastViewedChannelId: "my-list" });
  await openListEditor(page);
  await page.getByRole("button", { name: "Grid" }).click();
  await expect(page.locator(".ItemListEditorBody .grid-item")).toHaveCount(3);
  await stoppedMoving(page.locator(".ItemListEditorBody"));

  const tile = (title: string) => page.locator(".ItemListEditorBody .grid-item").filter({ hasText: title });
  // Dragged by its thumbnail: there's no handle
  await expect(page.locator(".ItemListEditorBody .grid-item .drag-handle")).toHaveCount(0);
  await drag(page, tile("Blueprint Boulevard").locator(".item-thumbnail"), tile("Ember Evening"), async (pointer) => {
    // The tile follows the pointer, and its faded ghost is in the place it'll go
    const dragged = await box(tile("Blueprint Boulevard"));
    expect(pointer.x).toBeGreaterThan(dragged.x);
    expect(pointer.x).toBeLessThan(dragged.x + dragged.width);
    const ghost = page.locator(".ItemListEditorBody .grid-ghost");
    await expect(ghost).toBeVisible();
    await expect(ghost).toHaveCSS("filter", /opacity/);
  });

  await expect(listedItems(page)).toHaveText(["Blueprint Boulevard", "Ember Evening", "Horizon Hush"]);
  await expect(page.locator(".ItemListEditorBody .item-number")).toHaveText(["1", "2", "3"]);
  // Once it's slid into its place, the ghost's gone
  await expect(page.locator(".ItemListEditorBody .grid-ghost")).toHaveCount(0);
  // Letting go wasn't a click on what it was let go over: the feed's still on the list's first scene, now Blueprint
  // Boulevard, rather than jumping
  await expect(currentSlide(page)).toHaveAttribute("data-scene-id", "scene-2");
});

const longList = {
  ...listChannel,
  sources: [
    {
      ...listChannel.sources[0],
      ids: ["scene-1", "scene-2", "scene-3", "scene-4", "scene-5", "scene-6", "scene-7", "scene-8"],
    },
  ],
};

async function openLongList(
  page: Page,
  request: Parameters<typeof setTvConfig>[0],
  viewport: { width: number; height: number },
) {
  await setTvConfig(request, { channels: [allScenesChannel, longList], lastViewedChannelId: "my-list" });
  await page.setViewportSize(viewport);
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  const row = page
    .locator(".ChannelList .channel")
    .filter({ has: page.locator(".channel-name", { hasText: "My list" }) });
  await row.getByRole("button", { name: "Edit channel" }).click();
  await expect(page.locator(".ItemListEditorBody .item-list-rows > .grid-item")).toHaveCount(8);
}

const drawerWidth = async (page: Page) =>
  Math.round((await page.locator(".SettingsPanel .content").boundingBox())?.width ?? 0);

test("widens the drawer into columns, as the filter editor does, the box adding to the list in the last", async ({
  page,
  request,
}) => {
  // Room for three columns in two thirds of the screen
  await openLongList(page, request, { width: 1900, height: 500 });
  const rows = page.locator(".ItemListEditorBody .item-list-rows > .grid-item");
  await expect.poll(() => drawerWidth(page)).toBeGreaterThan(1200);
  await expect.poll(() => drawerWidth(page)).toBeLessThan(1250);
  await stoppedMoving(page.locator(".ItemListEditorBody"));

  // The rows in two of them, left to right a line at a time
  const boxes = await rows.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, top, right } = element.getBoundingClientRect();
      return { left: Math.round(left), top: Math.round(top), right: Math.round(right) };
    }),
  );
  expect(boxes[1].top).toBe(boxes[0].top);
  expect(boxes[1].left).toBeGreaterThan(boxes[0].left);
  expect(boxes[2].left).toBe(boxes[0].left);
  expect(boxes[2].top).toBeGreaterThan(boxes[0].top);
  // Shaded as a checkerboard: no two side by side, or one above the other, alike
  const backgrounds = await rows.evaluateAll((elements) =>
    elements.slice(0, 4).map((element) => getComputedStyle(element).backgroundColor),
  );
  expect(backgrounds[1]).not.toBe(backgrounds[0]);
  expect(backgrounds[2]).not.toBe(backgrounds[0]);
  expect(backgrounds[3]).toBe(backgrounds[0]);
  // Adding to the list in the last, beside them
  const add = await box(page.locator(".ItemListEditorBody .add-items"));
  expect(add.x).toBeGreaterThan(Math.max(...boxes.map((row) => row.right)));
  expect(Math.round(add.y)).toBeLessThanOrEqual(boxes[0].top);
  await expect(rows.last()).toBeInViewport({ ratio: 1 });

  // Dragged across into the other column and down, a row goes where it's let go
  const rowTitled = (title: string) => rows.filter({ hasText: title });
  await drag(page, rowTitled("Aurora Ascending").locator(".item-title"), rowTitled("Foothill Flight"));
  await expect(listedItems(page).first()).toHaveText("Blueprint Boulevard");
  await expect(rows.nth(5)).toContainText("Aurora Ascending");

  // The grid fits more thumbnails on a row in them
  await page.getByRole("button", { name: "Grid" }).click();
  await expect(page.locator(".ItemListEditorBody .item-grid > .grid-item")).toHaveCount(8);
  await expect.poll(() => drawerWidth(page)).toBeGreaterThan(800);
});

test("puts the box adding to the list in a column of its own wherever there's room for one, however short the list", async ({
  page,
  request,
}) => {
  await setTvConfig(request, { channels: [allScenesChannel, listChannel], lastViewedChannelId: "my-list" });
  await page.setViewportSize({ width: 1600, height: 900 });
  await openListEditor(page);
  // Three rows, which would fit in one column with it below them
  await expect.poll(() => drawerWidth(page)).toBeGreaterThan(800);
  await stoppedMoving(page.locator(".ItemListEditorBody"));
  const rows = await box(page.locator(".ItemListEditorBody .list-items"));
  const add = await box(page.locator(".ItemListEditorBody .add-items"));
  expect(add.x).toBeGreaterThan(rows.x + rows.width);

  // Without room for two, it's below them
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect.poll(() => drawerWidth(page)).toBeLessThan(450);
  await stoppedMoving(page.locator(".ItemListEditorBody"));
  expect((await box(page.locator(".ItemListEditorBody .add-items"))).y).toBeGreaterThan(
    (await box(page.locator(".ItemListEditorBody .list-items"))).y,
  );
});

test("keeps the box adding to the list at the top, beside it, as the list is scrolled", async ({ page, request }) => {
  // Room for two columns: the list in one, too long for it, and the box adding to it in the other
  await openLongList(page, request, { width: 1600, height: 500 });
  await expect.poll(() => drawerWidth(page)).toBeGreaterThan(800);
  await stoppedMoving(page.locator(".ItemListEditorBody"));
  const body = page.locator(".SettingsPanel .content .body");
  const bar = page.locator(".ItemListEditorBody .add-items-bar");
  const barTop = (await box(bar)).y;

  await body.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect.poll(async () => await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(50);
  expect(Math.abs((await box(bar)).y - barTop)).toBeLessThan(2);
  await expect(
    page.getByRole("searchbox", { name: "Find scenes to add" }).or(page.getByLabel("Find scenes to add")),
  ).toBeInViewport();
});
