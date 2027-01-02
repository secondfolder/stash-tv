import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/test";
import { setActionButtons } from "./helpers/stash";
import { currentSlide } from "./helpers/feed";

/**
 * E2E tests: a closed folder previews the icons of its first 4 shown buttons, and opening or closing it animates each
 * icon between the preview and the open folder. Which icons fit is down to CSS (jsdom tests don't load stylesheets)
 * and the animation needs layout, so both are only testable here.
 *
 * @see docs/action-buttons.md § "Rendering (`ActionButtonStack`)"
 */

type Box = { x: number; y: number; width: number; height: number };
type FolderState = "open" | "closed";
type Frame = { time: number; preview: Box[]; open: Box[]; stackScrollable: boolean; arrowOpacity: number };

declare global {
  interface Window {
    iconFrames?: Frame[];
  }
}

/**
 * How fast animations play while they're recorded. The folder's take around 100ms, and CI's browser can draw only every
 * 300-400ms, so at full speed a whole animation can go by between two frames. At this speed they take about 2s.
 */
const RECORDED_PLAYBACK_RATE = 0.05;

/** The value, failing the test (saying what was missing) if there isn't one */
function found<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`No ${what}`);
  return value;
}

/**
 * Wait until the current slide's folder has finished opening or closing, whichever it was just asked to. This asks the browser what's still animating
 * rather than waiting for a number of frames without a change: a slow browser takes 400ms to draw each one, so counting
 * them out used up most of the time a test has.
 */
async function folderSettled(page: Page, state: FolderState) {
  await page.evaluate(
    (state) =>
      new Promise<void>((resolve) => {
        const isSettled = () => {
          const button = document.querySelector('[data-current-video="true"] .folder');
          const popover = document.querySelector<HTMLElement>(".folder-contents-popover");
          const isOpen = state === "open";
          // Closing, the open folder stays until its icons are back in the preview
          if (button?.classList.contains("open") !== isOpen || !!popover !== isOpen) return false;
          // Its icons start moving once Popper has put it in place
          if (popover && (!popover.style.transform || popover.classList.contains("icons-animating"))) return false;
          // (Finished, the icons' are still there, holding them in place)
          return [button, popover]
            .flatMap((element) => element?.getAnimations({ subtree: true }) ?? [])
            .every((animation) => animation.playState === "finished");
        };
        // Two frames in a row, so one that's settled has been drawn (and recorded)
        let settledFrames = 0;
        const check = () => {
          settledFrames = isSettled() ? settledFrames + 1 : 0;
          if (settledFrames === 2) resolve();
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
    state,
  );
}

/** Open the current slide's folder, waiting for it to finish opening */
async function openFolder(page: Page) {
  await currentSlide(page).getByRole("button", { name: "Open folder" }).click();
  await folderSettled(page, "open");
}

/**
 * Where the folder's icons are on each animation frame as it's opened or closed, until it's settled, with animations
 * slowed down (see `RECORDED_PLAYBACK_RATE`): in the current slide's folder preview (kept, unseen, while the folder is
 * open) and in the open folder, in the order of the folder's buttons. Also whether the current slide's action
 * button stack could be scrolled, how visible the open folder's arrow is, and the time in ms since recording started.
 */
async function iconFramesWhile(page: Page, movement: "opening" | "closing"): Promise<Frame[]> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: RECORDED_PLAYBACK_RATE });
  await page.evaluate(() => {
    const boxes = (selector: string) =>
      [...document.querySelectorAll(selector)].map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      });
    const frames: Frame[] = [];
    const start = performance.now();
    window.iconFrames = frames;
    const record = () => {
      const stack = document.querySelector('[data-current-video="true"] .ActionButtonStack .stack');
      const arrow = document.querySelector('[data-current-video="true"] .folder .hide-icon');
      frames.push({
        time: performance.now() - start,
        arrowOpacity: arrow ? Number(getComputedStyle(arrow).opacity) : 0,
        preview: boxes('[data-current-video="true"] .folder-contents .folder-icon'),
        open: boxes(".folder-contents-popover .folder-icon"),
        stackScrollable: !!stack && (stack.scrollHeight > stack.clientHeight || stack.scrollWidth > stack.clientWidth),
      });
      requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  // The first frame has to be from before the action
  await page.waitForFunction(() => (window.iconFrames?.length ?? 0) > 0);
  const button = movement === "opening" ? "Open folder" : "Close folder";
  await currentSlide(page).getByRole("button", { name: button }).click();
  await folderSettled(page, movement === "opening" ? "open" : "closed");
  return page.evaluate(() => window.iconFrames ?? []);
}

const centre = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const distance = (a: Box, b: Box) => Math.hypot(centre(a).x - centre(b).x, centre(a).y - centre(b).y);

/**
 * Expect an icon to have started its animation from `start` on its way to `end`. It can already have moved a little by
 * the first frame recorded, so this allows for 10% of the way.
 */
function expectStartedFrom(first: Box, start: Box, end: Box) {
  const journey = distance(start, end);
  expect(journey, "distance the icon animates").toBeGreaterThan(50);
  expect(distance(first, start)).toBeLessThan(journey * 0.1);
  expect(Math.abs(first.width - start.width)).toBeLessThan(Math.abs(end.width - start.width) * 0.1);
}

/**
 * Whether a frame caught the open folder's first icon part way between its width at the start of its animation and at
 * the end, which shows that it animated rather than jumping. Any one frame will do: a busy machine draws only a few.
 */
const isPartWay = (startWidth: number, endWidth: number) => (frame: Frame) => {
  const margin = Math.abs(endWidth - startWidth) * 0.1;
  const width = frame.open[0]?.width;
  return (
    width !== undefined &&
    width > Math.min(startWidth, endWidth) + margin &&
    width < Math.max(startWidth, endWidth) - margin
  );
};

/** Whether the open folder's arrow is part way through fading in or out, given how visible it is when shown */
const isFading = (shownOpacity: number) => (frame: Frame) =>
  frame.arrowOpacity > 0.05 && frame.arrowOpacity < shownOpacity - 0.05;

test.describe("Action button folder preview", () => {
  test.afterEach(async ({ request }) => {
    await setActionButtons(request, null);
  });

  test("previews the icons of only its first 4 shown buttons", async ({ page, request }) => {
    // Fixture scenes have no captions, so the subtitles button isn't shown and mustn't take one of the 4 places
    const buttonTypes = ["subtitles", "loop", "zoom", "rotate", "show-scene-info", "rate-scene"];
    await setActionButtons(request, [
      {
        id: "folder",
        type: "folder",
        pinned: false,
        contents: buttonTypes.map((buttonType) => ({ id: buttonType, type: "button", buttonType, pinned: false })),
      },
    ]);

    await page.goto("/");
    const slide = currentSlide(page);
    const icons = slide.getByRole("button", { name: "Open folder" }).locator(".ActionButtonIcon");

    await expect(icons).toHaveCount(5);
    await expect(icons.locator("visible=true")).toHaveCount(4);
    await expect(icons.nth(4)).toBeHidden();
  });

  test.describe("animation", () => {
    test.beforeEach(async ({ page, request }) => {
      await setActionButtons(request, [
        {
          id: "folder",
          type: "folder",
          pinned: false,
          contents: ["loop", "zoom", "rotate", "show-scene-info"].map((buttonType) => ({
            id: buttonType,
            type: "button",
            buttonType,
            pinned: false,
          })),
        },
      ]);
      await page.goto("/");
      await expect(currentSlide(page).locator(".folder-contents .folder-icon")).toHaveCount(4);
    });

    test("moves each icon from the preview into the open folder", async ({ page }) => {
      const frames = await iconFramesWhile(page, "opening");

      const before = frames[0].preview;
      const firstOpen = found(
        frames.find((frame) => frame.open.length > 0),
        "frame with the folder open",
      );
      const last = frames[frames.length - 1];
      firstOpen.open.forEach((box, i) => expectStartedFrom(box, before[i], last.open[i]));
      // It ends up somewhere else, at full size
      expect(last.open[0].width).toBeGreaterThan(before[0].width * 2);
      expect(frames.some(isPartWay(before[0].width, last.open[0].width)), "icon seen part way").toBe(true);
    });

    test("moves each icon from the open folder back into the preview", async ({ page }) => {
      await openFolder(page);

      const frames = await iconFramesWhile(page, "closing");

      const before = frames[0].open;
      const lastOpen = found(frames.filter((frame) => frame.open.length > 0).at(-1), "frame with the folder open");
      // The open folder's icons are the ones that move, and the open folder goes once they're in the preview
      lastOpen.open.forEach((box, i) => expectStartedFrom(box, lastOpen.preview[i], before[i]));
      expect(frames.some(isPartWay(before[0].width, lastOpen.preview[0].width)), "icon seen part way").toBe(true);
      expect(found(frames.at(-1), "frame").open).toEqual([]);
    });

    // The preview is in the stack, which scrolls, so icons moving across it would make it scrollable (and Firefox
    // would show a scrollbar). The folder is at the top of the stack, so its open folder is above the stack.
    test("doesn't make the action button stack scrollable while closing", async ({ page }) => {
      await openFolder(page);

      const frames = await iconFramesWhile(page, "closing");

      expect(frames.filter((frame) => frame.stackScrollable)).toEqual([]);
    });

    test("fades in the open folder's arrow once the icons are on their way", async ({ page }) => {
      const frames = await iconFramesWhile(page, "opening");

      const iconsMoving = found(
        frames.find((frame) => frame.open.length > 0),
        "frame with the icons moving",
      );
      const last = found(frames.at(-1), "frame");
      const iconsArrived = found(
        frames.find((frame) => frame.time > iconsMoving.time && frame.open[0]?.width === last.open[0].width),
        "frame with the icons arrived",
      );
      expect(iconsMoving.arrowOpacity, "as the icons start moving").toBe(0);
      expect(iconsArrived.arrowOpacity).toBeGreaterThan(0);
      const shown = last.arrowOpacity;
      expect(shown).toBeGreaterThan(0);
      expect(frames.some(isFading(shown)), "fades rather than appearing").toBe(true);
    });

    test("fades out the open folder's arrow before the icons are back", async ({ page }) => {
      await openFolder(page);

      const frames = await iconFramesWhile(page, "closing");

      const closing = frames.filter((frame) => frame.open.length > 0 && frame.open[0].width < frames[0].open[0].width);
      const shown = frames[0].arrowOpacity;
      expect(closing[0].arrowOpacity, "fading out from the start").toBeLessThan(shown);
      expect(
        found(frames.filter((frame) => frame.open.length > 0).at(-1), "frame with the folder open").arrowOpacity,
        "when the icons are back",
      ).toBeLessThan(0.1);
      expect(frames.some(isFading(shown)), "fades rather than disappearing").toBe(true);
    });

    test.describe("when the user prefers reduced motion", () => {
      test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
      });

      test("opens the folder without animating", async ({ page }) => {
        const frames = await iconFramesWhile(page, "opening");

        const opened = frames.filter((frame) => frame.open.length > 0);
        const last = found(frames.at(-1), "frame");
        expect(opened[0].open).toEqual(last.open);
        expect(opened[0].arrowOpacity).toBe(last.arrowOpacity);
      });

      test("closes the folder without animating", async ({ page }) => {
        await openFolder(page);

        const frames = await iconFramesWhile(page, "closing");

        // Each frame shows the open folder as it was, or none at all
        expect(
          frames
            .filter((frame) => frame.open.length > 0)
            .every((frame) => JSON.stringify(frame.open) === JSON.stringify(frames[0].open)),
        ).toBe(true);
        const closed = frames.findIndex((frame) => frame.open.length === 0);
        expect(frames.slice(closed).every((frame) => frame.arrowOpacity === 0)).toBe(true);
      });
    });
  });
});
