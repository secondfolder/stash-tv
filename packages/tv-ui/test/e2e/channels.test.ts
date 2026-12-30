import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { createSceneFilters, destroySavedFilters, setTvConfig } from "./helpers/stash";
import { box, currentSlide } from "./helpers/feed";
import { stoppedMoving } from "./helpers/layout";
import { allScenesChannel } from "../helpers/all-media";

/**
 * E2E tests: reordering channels in the Settings tab, which needs pointer events and layout.
 *
 * @see docs/channels.md § "Settings UI"
 */

/** The channels listed in the settings panel, as their names: the saved ones, then the temporary ones */
function listedChannels(page: Page) {
  return page.locator(".ChannelList .channel .channel-name");
}

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

/** Drags the channel listed with the name by its handle to the middle of the other's row, calling `atEnd` before letting go */
async function dragChannel(page: Page, name: string, ontoName: string, atEnd?: () => Promise<void>) {
  const channel = (channelName: string) =>
    page.locator(".ChannelList .channel").filter({ has: page.locator(".channel-name", { hasText: channelName }) });
  const handleBox = await box(channel(name).locator(".drag-handle svg"));
  const targetBox = await box(channel(ontoName));
  const x = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  const endY = targetBox.y + targetBox.height / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(x, startY + ((endY - startY) * step) / 20);
    await page.waitForTimeout(20);
  }
  await atEnd?.();
  await page.mouse.up();
}

// @see docs/channels.md § "Temporary channels"
test("reorders the temporary channels among themselves, apart from the saved ones", async ({ page, request }) => {
  await setTvConfig(request, {
    channels: [allScenesChannel],
    lastViewedChannelId: "all-scenes",
  });
  await page.goto("/");
  // Two temporary channels: one from the first scene's tag's popover, then Stash's "All Markers" filter, watched for now
  await currentSlide(page).getByRole("button", { name: "Show scene info" }).click();
  await currentSlide(page).getByTestId("MediaSlide--sceneInfo").getByRole("link", { name: "Beta" }).click();
  await page.getByRole("dialog", { name: "Beta" }).getByRole("button", { name: "Show scenes with this tag" }).click();
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Add channel", exact: true }).click();
  await page.locator(".AddChannelDialog").getByRole("button", { name: "Markers", exact: true }).click();
  await page.locator(".AddChannelDialog").getByRole("button", { name: "Watch All Markers for now" }).click();
  await expect(listedChannels(page)).toHaveText(["All scenes", "Beta", "All Markers"]);
  await expect(page.locator(".ChannelList .temporary-channels .channel-name")).toHaveText(["Beta", "All Markers"]);
  await stoppedMoving(page.locator(".ChannelList")); // The settings panel's finished sliding in

  await dragChannel(page, "Beta", "All Markers");

  await expect(listedChannels(page)).toHaveText(["All scenes", "All Markers", "Beta"]);
  await expect(page.locator(".ChannelList .temporary-channels .channel-name")).toHaveText(["All Markers", "Beta"]);
});

// @see docs/action-buttons.md § "Settings Integration"
test("saves the channels' new order once, when the one dragged is let go", async ({ page, request }) => {
  const channels = ["One", "Two", "Three", "Four"].map((name) => ({
    id: name,
    sources: [{ type: "item-list", entityType: "scene", name, ids: ["scene-5"] }],
  }));
  await setTvConfig(request, { channels, lastViewedChannelId: "One" });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await expect(listedChannels(page)).toHaveText(["One", "Two", "Three", "Four"]);
  await stoppedMoving(page.locator(".ChannelList"));
  const savedOrders: string[] = [];
  page.on("request", (sent) => {
    const body = sent.postData();
    if (!body?.includes("mutation ConfigurePlugin")) return;
    const order = ["One", "Two", "Three", "Four"].sort((a, b) => body.indexOf(`"${a}`) - body.indexOf(`"${b}`));
    savedOrders.push(order.join(" "));
  });

  await dragChannel(page, "One", "Four", async () => {
    await expect(listedChannels(page)).not.toHaveText(["One", "Two", "Three", "Four"]); // It's moved in the list…
    expect(savedOrders).toEqual([]); // …but only there, so far
  });

  await expect(listedChannels(page)).toHaveText(["Two", "Three", "Four", "One"]);
  await expect.poll(() => savedOrders).toHaveLength(1);
  await page.reload();
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await expect(listedChannels(page)).toHaveText(["Two", "Three", "Four", "One"]);
  expect(savedOrders).toHaveLength(1);
});

/**
 * Records the dialog's row for the filter's top on every frame, from now until `stop()`, relative to the list's top (the
 * dialog's body could scroll)
 */
async function recordRowTops(page: Page, name: string) {
  await page.evaluate((name) => {
    const tops: number[] = [];
    (window as unknown as { rowTops: number[] }).rowTops = tops;
    const record = () => {
      const list = document.querySelector(".AddChannelDialog .existing-filters");
      const row = [...document.querySelectorAll(".AddChannelDialog .existing-filter")].find(
        (element) => element.querySelector(".existing-filter-name")?.textContent === name,
      );
      if (list && row) tops.push(row.getBoundingClientRect().top - list.getBoundingClientRect().top);
      if ((window as unknown as { rowTops?: number[] }).rowTops === tops) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  }, name);
  return {
    stop: () =>
      page.evaluate(() => {
        const w = window as unknown as { rowTops?: number[] };
        const tops = w.rowTops!;
        delete w.rowTops;
        return tops;
      }),
  };
}

/** The names of the dialog's filters, in order */
function dialogFilterNames(page: Page) {
  return page.locator(".AddChannelDialog .existing-filter-name");
}

// @see docs/channels.md § "Adding a channel"
test("the Add channel dialog's filters slide below the rest once they're added as channels, and back once removed", async ({
  page,
  request,
}) => {
  const ids = await createSceneFilters(request, ["Beach", "City", "Desert"]);
  try {
    await setTvConfig(request, {
      channels: [allScenesChannel, { id: "alpha", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] }],
      lastViewedChannelId: "all-scenes",
    });
    await page.goto("/");
    await currentSlide(page).getByRole("button", { name: "Settings" }).click();
    await stoppedMoving(page.locator(".ChannelList"));
    await page.getByRole("button", { name: "Add channel", exact: true }).click();
    const dialog = page.locator(".AddChannelDialog .modal-content");
    await expect(dialogFilterNames(page)).toHaveText(["All Scenes", "Beach", "City", "Desert", "Alpha Scenes"]);
    await stoppedMoving(dialog);

    // Added: below the rest (after "Alpha Scenes", a channel already), getting there by way of the places between
    let recording = await recordRowTops(page, "Beach");
    await page.getByRole("button", { name: "Add Beach as a channel" }).click();
    await expect(dialogFilterNames(page)).toHaveText(["All Scenes", "City", "Desert", "Alpha Scenes", "Beach"]);
    await stoppedMoving(dialog);
    let tops = await recording.stop();
    let [from, to] = [tops[0], tops[tops.length - 1]];
    expect(to).toBeGreaterThan(from + 60);
    expect(
      tops.some((top) => top > from + 10 && top < to - 10),
      `slid from ${from} to ${to}: ${tops.join(", ")}`,
    ).toBe(true);
    // Only ever down, and never past where it goes
    expect(tops.every((top, i) => i === 0 || top >= tops[i - 1] - 0.5)).toBe(true);

    // Removed: back among the rest, in its place by name
    recording = await recordRowTops(page, "Beach");
    await page.getByRole("button", { name: "Remove Beach as a channel" }).click();
    await expect(dialogFilterNames(page)).toHaveText(["All Scenes", "Beach", "City", "Desert", "Alpha Scenes"]);
    await stoppedMoving(dialog);
    tops = await recording.stop();
    [from, to] = [tops[0], tops[tops.length - 1]];
    expect(to).toBeLessThan(from - 60);
    expect(
      tops.some((top) => top < from - 10 && top > to + 10),
      `slid from ${from} to ${to}: ${tops.join(", ")}`,
    ).toBe(true);
  } finally {
    await destroySavedFilters(request, ids);
  }
});
