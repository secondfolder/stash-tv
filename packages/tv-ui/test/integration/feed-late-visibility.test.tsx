/**
 * Which slide is current when the browser reports what was on screen late, after a key has moved the feed on.
 *
 * @see docs/media-loading.md § "The current slide"
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { setupIntegrationTest } from "./helpers/harness";
import { bootWithTvConfig, currentSlide, slides } from "./helpers/feed";

setupIntegrationTest();

type Report = (entries: Pick<IntersectionObserverEntry, "target" | "intersectionRatio" | "time">[]) => void;

/** What each slide observer made by the app is told through: jsdom has no layout, so it never reports anything itself */
let reports: Report[] = [];

beforeEach(() => {
  reports = [];
  const Original = window.IntersectionObserver;
  vi.stubGlobal(
    "IntersectionObserver",
    class extends Original {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(callback, options);
        // Only the feed's observer has these thresholds
        if (Array.isArray(options?.threshold) && options.threshold.length === 5) {
          reports.push((entries) => callback(entries as IntersectionObserverEntry[], this));
        }
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

type App = Awaited<ReturnType<typeof bootWithTvConfig>>;

/** Report that only the slide at `index` was on screen at `time` */
function reportOnScreen(app: App, index: number, time: number) {
  const entries = slides(app).map((target) => ({
    target,
    intersectionRatio: target.dataset.index === String(index) ? 1 : 0,
    time,
  }));
  expect(entries.some((entry) => entry.intersectionRatio === 1)).toBe(true);
  act(() => reports.at(-1)?.(entries));
}

const pressDown = () => fireEvent.keyDown(document.body, { key: "ArrowDown", code: "ArrowDown" });

const expectCurrent = (app: App, index: number) =>
  waitFor(() => expect(currentSlide(app).dataset.index).toBe(String(index)));

it("doesn't lose a key press after a late report of the slide the last one moved from", async () => {
  const app = await bootWithTvConfig(() => {});
  pressDown();
  await expectCurrent(app, 1);

  // A frame sees slide 1, and a key's pressed before that's reported
  const frame = performance.now();
  await new Promise((resolve) => setTimeout(resolve, 5));
  pressDown();
  reportOnScreen(app, 1, frame);
  pressDown();

  await expectCurrent(app, 3);
  await app.unmount();
});

it("follows the feed being scrolled after a key press", async () => {
  const app = await bootWithTvConfig(() => {});
  pressDown();
  await expectCurrent(app, 1);

  reportOnScreen(app, 2, performance.now());

  await expectCurrent(app, 2);
  await app.unmount();
});
