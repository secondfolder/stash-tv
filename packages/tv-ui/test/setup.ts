import { afterEach, afterAll, vi } from "vitest";
// Adds jest-dom's matchers to vitest's `expect`, and their types to its `Assertion`
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { ApolloClient, InMemoryCache } from "@apollo/client";
import type { Client } from "graphql-ws";

// --- Apollo WebSocket client lifecycle management ----------------------------
//
// The app's Apollo client is a module-level singleton built on a `graphql-ws`
// client configured with `retryAttempts: Infinity`. Integration tests re-import
// app modules fresh per test (`loadFreshAppModules` → `vi.resetModules()`), so a
// single test file creates MANY ws clients — all of which keep trying to connect/
// reconnect forever. Without disposal, pending connections reject during jsdom
// teardown and vitest reports them as unhandled errors.
//
// We wrap (not replace) `graphql-ws`'s `createClient` to track every client
// created in this test file, then dispose them all in `afterAll` — before jsdom
// teardown. Disposing closes open sockets and stops the retry loop, so teardown
// is deterministic and tests can run in parallel workers.
//
// A client's `dispose()` waits for the connection it's making, including the wait
// before a retry. graphql-ws's own wait is a `setTimeout` that grows with every
// retry, and that never fires if it was set while a test had fake timers on,
// which hung this hook. So ours always uses the real clock, and ends on disposal.
//
// @see docs/historical-plans/2026-08-30-websocket-cleanup-problem-handoff.md
const wsClients = vi.hoisted(() => new Set<import("graphql-ws").Client>());
const realTimers = vi.hoisted(() => ({ setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }));
vi.mock("graphql-ws", async (importOriginal) => {
  const actual = await importOriginal<typeof import("graphql-ws")>();
  return {
    ...actual,
    createClient: (options: Parameters<typeof actual.createClient>[0]) => {
      if (process.env.DEBUG_WS_MOCK) console.log("[ws-mock] createClient wrapped:", options.url);
      let endRetryWait = () => {};
      const client = actual.createClient({
        ...options,
        // As long as graphql-ws's own: doubling from 1s, plus 0.3s to 3s
        retryWait: (retries) =>
          new Promise<void>((resolve) => {
            const timer = realTimers.setTimeout(resolve, 1000 * 2 ** retries + 300 + Math.random() * 2700);
            endRetryWait = () => {
              realTimers.clearTimeout(timer);
              resolve();
            };
          }),
      });
      const disposableClient: Client = {
        ...client,
        dispose: () => {
          // Marks the client as disposed first, so that once the wait ends it makes that one last attempt and gives up
          const disposed = client.dispose();
          endRetryWait();
          return disposed;
        },
      };
      wsClients.add(disposableClient);
      return disposableClient;
    },
  };
});
afterAll(async () => {
  await Promise.allSettled([...wsClients].map((client) => client.dispose()));
  wsClients.clear();
});
// -----------------------------------------------------------------------------

// --- In-flight XHR settling ----------------------------------------------------
//
// Stash's VTT thumbnails plugin (bundled in stash-ui) fetches its .vtt file with
// XMLHttpRequest and parses it — touching `window` — once it loads. If that load
// lands after jsdom teardown it throws "window is not defined" as an unhandled
// rejection, failing the run even though every test passed. Track every XHR and
// let them settle (plus a tick for their `.then` handlers) before teardown. A
// request that never settles is abandoned after a bound rather than hanging the hook.
const inFlightXhrs = new Set<Promise<void>>();
const realXhrSend = XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest["send"]>) {
  const settled = new Promise<void>((resolve) => {
    this.addEventListener("loadend", () => setTimeout(resolve, 0), { once: true });
  });
  inFlightXhrs.add(settled);
  settled.then(() => inFlightXhrs.delete(settled));
  return realXhrSend.apply(this, args);
};
afterAll(async () => {
  await Promise.race([Promise.allSettled([...inFlightXhrs]), new Promise((resolve) => setTimeout(resolve, 5000))]);
});
// -----------------------------------------------------------------------------

// --- The feed's wait for scrolling to stop --------------------------------------
//
// The feed's virtualizer (@tanstack/virtual-core) calls scrolling over 150ms after
// the last scroll event, with a timer it doesn't cancel when the feed's unmounted.
// It then measures the feed, touching `document`, so a test file ending sooner than
// that after a scroll left it to fire after jsdom teardown: "document is not
// defined", failing the run though every test passed. So wait for it to fire.
const SCROLL_END_WAIT_MS = 200;
const realNow = performance.now.bind(performance);
let lastScrollAt = -Infinity;
window.addEventListener(
  "scroll",
  () => {
    lastScrollAt = realNow();
  },
  { capture: true },
);
afterAll(async () => {
  const wait = lastScrollAt + SCROLL_END_WAIT_MS - realNow();
  if (wait > 0) await new Promise((resolve) => realTimers.setTimeout(resolve, wait));
});
// -----------------------------------------------------------------------------

// --- Apollo's devtools suggestion ----------------------------------------------
//
// The first ApolloClient made in development sets a 10s timer to suggest
// installing Apollo's devtools, and the timer reads `window`. A test file that
// ends within 10s of making its first client leaves it to fire after jsdom
// teardown: "window is not defined", failing the run though every test passed.
// Apollo only suggests once, so use that up here, on a fake clock, and drop the
// timer. Then tidy away what the client registered on `window` for devtools.
vi.useFakeTimers({ toFake: ["setTimeout"] });
new ApolloClient({ cache: new InMemoryCache(), devtools: { enabled: true } });
vi.clearAllTimers();
vi.useRealTimers();
delete (window as { __APOLLO_CLIENT__?: unknown }).__APOLLO_CLIENT__;
delete (window as unknown as Record<symbol, unknown>)[Symbol.for("apollo.devtools")];
// -----------------------------------------------------------------------------

// Testing Library only recognises Jest's fake timers (it looks for a `jest` global). After every user-event call it
// waits for a `setTimeout(0)`, advancing fake timers to fire it, so with vitest's frozen clock it would wait forever.
// Its `jest.advanceTimersByTime` is all it uses. vitest's fake `setTimeout` has the `clock` it looks for.
// @see docs/testing-unit-integration.md § "Gotchas"
Object.defineProperty(globalThis, "jest", {
  value: { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) },
  configurable: true,
});

// RTL's auto-cleanup also relies on a global afterEach, which we don't have with
// explicit imports — unmount after every test centrally instead of per-file.
afterEach(cleanup);

// Node's undici fetch (which vitest keeps as global fetch in jsdom) rejects
// AbortSignals created in the jsdom realm, and Apollo Client attaches one to every
// request. Strip signals — Apollo only uses them for cleanup, which tests don't need.
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(input, { ...init, signal: undefined })) as typeof fetch;
window.fetch = globalThis.fetch;

/**
 * jsdom lacks many browser APIs the app (and reused Stash components) touch. These
 * polyfills are intentionally minimal — they only need to exist, not to be accurate.
 */

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

class MockResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (!window.ResizeObserver) {
  window.ResizeObserver = MockResizeObserver;
}

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | null = null;
  readonly rootMargin: string = "";
  readonly thresholds: ReadonlyArray<number> = [];
  readonly scrollMargin: string = "";
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}
if (!window.IntersectionObserver) {
  window.IntersectionObserver = MockIntersectionObserver;
}

if (!window.scrollTo) {
  window.scrollTo = () => {};
}
// The feed scrolls <body> rather than the window while the page is rotated, or scaled down by the guide
if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollBy = () => {};
}

// jsdom implements no part of the Pointer Capture API. Radix's slider calls
// these unconditionally from its own pointer handlers, so without them a
// pointerdown/pointerup on a thumb throws inside an event listener — surfacing
// as an unhandled error that fails the run even when every test passes.
if (!Element.prototype.hasPointerCapture) {
  const captured = new WeakMap<Element, Set<number>>();
  Element.prototype.setPointerCapture = function (pointerId: number) {
    const ids = captured.get(this) ?? new Set<number>();
    ids.add(pointerId);
    captured.set(this, ids);
  };
  Element.prototype.releasePointerCapture = function (pointerId: number) {
    captured.get(this)?.delete(pointerId);
  };
  Element.prototype.hasPointerCapture = function (pointerId: number) {
    return captured.get(this)?.has(pointerId) ?? false;
  };
}

// jsdom leaves the legacy `KeyboardEvent.which` at 0, but browsers set it to the
// charCode (keypress) or keyCode (keydown/keyup) — and Mousetrap, which Stash's
// keybind hooks (e.g. rating shortcuts) use, reads only `which`. Without this,
// Mousetrap bindings never fire under userEvent.
const jsdomWhich = Object.getOwnPropertyDescriptor(UIEvent.prototype, "which");
Object.defineProperty(KeyboardEvent.prototype, "which", {
  configurable: true,
  get(this: KeyboardEvent) {
    return this.charCode || this.keyCode || (jsdomWhich?.get?.call(this) ?? 0);
  },
});

// HTMLMediaElement.play returns a promise in modern browsers
if (!HTMLMediaElement.prototype.play) {
  HTMLMediaElement.prototype.play = () => Promise.resolve();
}
HTMLMediaElement.prototype.play = () => Promise.resolve();
HTMLMediaElement.prototype.pause = () => {};
// jsdom says it can play no media type, so Video.js rejects every source and Stash's source selector falls back
// through them all. Claim the types browsers play natively, like a browser would. HLS/DASH stay unsupported: they need
// Media Source Extensions, which jsdom lacks.
HTMLMediaElement.prototype.canPlayType = (type: string) => (/^video\/(mp4|webm)\b/.test(type) ? "maybe" : "");
HTMLMediaElement.prototype.load = () => {};

// jsdom has no MediaError. Stash's source selector reads its codes (e.g. MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) when a
// source fails, to decide whether to fall back to the next source, so without it the fallback throws instead.
if (typeof globalThis.MediaError === "undefined") {
  class MediaErrorPolyfill {
    static readonly MEDIA_ERR_ABORTED = 1;
    static readonly MEDIA_ERR_NETWORK = 2;
    static readonly MEDIA_ERR_DECODE = 3;
    static readonly MEDIA_ERR_SRC_NOT_SUPPORTED = 4;
    readonly MEDIA_ERR_ABORTED = 1;
    readonly MEDIA_ERR_NETWORK = 2;
    readonly MEDIA_ERR_DECODE = 3;
    readonly MEDIA_ERR_SRC_NOT_SUPPORTED = 4;
    constructor(
      readonly code: number,
      readonly message = "",
    ) {}
  }
  Object.defineProperty(globalThis, "MediaError", { value: MediaErrorPolyfill, writable: true, configurable: true });
}

// jsdom has no Gamepad API
if (typeof navigator.getGamepads !== "function") {
  Object.defineProperty(navigator, "getGamepads", {
    value: () => [null, null, null, null],
    writable: true,
    configurable: true,
  });
}

// useViewportRotate remaps VisualViewport.prototype — jsdom has no such class
if (typeof globalThis.VisualViewport === "undefined") {
  class VisualViewportStub {
    width = 375;
    height = 667;
    offsetLeft = 0;
    offsetTop = 0;
    pageLeft = 0;
    pageTop = 0;
    scale = 1;
    addEventListener() {}
    removeEventListener() {}
  }
  Object.defineProperty(globalThis, "VisualViewport", {
    value: VisualViewportStub,
    writable: true,
    configurable: true,
  });
  if (!("visualViewport" in window)) {
    Object.defineProperty(window, "visualViewport", {
      value: new VisualViewportStub(),
      writable: true,
      configurable: true,
    });
  }
}

// --- External Video.js plugin mocks -----------------------------------------
//
// The Chromecast plugin sets up timers/native bridges that don't exist under
// jsdom. Mock it with a no-op plugin registration.
//
vi.mock("@silvermine/videojs-chromecast", () => {
  const mockPlugin = vi.fn((videojs: { registerPlugin?: (name: string, fn: () => unknown) => void }) => {
    videojs?.registerPlugin?.("chromecast", () => undefined);
  });
  return {
    default: mockPlugin,
  };
});
