import type { APIRequestContext, Page } from "@playwright/test";
import { graphql, setTvConfig } from "./helpers/stash";
import { bootFeed, pauseCurrentVideo, seekCurrentVideo, videoState, waitForPlayback } from "./helpers/gestures";
import { box, currentIndex, currentSlide } from "./helpers/feed";
import { expect, test } from "./helpers/test";
import { allMarkersChannel } from "../helpers/all-media";

/**
 * E2E: looping part of a video, chosen by holding the loop button: a marker, or a stretch between two pins.
 *
 * @see docs/video-player.md § "Looping part of a video"
 */

/** The first slide (the newest scene), 12s long */
const firstSceneId = "scene-7";
const duration = 12;

let markerIds: string[] = [];

async function createMarker(request: APIRequestContext, title: string, seconds: number, end_seconds: number | null) {
  const data = await graphql(
    request,
    `mutation ($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }`,
    { input: { title, seconds, end_seconds, scene_id: firstSceneId, primary_tag_id: "tag-alpha" } },
  );
  markerIds.push(data.sceneMarkerCreate.id);
}

const loopButton = (page: Page, name: string | RegExp = /loop/i) =>
  currentSlide(page).locator(".ActionButton.loop").getByRole("button", { name });
const panel = (page: Page) => page.locator(".PopoverPanel.action-button-loop");
const pin = (page: Page, edge: "start" | "end") => currentSlide(page).getByRole("slider", { name: `Loop ${edge}` });
const pinTime = async (page: Page, edge: "start" | "end") =>
  Number(await pin(page, edge).getAttribute("aria-valuenow"));
const currentTime = async (page: Page) => (await videoState(currentSlide(page))).currentTime;

async function openPanel(page: Page) {
  const { x, y, width, height } = await box(loopButton(page));
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await expect(panel(page)).toBeVisible();
  await page.mouse.up();
}

/** Drag a pin to `seconds` along the progress bar */
async function dragPin(page: Page, edge: "start" | "end", seconds: number) {
  const duration = Number(await pin(page, "end").getAttribute("aria-valuemax"));
  const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
  const { x, y, width, height } = await box(pin(page, edge));
  const from = { x: x + width / 2, y: y + height / 2 };
  const by = ((seconds - (await pinTime(page, edge))) / duration) * bar.width;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by / 2, from.y);
  await page.mouse.move(from.x + by, from.y);
  await page.mouse.up();
  await expect(pin(page, edge)).not.toHaveClass(/dragging/);
}

/** Every time the current video is at over `ms`, as it plays */
const timesOver = (page: Page, ms: number) =>
  currentSlide(page)
    .locator("video")
    .first()
    .evaluate(async (video: HTMLVideoElement, ms) => {
      const times: number[] = [];
      const interval = setInterval(() => times.push(video.currentTime), 30);
      await new Promise((resolve) => setTimeout(resolve, ms));
      clearInterval(interval);
      return times;
    }, ms);

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
  for (const id of markerIds) await graphql(request, `mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }`, { id });
  markerIds = [];
});

const buttons = { actionButtonStackConfig: [{ id: "loop", type: "button", buttonType: "loop", pinned: false }] };

test.describe("Looping a marker", () => {
  test.beforeEach(async ({ page, request }) => {
    await createMarker(request, "Covering", 3, 5);
    await createMarker(request, "Later", 8, 9);
    // Without an end it lasts 20s, so to the end of the scene
    await createMarker(request, "Endless", 2, null);
    await bootFeed(page, request, buttons);
    await pauseCurrentVideo(page);
  });

  test("offers the markers covering where the video is, those without an end for their default length", async ({
    page,
  }) => {
    await seekCurrentVideo(page, 4);
    await openPanel(page);
    await expect(panel(page).getByRole("button")).toHaveText([/Endless/, /Covering/, /Manual loop/]);

    await page.mouse.click(200, 200);
    await expect(panel(page)).toBeHidden();
    await seekCurrentVideo(page, 6);
    await openPanel(page);
    await expect(panel(page).getByRole("button")).toHaveText([/Endless/, /Manual loop/]);
  });

  test("plays only the marker, over and over, until the button is tapped", async ({ page }) => {
    await seekCurrentVideo(page, 4);
    await openPanel(page);
    await panel(page)
      .getByRole("button", { name: /Covering/ })
      .click();
    await expect(panel(page)).toBeHidden();
    await expect(loopButton(page, "Stop looping marker")).toBeVisible();

    await currentSlide(page)
      .locator("video")
      .first()
      .evaluate((video: HTMLVideoElement) => video.play());
    const times = await timesOver(page, 4500);
    expect(Math.min(...times)).toBeGreaterThanOrEqual(2.9);
    expect(Math.min(...times)).toBeLessThan(3.5);
    expect(Math.max(...times)).toBeLessThan(5.6);

    await loopButton(page).click();
    await expect(loopButton(page, "Loop scene")).toBeVisible();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(6);
  });

  test("a loop to the very end of the video goes back to its own start", async ({ page }) => {
    await seekCurrentVideo(page, 10.5);
    await openPanel(page);
    await panel(page)
      .getByRole("button", { name: /Endless/ })
      .click();
    await currentSlide(page)
      .locator("video")
      .first()
      .evaluate((video: HTMLVideoElement) => video.play());

    const times = await timesOver(page, 3500);
    expect(Math.min(...times)).toBeGreaterThanOrEqual(1.9);
    expect(Math.min(...times)).toBeLessThan(3);
    expect(await currentIndex(page)).toBe(0);
    expect((await videoState(currentSlide(page))).paused).toBe(false);
  });
});

test.describe("A manual loop", () => {
  test.beforeEach(async ({ page, request }) => {
    await bootFeed(page, request, buttons);
    await pauseCurrentVideo(page);
    await seekCurrentVideo(page, 6);
    await openPanel(page);
    await panel(page).getByRole("button", { name: "Manual loop" }).click();
    await expect(panel(page)).toBeHidden();
  });

  test("reaches 30s either side, but not past the ends of the video", async ({ page }) => {
    expect(await pinTime(page, "start")).toBe(0);
    expect(await pinTime(page, "end")).toBeCloseTo(duration, 0);
  });

  test("loops between where its pins are dragged to, without dragging them scrubbing the video", async ({ page }) => {
    await dragPin(page, "start", 5);
    await dragPin(page, "end", 7.5);
    expect(await pinTime(page, "start")).toBeCloseTo(5, 0);
    expect(await pinTime(page, "end")).toBeCloseTo(7.5, 0);
    expect(await currentTime(page)).toBeCloseTo(6, 1);
    await expect(currentSlide(page).locator(".vjs-scrubbing")).toHaveCount(0);

    await currentSlide(page)
      .locator("video")
      .first()
      .evaluate((video: HTMLVideoElement) => video.play());
    const times = await timesOver(page, 4500);
    expect(Math.min(...times)).toBeGreaterThan(4.5);
    expect(Math.min(...times)).toBeLessThan(5.6);
    expect(Math.max(...times)).toBeLessThan(8.2);
  });

  test("moves the video to the loop's start when a pin's dragged past it", async ({ page }) => {
    await dragPin(page, "start", 9);
    const start = await pinTime(page, "start");
    expect(start).toBeCloseTo(9, 0);
    await expect.poll(() => currentTime(page)).toBeCloseTo(start, 1);
  });

  test("a pin dragged into the other pushes it along, leaving it there", async ({ page }) => {
    await dragPin(page, "end", 4);
    await dragPin(page, "start", 8);
    expect(await pinTime(page, "start")).toBeCloseTo(8, 0);
    expect((await pinTime(page, "end")) - (await pinTime(page, "start"))).toBeCloseTo(0.1, 5);

    await dragPin(page, "end", 3);
    expect(await pinTime(page, "end")).toBeCloseTo(3, 0);
    expect((await pinTime(page, "end")) - (await pinTime(page, "start"))).toBeCloseTo(0.1, 5);
  });

  test("a very short loop goes back as soon as it gets to its end", async ({ page }) => {
    await dragPin(page, "end", 4);
    await dragPin(page, "start", 8); // Pushing the end 0.1s ahead of it
    const end = await pinTime(page, "end");
    await currentSlide(page)
      .locator("video")
      .first()
      .evaluate((video: HTMLVideoElement) => video.play());

    const times = await timesOver(page, 4000);
    // How far each time round got. `timeupdate`s alone, about 0.25s apart, would let it get to about 0.15s past the end.
    // The median, as a busy machine can hold up the odd one
    const furthest = times.filter((time, i) => times[i + 1] < time).sort((a, b) => a - b);
    expect(furthest.length).toBeGreaterThan(5);
    expect(furthest[Math.floor(furthest.length / 2)] - end).toBeLessThan(0.1);
  });

  test("says where its pins are to a tenth of a second", async ({ page }) => {
    await dragPin(page, "start", 5);
    await expect(pin(page, "start")).toHaveText(/^0:0[45]\.\d$/);
    await expect(pin(page, "start")).toHaveText(`0:0${(await pinTime(page, "start")).toFixed(1)}`);
  });

  test("either pin can be dragged to the far end of the bar, taking the other with it", async ({ page }) => {
    await dragPin(page, "start", 14);
    const end = Number(await pin(page, "end").getAttribute("aria-valuemax"));
    expect(await pinTime(page, "end")).toBeCloseTo(end, 5);
    expect(await pinTime(page, "start")).toBeCloseTo(end - 0.1, 5);

    await dragPin(page, "end", -2);
    expect(await pinTime(page, "start")).toBe(0);
    expect(await pinTime(page, "end")).toBeCloseTo(0.1, 5);
  });

  test("hides where a press would seek to while over a pin, which it wouldn't", async ({ page }) => {
    const seekHandle = currentSlide(page).locator(".vjs-mouse-display").first();
    const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
    await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
    await expect(seekHandle).toHaveCSS("opacity", "1");

    await pin(page, "end").hover();
    await expect(seekHandle).toHaveCSS("opacity", "0");
  });

  test("its pins lean apart when they're too close to stand side by side, so neither hides the other", async ({
    page,
  }) => {
    const lean = (edge: "start" | "end") =>
      pin(page, edge).evaluate((element: HTMLElement) => parseFloat(element.style.getPropertyValue("--lean")));
    expect(await lean("end")).toBeCloseTo(0);

    // A second of the video is then only 10px
    await page.setViewportSize({ width: 200, height: 700 });
    await dragPin(page, "end", 1);
    await expect.poll(() => lean("start")).toBeLessThan(-5);
    expect(await lean("end")).toBeGreaterThan(5);
  });

  test("its pins go when the button is tapped", async ({ page }) => {
    await loopButton(page, "Stop manual loop").click();
    await expect(pin(page, "start")).toHaveCount(0);
    await expect(pin(page, "end")).toHaveCount(0);
  });
});

test("a marker's slide loops part of its clip, from the end of the clip too", async ({ page, request }) => {
  await bootFeed(page, request, { ...buttons, channels: [allMarkersChannel], lastViewedChannelId: "all-markers" });
  await waitForPlayback(page);
  await openPanel(page);
  await panel(page).getByRole("button", { name: "Manual loop" }).click();
  await expect(panel(page)).toBeHidden(); // Its backdrop's over the pins until then
  expect(await pinTime(page, "start")).toBe(0);
  const end = await pinTime(page, "end");
  const clipStart = await currentSlide(page)
    .locator(".video-js")
    .first()
    .evaluate((element) => {
      const { videojs } = window as unknown as { videojs: { getPlayer(element: Element): { startOffset(): number } } };
      return videojs.getPlayer(element).startOffset();
    });
  await dragPin(page, "start", end / 2);
  expect(await pinTime(page, "start")).toBeCloseTo(end / 2, 0);
  await seekCurrentVideo(page, clipStart + end - 0.7);

  await page.waitForTimeout(300);
  const times = await timesOver(page, 2000);
  expect(Math.min(...times)).toBeGreaterThan(clipStart + end / 2 - 0.3);
  expect((await videoState(currentSlide(page))).paused).toBe(false);
});

test("looping a marker that reaches outside a marker's slide's clip plays on into the scene", async ({
  page,
  request,
}) => {
  await createMarker(request, "Short", 5, 8);
  await createMarker(request, "Around it", 3, 10);
  await bootFeed(page, request, {
    ...buttons,
    channels: [
      {
        id: "one-marker",
        sources: [{ type: "item-list", entityType: "marker", name: "One marker", ids: [markerIds[0]] }],
      },
    ],
    lastViewedChannelId: "one-marker",
  });
  await pauseCurrentVideo(page);
  await openPanel(page);
  await panel(page)
    .getByRole("button", { name: /Around it/ })
    .click();

  const justTheMarker = currentSlide(page).getByRole("button", { name: "Play just the marker" });
  await expect(justTheMarker).toBeVisible();
  await expect(loopButton(page, "Stop looping marker")).toBeVisible();
  await seekCurrentVideo(page, 9.3);
  await expect.poll(() => currentTime(page), { intervals: [100] }).toBeLessThan(5);
  expect(await currentTime(page)).toBeGreaterThanOrEqual(2.9);

  await justTheMarker.click();
  await expect(loopButton(page, "Loop scene")).toBeVisible();
});
