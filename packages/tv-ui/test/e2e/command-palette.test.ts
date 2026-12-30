import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { bootFeed } from "./helpers/gestures";
import { expect, test } from "./helpers/test";

/**
 * E2E: what depends on the palette's CSS, which jsdom tests don't load. Its field can only be focused once the modal's
 * displayed, and once closed, whether it's gone depends on its transitions (react-bootstrap waits for them to end before
 * removing it).
 *
 * @see docs/keyboard-shortcuts.md § "The command palette"
 */

test.afterEach(async ({ request }) => setTvConfig(request, null));

test("closing the search leaves nothing over the page, even when a transition inside it ends as it closes", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, {});
  await page.keyboard.press("/");
  const input = page.getByRole("combobox", { name: "Search" });
  await expect(input).toBeFocused();

  // As the palette starts closing, a transition inside it ends (as the input's focus ring does when a click outside
  // blurs it). Its `transitionend` bubbles up to the palette's own element
  await input.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        const palette = element.closest(".CommandPalette")!;
        new MutationObserver((_, observer) => {
          if (palette.classList.contains("show")) return;
          observer.disconnect();
          element.dispatchEvent(new TransitionEvent("transitionend", { bubbles: true, propertyName: "box-shadow" }));
          resolve();
        }).observe(palette, { attributes: true, attributeFilter: ["class"] });
        element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }),
  );

  await expect(page.locator(".CommandPalette")).toHaveCount(0);
  await expect(page.locator(".CommandPalette-backdrop")).toHaveCount(0);
  // Nothing covers the page: what's in the middle of the screen is the feed's
  expect(
    await page.evaluate(
      () => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(".modal, .modal-backdrop"),
    ),
  ).toBe(false);
});

test("opening the search focuses its field while still handling the tap, so iOS brings up its keyboard", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, {});
  const button = page.locator(".ActionButton.search button").first();
  await expect(button).toBeVisible();

  const focused = await button.evaluate(async (element: HTMLElement) => {
    element.click();
    // React renders the palette in a microtask, which a browser runs before it's done with a real tap's click
    await Promise.resolve();
    return document.activeElement?.matches(".SearchPalette input");
  });
  expect(focused).toBe(true);
});

test("while a search is still going, its results are covered but the searches for the text above them are not", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, {});
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/graphql", async (route) => {
    if (route.request().postDataJSON()?.operationName === "SearchScenesForTv") await released;
    await route.fallback();
  });
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Search" }).pressSequentially("gamma");
  const tag = page.getByRole("option", { name: /^Markers tagged/ });
  await expect(tag).toBeVisible();

  // What a tap in the middle of an option would land on
  const covered = (name: RegExp) =>
    page.getByRole("option", { name }).evaluate((option) => {
      const { left, top, width, height } = option.getBoundingClientRect();
      return !option.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    });
  expect(await covered(/^Markers tagged/)).toBe(true);
  expect(await covered(/^Scenes matching/)).toBe(false);
  expect(await covered(/^Markers matching/)).toBe(false);

  release();
  await expect.poll(() => covered(/^Markers tagged/)).toBe(false);
});

/** Wait for the search to finish, and the panel to be done changing height to fit what it found */
async function searchSettles(page: Page) {
  await expect(page.getByText("Searching…")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator(".command-palette-panel")
        .evaluate(
          (panel) =>
            panel.getAnimations().length === 0 &&
            Math.abs(panel.getBoundingClientRect().height - panel.firstElementChild!.getBoundingClientRect().height) <
              0.1,
        ),
    )
    .toBe(true);
}

test("the panel's height moves steadily to fit its results, carrying on from where it is if they change on the way", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, {});
  await page.keyboard.press("/");
  const field = page.getByRole("combobox", { name: "Search" });
  await field.fill("zzqx");
  await searchSettles(page);

  // Its height at every frame, while its content grows, then part way there shrinks again
  const { frames, speed } = await page.locator(".command-palette-panel").evaluate(async (panel) => {
    const frames: { time: number; height: number }[] = [];
    const frame = async () => {
      const time = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
      frames.push({ time, height: panel.getBoundingClientRect().height });
      return frames[frames.length - 1].height;
    };
    const start = await frame();
    const extra = document.createElement("div");
    extra.style.height = "1000px";
    panel.firstElementChild!.append(extra);
    while ((await frame()) < start + 100) {
      /* Growing */
    }
    // In px a millisecond, from how long it's taking
    const speed = 1000 / (parseFloat((panel as HTMLElement).style.transitionDuration) * 1000);
    extra.style.height = "800px";
    while ((await frame()) < start + 400) {
      /* Still growing, to less than it was going to */
    }
    extra.remove();
    while ((await frame()) > start + 0.1) {
      /* Shrinking */
    }
    return { frames, speed };
  });

  // A step is never further than its speed allows, so it never jumps
  for (const [index, { time, height }] of frames.entries()) {
    if (!index) continue;
    const previous = frames[index - 1];
    expect(Math.abs(height - previous.height)).toBeLessThanOrEqual(speed * (time - previous.time) + 1);
  }
  expect(Math.max(...frames.map(({ height }) => height))).toBeLessThan(frames[0].height + 801);

  // And it ends up fitting what's found
  await field.fill("b");
  await searchSettles(page);
});

test("typing on after nothing's found changes neither the panel's size nor whether it scrolls", async ({
  page,
  request,
}) => {
  await bootFeed(page, request, {});
  let release = () => {};
  let released = Promise.resolve();
  await page.route("**/graphql", async (route) => {
    if (route.request().postDataJSON()?.operationName === "SearchScenesForTv") await released;
    await route.fallback();
  });
  await page.keyboard.press("/");
  const field = page.getByRole("combobox", { name: "Search" });
  const list = page.getByRole("listbox", { name: "Search" });
  await field.fill("no-results-for-this");
  await expect(page.getByText("No channels, filters", { exact: false })).toBeVisible();
  await searchSettles(page);

  released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const measured = page.locator(".command-palette-panel").evaluate(async (panel) => {
    const heights: number[] = [];
    let scrolled = 0;
    // A whole turn of the spinner, whose corners reach further out part way round
    for (const start = performance.now(); performance.now() - start < 1200; ) {
      await new Promise(requestAnimationFrame);
      heights.push(panel.getBoundingClientRect().height);
      // There's only a list while it's loading, for the spinner
      const list = panel.querySelector(".command-palette-items");
      if (list) scrolled = Math.max(scrolled, list.scrollHeight - list.clientHeight);
    }
    return { change: Math.max(...heights) - Math.min(...heights), scrolled };
  });
  await field.press("x");
  await expect(list).toHaveAttribute("aria-busy", "true");
  const { change, scrolled } = await measured;
  expect.soft(scrolled).toBe(0);
  expect.soft(change).toBeLessThan(1);

  const panelHeight = () =>
    page.locator(".command-palette-panel").evaluate((panel) => panel.getBoundingClientRect().height);
  const loadingHeight = await panelHeight();
  release();
  await searchSettles(page);
  expect(Math.abs((await panelHeight()) - loadingHeight)).toBeLessThan(1);
});
