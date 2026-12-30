import type { APIRequestContext, Page } from "@playwright/test";
import { graphql, setTvConfig } from "./helpers/stash";
import { bootFeed, pauseCurrentVideo, seekCurrentVideo } from "./helpers/gestures";
import { box, currentSlide } from "./helpers/feed";
import { expect, test } from "./helpers/test";

/**
 * E2E: how a scene's markers show over its progress bar, by our subclass of Stash's markers plugin and its styles.
 *
 * @see docs/video-player.md § "Markers on the progress bar"
 */

/** The first slide (the newest scene), 12s long */
const firstSceneId = "scene-7";

/** Markers, with the layer Stash puts each on: the longest that don't overlap at the bottom */
const ranges = [
  { title: "Long", seconds: 2, end_seconds: 8, layer: 0 },
  { title: "After", seconds: 9, end_seconds: 11, layer: 0 },
  { title: "Early", seconds: 3, end_seconds: 5, layer: 1 },
  { title: "Late", seconds: 6, end_seconds: 7.5, layer: 1 },
  { title: "Inner", seconds: 3.5, end_seconds: 4.5, layer: 2 },
];

/** Its default length, 20s, goes past the end of the scene, so it ends there */
const endless = { title: "Endless", seconds: 11.4, end_seconds: null };

let markerIds: string[] = [];

type Marker = { title: string; seconds: number; end_seconds: number | null };

async function createMarkers(request: APIRequestContext, markers: Marker[] = [...ranges, endless]) {
  for (const { title, seconds, end_seconds } of markers) {
    const data = await graphql(
      request,
      `mutation ($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }`,
      { input: { title, seconds, end_seconds, scene_id: firstSceneId, primary_tag_id: "tag-alpha" } },
    );
    markerIds.push(data.sceneMarkerCreate.id);
  }
}

const rangeElements = (page: Page) => currentSlide(page).locator(".vjs-marker-range");

test.beforeEach(async ({ page, request }) => {
  await createMarkers(request);
  await bootFeed(page, request);
  await pauseCurrentVideo(page);
  await expect(rangeElements(page)).toHaveCount(ranges.length + 1);
});

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
  for (const id of markerIds) await graphql(request, `mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }`, { id });
  markerIds = [];
});

/** Move the mouse to `seconds` along the progress bar, `above` px above its middle */
async function hoverAt(page: Page, seconds: number, above = 0) {
  const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
  await page.mouse.move(bar.x + (bar.width * seconds) / 12, bar.y + bar.height / 2 - above);
}

/** In the order they're made: a layer at a time, each by when they end */
const range = (page: Page, title: string) =>
  rangeElements(page).nth(["Long", "After", "Endless", "Early", "Late", "Inner"].indexOf(title));
const tooltip = (page: Page) => currentSlide(page).locator(".vjs-marker-tooltip");

test("are hidden until the progress bar is hovered over", async ({ page }) => {
  await page.mouse.move(5, 5);
  for (const { title } of ranges) await expect(range(page, title)).toHaveCSS("opacity", "0");

  await hoverAt(page, 11.7);
  for (const { title } of ranges) await expect(range(page, title)).toHaveCSS("opacity", "1");
});

test("without an end are shown as long as they last by default, like the others", async ({ page }) => {
  await expect(currentSlide(page).locator(".vjs-marker")).toHaveCount(0);
  const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
  // On the bottom layer, so the last of it: found by where it starts
  const boxes = await rangeElements(page).evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right };
    }),
  );
  const last = boxes.reduce((a, b) => (a.left > b.left ? a : b));
  expect(last.left).toBeCloseTo(bar.x + (bar.width * endless.seconds) / 12, 0);
  expect(last.right).toBeCloseTo(bar.x + bar.width, 0);
});

test("are stacked in layers where they overlap", async ({ page }) => {
  await hoverAt(page, 11.7);
  await expect(async () => {
    const bottom = await box(range(page, "Long"));
    for (const { title, layer } of ranges) {
      expect((await box(range(page, title))).y, title).toBeCloseTo(bottom.y - layer * 9, 0);
    }
  }).toPass({ timeout: 5_000 }); // They slide into place
});

test("stay shown, each naming itself, as the mouse moves up through them from the progress bar", async ({ page }) => {
  await hoverAt(page, 4);
  await expect(range(page, "Inner")).toHaveCSS("opacity", "1");
  const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
  const barMiddle = bar.y + bar.height / 2;

  // All three are above this part of the bar. Stop on each, passing through the gaps between them
  let above = 0;
  for (const title of ["Long", "Early", "Inner"]) {
    const { y, height } = await box(range(page, title));
    const target = barMiddle - (y + height / 2);
    for (; above < target; above++) await hoverAt(page, 4, above);
    await hoverAt(page, 4, target);
    await expect(tooltip(page)).toHaveText(title);
    await expect(tooltip(page)).toBeVisible();
    await expect(range(page, title)).toHaveCSS("opacity", "1");
  }
});

test("are named under the progress bar for as long as they're playing, whatever starts meanwhile", async ({ page }) => {
  const playing = currentSlide(page).locator(".currently-playing-marker");
  // [seconds, names]: in the last two, others have started and ended since
  for (const [seconds, names] of [
    [2.5, "Long"],
    [4, "Long, Early & Inner"],
    [4.8, "Long & Early"],
    [5.5, "Long"],
  ] as const) {
    await seekCurrentVideo(page, seconds);
    await expect(playing).toHaveText(names);
  }
});

test.describe("too short to see at their real length", () => {
  /** Each lasts a pixel or two, starting `spacing` seconds apart */
  const tiny = (count: number, spacing: number): Marker[] =>
    Array.from({ length: count }, (_, index) => {
      const seconds = 1 + index * spacing;
      return { title: `Tiny ${index}`, seconds, end_seconds: seconds + 0.01 };
    });
  /** Replaces the markers of the tests above */
  async function showMarkers(page: Page, request: APIRequestContext, markers: Marker[]) {
    for (const id of markerIds) await graphql(request, `mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }`, { id });
    markerIds = [];
    await createMarkers(request, markers);
    await bootFeed(page, request);
    await pauseCurrentVideo(page);
    await expect(rangeElements(page)).toHaveCount(markers.length);
  }
  const layout = (page: Page) =>
    rangeElements(page).evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right, width } = element.getBoundingClientRect();
        return { left, right, width, layer: Number((element as HTMLElement).style.getPropertyValue("--marker-layer")) };
      }),
    );
  function expectNoOverlaps(boxes: Awaited<ReturnType<typeof layout>>) {
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b || a.layer !== b.layer) continue;
        expect(a.right <= b.left + 0.1 || b.right <= a.left + 0.1, JSON.stringify([a, b])).toBe(true);
      }
    }
  }

  test("are widened, on as many layers as it takes for them not to overlap", async ({ page, request }) => {
    await showMarkers(page, request, tiny(6, 0.03));
    const boxes = await layout(page);
    for (const { width } of boxes) expect(width).toBeCloseTo(8, 0);
    expect(new Set(boxes.map(({ layer }) => layer)).size).toBeGreaterThan(1);
    expectNoOverlaps(boxes);
  });

  test("are put on layers again as the progress bar changes size", async ({ page, request }) => {
    await page.setViewportSize({ width: 1500, height: 720 });
    await showMarkers(page, request, tiny(4, 0.1));
    const layers = async () => new Set((await layout(page)).map(({ layer }) => layer)).size;
    expect(await layers()).toBe(1);
    expectNoOverlaps(await layout(page));

    await page.setViewportSize({ width: 700, height: 720 });
    await expect.poll(layers).toBeGreaterThan(1);
    expectNoOverlaps(await layout(page));
    await expect(rangeElements(page)).toHaveCount(4);

    await page.setViewportSize({ width: 1500, height: 720 });
    await expect.poll(layers).toBe(1);
    expectNoOverlaps(await layout(page));
  });

  test("play from their start when pressed anywhere on them, naming them under the progress bar", async ({
    page,
    request,
  }) => {
    await showMarkers(page, request, tiny(1, 1));
    await hoverAt(page, 1);
    await expect(rangeElements(page)).toHaveCSS("opacity", "1");
    await expect(async () => {
      const { x, y, width, height } = await box(rangeElements(page));
      // Its right end, long after the marker's
      await page.mouse.click(x + width - 1, y + height / 2);
      await expect(currentSlide(page).locator(".currently-playing-marker")).toHaveText("Tiny 0", { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
  });

  test("play from their start when pressed as dots, on a narrow screen", async ({ page, request }) => {
    await page.setViewportSize({ width: 500, height: 800 });
    for (const id of markerIds) await graphql(request, `mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }`, { id });
    markerIds = [];
    await createMarkers(request, tiny(1, 1));
    await bootFeed(page, request);
    await pauseCurrentVideo(page);
    const dot = currentSlide(page).locator(".vjs-marker");
    await hoverAt(page, 1);
    await expect(dot).toHaveCSS("opacity", "1");
    // Its left edge is before the marker, and its right after
    for (const edge of [0, 1]) {
      await seekCurrentVideo(page, 6);
      await expect(currentSlide(page).locator(".currently-playing-marker")).toHaveCount(0);
      const { x, y, width, height } = await box(dot);
      await page.mouse.click(edge ? x + width - 1 : x + 1, y + height / 2);
      await expect(currentSlide(page).locator(".currently-playing-marker")).toHaveText("Tiny 0");
    }
  });

  test("can still be scrubbed from", async ({ page, request }) => {
    await showMarkers(page, request, tiny(1, 1));
    await hoverAt(page, 1);
    await expect(rangeElements(page)).toHaveCSS("opacity", "1");
    const { x, y, width, height } = await box(rangeElements(page));
    const bar = await box(currentSlide(page).locator(".vjs-progress-holder"));
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(bar.x + bar.width / 2, y + height / 2, { steps: 8 });
    await page.mouse.up();
    const time = () =>
      currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.currentTime);
    await expect.poll(time).toBeGreaterThan(5);
    expect(await time()).toBeLessThan(7);
  });
});

/** @see docs/video-player.md § "Showing markers while seeking" */
test.describe("while moving through the video without the progress bar", () => {
  const shown = (page: Page) => expect(range(page, "Long")).toHaveCSS("opacity", "1");
  const hidden = (page: Page) => expect(range(page, "Long")).toHaveCSS("opacity", "0");

  test.beforeEach(async ({ page }) => {
    await page.mouse.move(5, 5);
    await hidden(page);
  });

  test("show for a jump from the keyboard's list, staying a while after, but not for just opening it", async ({
    page,
  }) => {
    await page.keyboard.down("Shift");
    await expect(currentSlide(page).locator(".JumpList")).toBeVisible();
    await page.waitForTimeout(400);
    await hidden(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.up("Shift");
    await shown(page);
    await page.waitForTimeout(2000);
    await shown(page);
    await hidden(page);
  });

  test("show at once, but animate as they hide, like when the mouse leaves the progress bar", async ({ page }) => {
    const opacities = () => page.evaluate(() => (window as unknown as { opacities: number[] }).opacities);
    await range(page, "Long").evaluate((element) => {
      const recorded: number[] = [];
      (window as unknown as { opacities: number[] }).opacities = recorded;
      const record = () => {
        // Records nothing more if it's replaced with another element
        if (element.isConnected) recorded.push(Number(getComputedStyle(element).opacity));
        requestAnimationFrame(record);
      };
      record();
    });
    await page.keyboard.press("Shift+ArrowRight");
    await shown(page);
    expect((await opacities()).filter((opacity) => opacity > 0 && opacity < 1)).toEqual([]);

    await hidden(page);
    await expect.poll(async () => (await opacities()).at(-1)).toBe(0);
    const partway = (await opacities()).filter((opacity) => opacity > 0 && opacity < 1);
    expect(partway.length).toBeGreaterThan(2);
    expect(partway).toEqual([...partway].sort((a, b) => b - a));
  });

  test("show while the hold list changes the speed, and the UI stays with them", async ({ page }) => {
    const slide = await box(currentSlide(page));
    const middle = { x: slide.x + slide.width / 2, y: slide.y + slide.height / 2 };
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await expect(currentSlide(page).locator(".HoldList")).toBeVisible();
    await page.mouse.move(middle.x + 100, middle.y, { steps: 5 });
    await shown(page);
    // Longer than the UI takes to auto-hide. (At 1x, so the 12s video doesn't end)
    await page.waitForTimeout(3500);
    await expect(currentSlide(page)).not.toHaveClass(/hide-controls/);
    await shown(page);
    await page.mouse.up();
    await hidden(page);
  });
});
