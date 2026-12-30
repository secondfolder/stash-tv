import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { setTvConfig } from "./helpers/stash";
import { currentSlide } from "./helpers/feed";
import { stoppedMoving } from "./helpers/layout";
import { startNewSceneFilter } from "./helpers/settings";
import { allScenesChannel } from "../helpers/all-media";

/**
 * E2E tests: the channel filter editor's columns, which need layout. The drawer widens into as many columns as the
 * fields need, up to two thirds of the screen, and they stay as many as the fields change.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

async function openEditor(page: Page, request: Parameters<typeof setTvConfig>[0]) {
  await setTvConfig(request, {
    channels: [{ id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] }],
    lastViewedChannelId: "alpha",
  });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await stoppedMoving(page.locator(".ChannelList"));
  await page
    .locator(".ChannelList .channel")
    .filter({ hasText: "Alpha Scenes" })
    .getByRole("button", { name: "Edit channel" })
    .click();
  await expect(page.locator(".FilterEditor")).toBeVisible();
}

/** How many columns the fields are in: how many places across the screen their lines start at */
function columns(page: Page) {
  return page
    .locator(".filter-editor-groups .filter-field")
    .evaluateAll((fields) => new Set(fields.map((field) => Math.round(field.getBoundingClientRect().left))).size);
}

test("the fields widen into columns, which stay as many as a field changes size", async ({ page, request }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openEditor(page, request);
  await expect.poll(() => columns(page)).toBe(3);

  // Adding a custom field adds a line to it, making it taller
  const customFields = page.locator('.filter-field[data-criterion="custom_fields"]');
  await customFields.getByLabel("Field").first().fill("mood");
  await customFields.getByLabel("Value").first().fill("calm");
  await customFields.getByRole("button", { name: "Add" }).click();
  await expect(customFields.locator(".custom-field-row")).toHaveCount(2);
  await stoppedMoving(customFields);
  expect(await columns(page)).toBe(3);
});

test("narrowing the window takes columns away, and widening it again gives them back", async ({ page, request }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openEditor(page, request);
  await expect.poll(() => columns(page)).toBe(3);

  await page.setViewportSize({ width: 1300, height: 1080 });
  await expect.poll(() => columns(page)).toBe(2);

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(() => columns(page)).toBe(3);
});

test("a heading is never left at a column's foot, and a group carrying on into a column says so", async ({
  page,
  request,
}) => {
  // Every field in three columns, which some groups carry on across
  await page.setViewportSize({ width: 2560, height: 1300 });
  await openEditor(page, request);
  await expect.poll(() => columns(page)).toBe(3);
  await stoppedMoving(page.locator(".filter-editor-groups"));

  const rows = await page.locator(".filter-editor-groups").evaluate((container) => {
    const groups = [...container.querySelectorAll(".field-group")];
    return [...container.querySelectorAll<HTMLElement>(".field-group-title, .filter-field")].map((row) => ({
      heading: row.matches(".field-group-title"),
      group: groups.indexOf(row.closest(".field-group")!),
      left: Math.round(row.getBoundingClientRect().left),
    }));
  });
  rows.forEach((row, index) => {
    if (!row.heading) return;
    // With its first fields (two, or as many as it has)
    for (const next of rows.slice(index + 1, index + 3).filter((next) => next.group === row.group)) {
      expect(next.left).toBe(row.left);
    }
  });
  const carriedOn = rows.filter(
    (row, index) =>
      index > 0 &&
      row.group >= 0 &&
      !row.heading &&
      rows[index - 1].group === row.group &&
      rows[index - 1].left !== row.left,
  );
  expect(carriedOn.length).toBeGreaterThan(0);
  const continued = page.locator(".field-group-continued[data-shown]");
  await expect(continued).toHaveCount(carriedOn.length);
  for (const [index, row] of carriedOn.entries()) {
    const box = (await continued.nth(index).boundingBox())!;
    expect(Math.round(box.x)).toBe(row.left);
    await expect(continued.nth(index)).toContainText("(continued)");
  }
});

test("the drawer shows there's more to scroll to once a field growing makes the fields overflow", async ({
  page,
  request,
}) => {
  // One column (a narrow screen), which every field of a markers filter fits in
  await page.setViewportSize({ width: 500, height: 1200 });
  await setTvConfig(request, {
    channels: [{ id: "beta", sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] }],
    lastViewedChannelId: "beta",
  });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await stoppedMoving(page.locator(".ChannelList"));
  await page
    .locator(".ChannelList .channel")
    .filter({ hasText: "Beta Markers" })
    .getByRole("button", { name: "Edit channel" })
    .click();
  await stoppedMoving(page.locator(".filter-editor-groups"));
  const body = page.locator(".SideDrawer .body");
  expect(await body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(false);
  await expect(body).not.toHaveClass(/bottom-overflowing/);

  // A field growing taller (as one does with more picked than fit on its line), without scrolling
  await page.locator('.filter-field[data-criterion="scenes"] .field-value').evaluate((value) => {
    const filler = document.createElement("div");
    filler.style.height = "800px";
    value.append(filler);
  });
  await expect.poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await expect(body).toHaveClass(/bottom-overflowing/);
});

/** @see docs/channels.md § "Previewing a channel being edited" */
test("the feed previewing the channel edited is beside the drawer, not under it, saying so in its middle", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1729, height: 1000 });
  await setTvConfig(request, {
    channels: [allScenesChannel, { id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] }],
    lastViewedChannelId: "all-scenes",
  });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await stoppedMoving(page.locator(".ChannelList"));
  await page
    .locator(".ChannelList .channel")
    .filter({ hasText: "Alpha Scenes" })
    .getByRole("button", { name: "Edit channel" })
    .click();
  const feedback = page.locator(".FeedbackOverlay");
  await expect(feedback).toHaveText("Previewing “Alpha Scenes”");
  await stoppedMoving(page.locator(".SideDrawer"));

  const drawer = (await page.locator(".SideDrawer").boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await page.locator(".VideoScroller").boundingBox())!;
      return Math.round(box.x + box.width);
    })
    .toBe(Math.round(drawer.x));
  const feed = (await page.locator(".VideoScroller").boundingBox())!;
  const notice = (await feedback.boundingBox())!;
  expect(Math.abs(notice.x + notice.width / 2 - (feed.x + feed.width / 2))).toBeLessThan(2);

  // Covered by the drawer again once it isn't editing
  await page.getByRole("button", { name: "Channels" }).click();
  await expect
    .poll(async () => Math.round((await page.locator(".VideoScroller").boundingBox())?.width ?? 0))
    .toBe(1729);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("the editor's header and footer: the name and finding a field on one line, the close button in the corner", async ({
  page,
  request,
}) => {
  // Three columns: room for both at their widest
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openEditor(page, request);
  await stoppedMoving(page.locator(".SideDrawer"));

  const name = (await page.locator(".filter-name").boundingBox())!;
  const find = (await page.locator(".filter-editor-find-bar").boundingBox())!;
  expect(Math.abs(name.y + name.height / 2 - (find.y + find.height / 2))).toBeLessThan(4);
  // Each only so wide, with the room left between them
  expect(find.x - (name.x + name.width)).toBeGreaterThan(32);

  // Wrapped onto two lines, the footer's buttons are level with the close button, at the bottom
  const footer = page.locator(".SideDrawer .footer");
  await footer.evaluate((element) => {
    (element.querySelector(".footer-buttons") as HTMLElement).style.maxWidth = "200px";
  });
  const close = (await page.getByTestId("SideDrawer--closeButton").boundingBox())!;
  const lastButton = (await footer.locator(".footer-buttons > *").last().boundingBox())!;
  const footerBox = (await footer.boundingBox())!;
  expect(footerBox.height).toBeGreaterThan(close.height * 2);
  expect(Math.abs(close.y + close.height - (lastButton.y + lastButton.height))).toBeLessThan(4);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("fields' controls: Duplicated's options in as many columns as fit, a date's picker button as tall as its box", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1729, height: 1000 });
  await openEditor(page, request);
  const duplicated = page.locator('.filter-field[data-criterion="duplicated"]');
  // Set, each has a button clearing it as well: still two columns, which still fit
  for (const yes of await duplicated.locator("label.btn", { hasText: "Yes" }).all()) await yes.click();
  await expect(duplicated.locator(".duplicated-option .field-clear")).toHaveCount(4);
  const options = await duplicated
    .locator(".duplicated-option")
    .evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().left)));
  expect(new Set(options).size).toBe(2);
  expect(
    await duplicated.locator(".DuplicatedEditor").evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);

  const date = page.locator('.filter-field[data-criterion="date"] .input-group');
  const input = (await date.locator("input").boundingBox())!;
  const button = (await date.locator("button").boundingBox())!;
  expect(button.height).toBe(input.height);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("a heading's never parted from its fields, even with few shown in the columns there were", async ({
  page,
  request,
}) => {
  // A wide screen, every field in several columns; then only the one set shown, in as many
  await page.setViewportSize({ width: 2560, height: 1300 });
  await setTvConfig(request, {
    channels: [{ id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] }],
    lastViewedChannelId: "alpha",
  });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await stoppedMoving(page.locator(".ChannelList"));
  await startNewSceneFilter(page);
  await stoppedMoving(page.locator(".filter-editor-groups"));
  await page.locator('.filter-field[data-criterion="stash_id_endpoint"] input').last().fill("abc");
  await page.getByText("Only show set").click();
  const stashId = page.locator('.filter-field[data-criterion="stash_id_endpoint"]');
  await expect(stashId).toBeVisible();
  await stoppedMoving(page.locator(".filter-editor-groups"));

  const heading = (await page.locator(".field-group-title", { hasText: "Metadata" }).boundingBox())!;
  const field = (await stashId.boundingBox())!;
  expect(Math.round(field.x)).toBe(Math.round(heading.x));
  await expect(page.locator(".field-group-continued[data-shown]")).toHaveCount(0);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("a field's editor opens in a popover pointing at its edit button, on screen, above it near the screen's foot", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1729, height: 1000 });
  await openEditor(page, request);
  await stoppedMoving(page.locator(".SideDrawer"));
  const tags = page.locator('.filter-field[data-criterion="tags"]');
  // What's picked opens it too
  await tags.getByText("Alpha").click();
  const popover = page.locator(".FilterFieldPopover");
  await expect(popover).toBeVisible();
  await stoppedMoving(popover);

  const box = (await popover.boundingBox())!;
  const pencil = (await tags.locator(".entity-edit").boundingBox())!;
  const arrow = (await popover.locator(".arrow").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(1000);
  expect(box.y + box.height).toBeLessThanOrEqual(pencil.y);
  expect(Math.abs(arrow.x + arrow.width / 2 - (pencil.x + pencil.width / 2))).toBeLessThan(2);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("a field's edit button is right after what's picked, or its name if nothing is, its clear button at the top of the line's end", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1729, height: 1000 });
  await openEditor(page, request);
  await stoppedMoving(page.locator(".SideDrawer"));

  // Many tags picked, over several lines (more of the chip shown, as far as the layout's concerned)
  const tags = page.locator('.filter-field[data-criterion="tags"]');
  await tags.evaluate((field) => {
    // Before the last thing shown (here "+ sub-tags"), which is kept with the pencil
    const chip = field.querySelector(".tag-item")!;
    const last = field.querySelector(".entity-last")!;
    for (let i = 0; i < 14; i++) {
      const more = chip.cloneNode(true) as HTMLElement;
      more.textContent = `Another tag ${i}`;
      last.before(more);
    }
  });
  const box = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!;
  const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
  const label = await box(tags.locator(".field-label"));
  const firstChip = await box(tags.locator(".tag-item").first());
  // The last thing shown: the chips, then "+ sub-tags"
  const lastChip = await box(tags.locator(".entity-last > :first-child"));
  const pencil = await box(tags.locator(".entity-edit"));
  const clear = await box(tags.locator(".field-clear"));
  const tagsField = await box(tags);
  const tagsPadding = await tags.evaluate((field) => parseFloat(getComputedStyle(field).paddingRight));
  expect(lastChip.y).toBeGreaterThan(firstChip.y + 40);
  // The pencil follows the last thing shown, on its line
  expect(Math.abs(middle(pencil) - middle(lastChip))).toBeLessThan(2);
  expect(pencil.x - (lastChip.x + lastChip.width)).toBeGreaterThanOrEqual(0);
  expect(pencil.x - (lastChip.x + lastChip.width)).toBeLessThan(10);
  // Never alone on a line, wherever the last thing shown ends: widened a step at a time, across a line's end, the
  // pencil goes with it (in CI's fonts it once wrapped onto a line of its own)
  const offsets = await tags.evaluate((field) => {
    const last = field.querySelector<HTMLElement>(".entity-last > :first-child")!;
    const pencil = field.querySelector<HTMLElement>(".entity-edit")!;
    const middle = (element: HTMLElement) => {
      const { y, height } = element.getBoundingClientRect();
      return y + height / 2;
    };
    const found: number[] = [];
    for (let pad = 0; pad <= 300; pad += 5) {
      last.style.paddingRight = `${pad}px`;
      found.push(Math.abs(middle(pencil) - middle(last)));
    }
    last.style.paddingRight = "";
    return found;
  });
  expect(Math.max(...offsets)).toBeLessThan(2);
  // The name, the first line picked and the clear button along the top, the clear button at its end
  expect(Math.abs(middle(firstChip) - middle(label))).toBeLessThan(2);
  expect(Math.abs(middle(clear) - middle(label))).toBeLessThan(2);
  expect(Math.abs(clear.x + clear.width - (tagsField.x + tagsField.width - tagsPadding))).toBeLessThan(2);

  // Nothing's picked: right after its name (or the modifier beside it)
  const studios = page.locator('.filter-field[data-criterion="studios"]');
  const beforePencil = await box(studios.locator(".field-modifier, .field-label").last());
  const studiosPencil = await box(studios.locator(".entity-edit"));
  expect(studiosPencil.x - (beforePencil.x + beforePencil.width)).toBeLessThan(20);
  expect(studiosPencil.x).toBeGreaterThan(beforePencil.x + beforePencil.width - 1);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("a changed field's dot is level with its name, not the middle of a field over several lines", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1729, height: 1000 });
  await openEditor(page, request);
  await stoppedMoving(page.locator(".SideDrawer"));

  const duplicated = page.locator('.filter-field[data-criterion="duplicated"]');
  await duplicated.getByRole("radiogroup", { name: "PHash" }).getByText("Yes").click();
  const dot = duplicated.locator(".changed-dot");
  await expect(dot).toBeVisible();
  const dotBox = (await dot.boundingBox())!;
  const label = (await duplicated.locator(".field-label").first().boundingBox())!;
  const field = (await duplicated.boundingBox())!;
  expect(field.height).toBeGreaterThan(50);
  expect(Math.abs(dotBox.y + dotBox.height / 2 - (label.y + label.height / 2))).toBeLessThan(2);
  // In the margin, left of the name
  expect(dotBox.x + dotBox.width).toBeLessThanOrEqual(label.x);
  expect(dotBox.x).toBeGreaterThanOrEqual(field.x);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("Galleries' picker is below its name, the name's box as tall as the others, and Revert level with the buttons' last line", async ({
  page,
  request,
}) => {
  // One column, its footer's buttons wrapping onto two lines
  await page.setViewportSize({ width: 500, height: 900 });
  await openEditor(page, request);
  await stoppedMoving(page.locator(".SideDrawer"));

  const galleries = page.locator('.filter-field[data-criterion="galleries"]');
  const name = (await galleries.locator(".field-label").boundingBox())!;
  const picker = (await galleries.locator(".field-value").boundingBox())!;
  expect(picker.y).toBeGreaterThanOrEqual(name.y + name.height);

  const nameBox = (await page.locator(".filter-name input").boundingBox())!;
  const findBox = (await page.locator(".SearchInput input").boundingBox())!;
  expect(Math.abs(nameBox.height - findBox.height)).toBeLessThan(1);

  const revert = (await page.getByRole("button", { name: "Revert" }).boundingBox())!;
  const saveAsNew = (await page.getByRole("button", { name: "Save as new filter" }).boundingBox())!;
  const update = (await page.getByRole("button", { name: /^Update/ }).boundingBox())!;
  expect(saveAsNew.y).toBeGreaterThan(update.y + update.height - 1);
  expect(Math.abs(revert.y + revert.height - (saveAsNew.y + saveAsNew.height))).toBeLessThan(2);
});

/** @see docs/channels.md § "Editing a channel's filter" */
test("a new channel's button copying a filter is on the way back's line, at the other end, above its name", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1729, height: 1000 });
  await setTvConfig(request, {
    channels: [{ id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] }],
    lastViewedChannelId: "alpha",
  });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await stoppedMoving(page.locator(".ChannelList"));
  await startNewSceneFilter(page);
  await stoppedMoving(page.locator(".SideDrawer"));

  const header = page.locator(".ChannelFilterEditorHeader");
  const headerBox = (await header.boundingBox())!;
  const back = (await header.getByRole("button", { name: "Channels" }).boundingBox())!;
  const copy = header.getByRole("button", { name: "Copy existing filter" });
  const copyBox = (await copy.boundingBox())!;
  const name = (await header.locator(".filter-name").boundingBox())!;
  expect(Math.abs(back.y + back.height / 2 - (copyBox.y + copyBox.height / 2))).toBeLessThan(4);
  expect(Math.abs(back.x - headerBox.x)).toBeLessThan(2);
  expect(Math.abs(copyBox.x + copyBox.width - (headerBox.x + headerBox.width))).toBeLessThan(2);
  expect(copyBox.y + copyBox.height).toBeLessThan(name.y);
  // Nothing's left of the filter type choice it had
  await expect(header.getByRole("button", { name: "Scene Filter" })).toHaveCount(0);

  // Its list of filters opens below it, on screen
  await copy.click();
  const popover = page.locator(".CopyFilterPopover");
  await expect(popover.getByRole("button", { name: "Alpha Scenes" })).toBeVisible();
  await stoppedMoving(popover);
  const popoverBox = (await popover.boundingBox())!;
  expect(popoverBox.y).toBeGreaterThan(copyBox.y + copyBox.height - 1);
  expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(1729);
});
