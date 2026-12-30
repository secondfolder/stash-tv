/**
 * What test/setup.ts does for every test file.
 *
 * @see docs/testing-unit-integration.md § "Gotchas"
 */

import { afterEach, expect, it, vi } from "vitest";
import { createClient } from "graphql-ws";

afterEach(() => {
  vi.useRealTimers();
});

it("disposes of a websocket client whose wait to reconnect began while a test had fake timers", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // As Stash's client is set up, with nothing listening on the port
  const client = createClient({ url: "ws://127.0.0.1:1/graphql", retryAttempts: Infinity, shouldRetry: () => true });
  const refused = new Promise((resolve) => client.on("closed", resolve));
  const subscriptionEnded = new Promise<void>((resolve, reject) => {
    client.subscribe({ query: "subscription { any }" }, { next: () => {}, error: reject, complete: resolve });
  });
  await refused;
  // It starts waiting to reconnect a few microtasks after the connection's refused
  await new Promise((resolve) => setImmediate(resolve));
  vi.useRealTimers();

  // Rejects, as the connection it was waiting to make is refused too. What matters is that it settles.
  await Promise.allSettled([client.dispose()]);

  await expect(subscriptionEnded).resolves.toBeUndefined();
});
