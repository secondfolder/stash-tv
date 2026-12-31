import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { seekCurrentVideo, videoState } from "./helpers/gestures";
import { box, currentSlide } from "./helpers/feed";
import {
  bootGuide,
  expectOutlined,
  fingertip,
  goToGuidePage,
  goToGuideStep,
  goToNote,
  guide,
  guideButton,
  holdList,
  jumpList,
  shownNote,
  shownNotes,
  timelinePanel,
} from "./helpers/guide";
import { setTvConfig } from "./helpers/stash";

/** The guide showing gestures with the app's own UI. @see docs/guide.md § "Demonstrations" */

test.use({ viewport: { width: 390, height: 844 } });
test.afterEach(async ({ request }) => setTvConfig(request, null));

const START = 1;

test.beforeEach(async ({ page, request }) => {
  await bootGuide(page, request);
  await seekCurrentVideo(page, START);
});

const currentTime = async (page: Page) => (await videoState(currentSlide(page))).currentTime;

test("holding the video: opens the list, slides to a speed either way and lets go, really playing the video", async ({
  page,
}) => {
  await goToNote(page, "Slide left or right");
  await expect(holdList(page).locator(".option.selected")).toContainText("2x", { timeout: 8000 });
  await expect(fingertip(page)).toHaveClass(/pressed/);
  await expect(guide(page).locator(".ring")).toHaveCount(1);
  await expect.poll(() => videoState(currentSlide(page))).toMatchObject({ paused: false, playbackRate: 2 });
  // Then rewound, from wherever it had got to
  await expect.poll(() => videoState(currentSlide(page)), { timeout: 8000 }).toMatchObject({ paused: true });
  const furthest = await currentTime(page);
  await expect.poll(() => currentTime(page)).toBeLessThan(furthest - 1);
  await expect(holdList(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
  expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, playbackRate: 1 });
  // It stays on its note, and shows it again
  await expect(shownNote(page)).toHaveText("Slide left or right");
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
});

test("holding the video: points at where to, until it’s held there", async ({ page }) => {
  await goToGuidePage(page, "Seek video");
  const dot = guide(page).locator(".marks circle");
  await expect(dot).toHaveCount(1);
  await expect(holdList(page).locator(".option.selected")).toContainText("2x", { timeout: 8000 });
  await expect(dot).toHaveCount(0);
  await expect(shownNote(page)).toHaveText("Hold the video");
  await expect(holdList(page)).toHaveCount(0, { timeout: 8000 });
  await expect(dot).toHaveCount(1);
});

test("scrubbing: moves the video, and puts it back", async ({ page }) => {
  await goToNote(page, "Drag to scrub");
  await expect.poll(() => currentTime(page), { timeout: 8000, intervals: [50] }).toBeGreaterThan(START + 0.5);
  // Part way through, going to another note puts it back too
  await guideButton(page, "Previous note").click();
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test("the frames: pulls them up, and taps one", async ({ page }) => {
  await goToNote(page, "Drag up for frames");
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await expect(shownNote(page)).toHaveText("Drag up for frames");
  await goToNote(page, "Tap a frame to go there");
  await expect.poll(() => currentTime(page), { timeout: 12000, intervals: [50] }).not.toBeCloseTo(START, 1);
  // Left open with where it was pinned, as after a real tap, the outline still on the frame tapped
  await expect(currentSlide(page).getByTestId("TimelineFrames--return-pin")).toBeVisible();
  await expectOutlined(page, currentSlide(page).locator(".timeline-frame.current"));
  await expect(timelinePanel(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page), { timeout: 8000 }).toBeCloseTo(START, 1);
});

/** Wait for the right arrow to be shown held. Looked for every frame, as it's only held for a moment. */
const waitForHeldArrow = (page: Page) =>
  page.waitForFunction(
    () => document.querySelector('[data-current-video="true"] .JumpList .arrow.held')?.textContent === "→",
    undefined,
    { timeout: 8000 },
  );

test("the lists on a keyboard: shows what they do, really moving the video", async ({ page }) => {
  await goToNote(page, "Hold for jumps");
  await expect(jumpList(page)).toHaveAttribute("data-kind", "jump", { timeout: 8000 });
  await waitForHeldArrow(page);
  await expect.poll(() => currentTime(page)).toBeCloseTo(START + 5, 1);
  await expect(jumpList(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
  await goToNote(page, "Hold for speeds");
  await expect(jumpList(page)).toHaveAttribute("data-kind", "skim", { timeout: 8000 });
  await waitForHeldArrow(page);
  await expect.poll(async () => (await videoState(currentSlide(page))).playbackRate).toBeGreaterThan(1);
  await expect.poll(() => currentTime(page), { timeout: 8000 }).toBeGreaterThan(START + 2);
  await expect(jumpList(page)).toHaveCount(0, { timeout: 8000 });
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test("getting to the end of the video while it’s being shown stays on it", async ({ page }) => {
  const sceneId = await currentSlide(page).getAttribute("data-scene-id");
  await seekCurrentVideo(page, -0.5);
  const start = await currentTime(page);
  await goToNote(page, "Slide left or right");
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
  await expect(holdList(page)).toHaveCount(0, { timeout: 12000 });
  await expect(currentSlide(page)).toHaveAttribute("data-scene-id", sceneId!);
  await expect.poll(() => currentTime(page)).toBeCloseTo(start, 1);
  // With no room to jump forwards, it's backwards
  await goToNote(page, "Hold for jumps");
  await expect(jumpList(page).locator(".arrow.held")).toHaveText("←", { timeout: 8000 });
  await expect(currentSlide(page)).toHaveAttribute("data-scene-id", sceneId!);
});

test("closing the guide while the video’s being played puts it back", async ({ page }) => {
  await goToNote(page, "Slide left or right");
  await expect.poll(() => currentTime(page), { timeout: 8000 }).toBeGreaterThan(START + 1.5);
  await guideButton(page, "Close the guide").click();
  await expect(holdList(page)).toHaveCount(0);
  expect(await currentTime(page)).toBeLessThan(START + 1);
  expect((await videoState(currentSlide(page))).playbackRate).toBe(1);
  await expect(guide(page)).toHaveCount(0);
});

test("pressing a list’s key while it’s being shown gives the user their own", async ({ page }) => {
  await goToNote(page, "Hold for jumps");
  await expect(jumpList(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.down("Shift");
  await page.waitForTimeout(1500);
  await expect(jumpList(page)).toBeVisible();
  await page.keyboard.up("Shift");
  await expect(jumpList(page)).toHaveCount(0);
  // Below the steps' buttons, not in the note
  const again = await box(guideButton(page, "Show shortcut again"));
  const steps = await box(guide(page).locator(".steps"));
  expect(again.y).toBeGreaterThanOrEqual(steps.y + steps.height - 1);
  expect(again.y + again.height).toBeLessThanOrEqual((await box(guide(page).locator(".one-note .note"))).y + 1);
});

test("a seek key while a list’s being shown skips, rather than using that list", async ({ page }) => {
  await goToNote(page, "Hold for jumps");
  await expect(jumpList(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.press("ArrowRight");
  await expect(jumpList(page)).toHaveCount(0);
  await expect.poll(() => currentTime(page)).toBeGreaterThan(START + 0.5);
});

test("closing the guide part way through puts the app back", async ({ page }) => {
  await goToNote(page, "Drag up for frames");
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await page.keyboard.press("Escape");
  await expect(guide(page)).toHaveCount(0);
  await expect(timelinePanel(page)).toHaveCount(0);
  await expect.poll(() => currentTime(page)).toBeCloseTo(START, 1);
});

test("trying the gesture stops it until it’s asked for again", async ({ page }) => {
  await goToNote(page, "Slide left or right");
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
  const slide = await box(currentSlide(page));
  await page.mouse.move(slide.x + slide.width / 2, slide.y + slide.height * 0.7);
  await page.mouse.down();
  await expect(fingertip(page)).not.toHaveClass(/shown/);
  // It's gone, then the user's own opens
  await expect(holdList(page)).toHaveCount(0);
  await expect(holdList(page)).toBeVisible();
  await page.mouse.move(slide.x + slide.width / 2 + 40, slide.y + slide.height * 0.7, { steps: 4 });
  await expect.poll(async () => (await videoState(currentSlide(page))).paused).toBe(false);
  await page.mouse.up();
  await expect(holdList(page)).toHaveCount(0);
  await page.waitForTimeout(2500);
  await expect(holdList(page)).toHaveCount(0);

  await guideButton(page, "Show gesture again").click();
  await expect(holdList(page)).toBeVisible({ timeout: 8000 });
  await expect(fingertip(page)).toHaveClass(/shown/);
});

test("a frame can be tapped while they’re being shown", async ({ page }) => {
  await goToNote(page, "Drag up for frames");
  await expect(timelinePanel(page)).toBeVisible({ timeout: 8000 });
  await expect(fingertip(page)).not.toHaveClass(/shown/, { timeout: 8000 });
  const frame = currentSlide(page).locator(".timeline-frame:not(.current)").first();
  const label = await frame.getAttribute("aria-label");
  await frame.click();
  const [minutes, seconds] = label!.split(",")[0].split(":").map(Number);
  await expect.poll(() => currentTime(page)).toBeGreaterThanOrEqual(minutes * 60 + seconds);
  // Still open, as it's theirs now
  await page.waitForTimeout(2500);
  await expect(timelinePanel(page)).toBeVisible();
});

test("with reduced motion, goes straight to what it ends on and stays there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await goToNote(page, "Slide left or right");
  await expect(holdList(page).locator(".option.selected")).toContainText("2x", { timeout: 8000 });
  await page.waitForTimeout(3500);
  await expect(holdList(page).locator(".option.selected")).toContainText("2x");
  // It'd go on to the end if it played for as long
  expect(await videoState(currentSlide(page))).toMatchObject({ paused: true, currentTime: START });
});

const overviewPanel = (page: Page) => page.locator(".feed-overview-panel");

test("the feed overview: pulls it out from closed, then goes on to what’s in it", async ({ page }) => {
  await goToGuidePage(page, "Overview");
  await expect(shownNote(page)).toHaveText("It starts at the edge");
  await expect(overviewPanel(page)).toHaveCount(0);
  await expect(fingertip(page)).toHaveClass(/pressed/, { timeout: 8000 });
  await expect(shownNote(page)).toHaveText("Hold a video to preview", { timeout: 8000 });
  await expectOutlined(page, page.locator(".feed-overview-tile.current"));
  // It's left open, and gone back to it's closed to be shown again
  await page.waitForTimeout(2500);
  await expect(overviewPanel(page)).toBeInViewport();
  await guideButton(page, "Previous note").click();
  await expect(overviewPanel(page)).toHaveCount(0);
  await expect(shownNote(page)).toHaveText("Hold a video to preview", { timeout: 8000 });

  // Going on before it's opened opens it
  await guideButton(page, "Previous note").click();
  await guideButton(page, "Next note").click();
  await expect(overviewPanel(page)).toBeInViewport();
  await expect(shownNote(page)).toHaveText("Hold a video to preview");
});

test("the note about pulling the overview out says how to close it once it’s all the way out", async ({ page }) => {
  await goToGuidePage(page, "Overview");
  await goToNote(page, "Pull for more");
  await page.keyboard.press("v");
  await expect(shownNote(page)).toHaveText("Pull back to close");
  await expectOutlined(page, page.locator(".feed-overview-tab"));
  // It's left all the way out for the note before
  await guideButton(page, "Previous note").click();
  await expect(shownNote(page)).toHaveText("Hold a video to preview");
  await guideButton(page, "Next note").click();
  await expect(shownNote(page)).toHaveText("Pull back to close");
  await guideButton(page, "Next note").click();
  await expect(shownNote(page)).toHaveText("More sections");
});

test("leaving while the overview’s being pulled out closes it", async ({ page }) => {
  await goToGuidePage(page, "Overview");
  await expect(overviewPanel(page)).toBeInViewport({ timeout: 8000 });
  await expect(page.getByTestId("FeedOverview")).toHaveAttribute("data-columns", "0");
  await goToGuidePage(page, "Watching");
  await expect(overviewPanel(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(overviewPanel(page)).toHaveCount(0);
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("the overview’s notes go by whether it’s open, and its shortcut can be tried without leaving them", async ({
    page,
  }) => {
    await goToGuidePage(page, "Overview");
    const closed = ["It starts at the edge"];
    const open = ["Hold a video to preview", "Pull for more"];
    const full = ["Hold a video to preview", "Pull back to close"];
    await expect(shownNotes(page)).toHaveText(closed);
    const places = () =>
      guide(page)
        .locator(".note.shown")
        .evaluateAll((notes) => notes.map((note) => note.getAttribute("style")));
    await expect(guide(page).locator(".ring")).toHaveCount(1);
    const before = await places();
    // Still closed, and so still explained, until it's let go of
    await expect(overviewPanel(page)).toBeInViewport({ timeout: 8000 });
    await expect(shownNotes(page)).toHaveText(closed);
    expect(await places()).toEqual(before);
    await expect(shownNotes(page)).toHaveText(open, { timeout: 8000 });
    await expect(fingertip(page)).not.toHaveClass(/shown/);

    // To a grid, closed, then open again
    for (const notes of [full, closed, open]) {
      await page.keyboard.press("v");
      await expect(shownNotes(page)).toHaveText(notes);
      await expect(guide(page)).toHaveAttribute("data-step", "overview");
    }
    // Playing the video closes it
    await page.keyboard.press("Space");
    await expect(overviewPanel(page)).toHaveCount(0);
    await expect(shownNotes(page)).toHaveText(closed);
    await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    await expect(guide(page)).toHaveAttribute("data-step", "overview");
    await currentSlide(page).locator(".ActionButton.settings button").click();
    await expect(guide(page)).toHaveAttribute("data-step", /settings|channels/);
  });

  test("shows the quick seek lists at about their usual size, though the app’s scaled down", async ({ page }) => {
    // From one row to the next on the screen, which is 40px usually for the one and 36px for the other
    const rowGap = async (labels: Locator) => (await box(labels.nth(1))).y - (await box(labels.nth(0))).y;
    await goToGuidePage(page, "Seek video");
    await expect(holdList(page)).toBeVisible({ timeout: 8000 });
    expect(Math.abs(await rowGap(holdList(page).locator(".option .JumpOptionLabel")))).toBeCloseTo(40, 0);
    await goToGuideStep(page, "Desktop quick seek");
    await expect(jumpList(page)).toBeVisible({ timeout: 8000 });
    await expect.poll(async () => Math.round(await rowGap(jumpList(page).locator(".JumpOptionLabel")))).toBe(36);
  });

  test("the note about previewing stays, pointing at nothing, once the current video’s scrolled away", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 560 });
    await goToGuidePage(page, "Overview");
    await expect(shownNotes(page)).toHaveText(["Hold a video to preview", "Pull for more"], { timeout: 8000 });
    await expect(guide(page).locator(".ring")).toHaveCount(2);
    await overviewPanel(page)
      .locator(".thumbnail-panel-scroll")
      .evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(guide(page).locator(".ring")).toHaveCount(1);
    await expect(shownNotes(page)).toHaveText(["Hold a video to preview", "Pull for more"]);
  });

  test("the button to show a gesture again is level with the steps’ buttons", async ({ page }) => {
    await goToGuidePage(page, "Seek video");
    await page.keyboard.press("m");
    const again = await box(guideButton(page, "Show gesture again"));
    const steps = await box(guide(page).locator(".steps"));
    expect(again.x).toBeGreaterThanOrEqual(steps.x + steps.width);
    expect(again.y + again.height / 2).toBeCloseTo(steps.y + steps.height / 2, 0);
  });

  test("with all the notes beside the app, shows each in turn", async ({ page }) => {
    await goToGuidePage(page, "Seek video");
    await goToGuideStep(page, "Show frames");
    const shown = guide(page).locator(".demonstrated h2");
    for (const title of ["Drag to scrub", "Drag up for frames", "Tap a frame to go there"])
      await expect(shown).toHaveText(title, { timeout: 12000 });
    // They stay where they are as what they point at comes and goes
    const places = () =>
      guide(page)
        .locator(".note")
        .evaluateAll((notes) => notes.map((note) => note.getAttribute("style")));
    const before = await places();
    await expect(shown).toHaveText("Drag to scrub", { timeout: 12000 });
    expect(await places()).toEqual(before);
  });
});
