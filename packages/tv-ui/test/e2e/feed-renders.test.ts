import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { bootFeed, expectCurrentSlide } from "./helpers/gestures";
import { setTvConfig } from "./helpers/stash";

/**
 * How much of the app redraws when the feed moves on. Each slide is hundreds of components, so one value that changes
 * too often, or a store read without a selector, multiplies into thousands of renders, which shows as stutter on a phone.
 *
 * @see docs/state-and-config.md § "Reading a store: always with a selector"
 */

declare global {
  interface Window {
    __rerenders: number;
    __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown;
  }
}

/** The parts of React's own record of a component used here */
interface Fiber {
  tag: number;
  flags: number;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null;
}

/** Counts the components rendered again (not for the first time), through the hook React gives its developer tools */
async function countRerenders(page: Page) {
  await page.addInitScript(() => {
    /** React's flag on what rendered in a commit */
    const performedWork = 1;
    /** Its tags for function components, forwardRefs and both kinds of memo */
    const componentTags = [0, 11, 14, 15];
    window.__rerenders = 0;
    const visit = (first: Fiber | null) => {
      for (let fiber = first; fiber; fiber = fiber.sibling) {
        const { alternate } = fiber;
        const rendered = (fiber.flags & performedWork) !== 0;
        if (alternate && rendered && componentTags.includes(fiber.tag)) window.__rerenders++;
        // With the same children as before, nothing under it rendered
        if (!alternate || alternate.child !== fiber.child) visit(fiber.child);
      }
    };
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      renderers: new Map(),
      supportsFiber: true,
      inject: () => 1,
      onCommitFiberUnmount: () => {},
      onScheduleFiberRoot: () => {},
      onCommitFiberRoot: (_id: number, root: { current: Fiber }) => visit(root.current),
    };
  });
}

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

test("moving to the next video redraws little of the app", async ({ page, request }) => {
  await countRerenders(page);
  await bootFeed(page, request);
  const rerendersMovingTo = async (index: number) => {
    // Until what the last move set off has settled
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      window.__rerenders = 0;
    });
    await page.keyboard.press("ArrowDown");
    await expectCurrentSlide(page, index);
    await page.waitForTimeout(1500);
    return page.evaluate(() => window.__rerenders);
  };

  const rerenders = [await rerendersMovingTo(1), await rerendersMovingTo(2)];

  test.info().annotations.push({ type: "rerenders", description: rerenders.join(", ") });
  expect(Math.min(...rerenders)).toBeGreaterThan(0);
  expect(Math.max(...rerenders)).toBeLessThan(1500);
});
