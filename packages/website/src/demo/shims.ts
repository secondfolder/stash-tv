import type { BrowserMockStash } from "mock-stash/src/browser";

/**
 * Sends the app's requests to Stash to the in-page mock: `fetch` for GraphQL over HTTP, and `WebSocket` for its
 * subscriptions (Stash's Apollo client opens one to `/graphql` as soon as it's created). Only same-origin `/graphql` is
 * taken: everything else (media, Vite's own socket in dev…) goes to the real ones.
 *
 * ⚠️ Must run before the app's Apollo client is created: it captures `fetch` and opens its socket then.
 *
 * @see docs/website.md § "How the demo works"
 */
export function installMockStashShims(
  mock: Pick<BrowserMockStash, "fetch" | "makeSocket">,
  target: Window & typeof globalThis = window,
) {
  const isMockStash = (url: string | URL) => {
    const parsed = new URL(url, target.location.href);
    return parsed.host === target.location.host && parsed.pathname === "/graphql";
  };

  const realFetch = target.fetch.bind(target);
  target.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input;
    if (isMockStash(url)) {
      return mock.fetch(
        input instanceof Request ? new Request(input, init) : new Request(new URL(url, target.location.href), init),
      );
    }
    return realFetch(input, init);
  };

  const RealWebSocket = target.WebSocket;
  class MockStashWebSocket {
    static readonly CONNECTING = RealWebSocket.CONNECTING;
    static readonly OPEN = RealWebSocket.OPEN;
    static readonly CLOSING = RealWebSocket.CLOSING;
    static readonly CLOSED = RealWebSocket.CLOSED;
    constructor(url: string | URL, protocols?: string | string[]) {
      // A constructor returning an object gives that object to `new`
      return isMockStash(url) ? mock.makeSocket(String(url), protocols) : new RealWebSocket(url, protocols);
    }
  }
  target.WebSocket = MockStashWebSocket as unknown as typeof WebSocket;
}
