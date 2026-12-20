import { describe, expect, it } from "vitest";
import { installMockStashShims } from "../src/demo/shims";

/**
 * The demo's shims: only the page's own `/graphql` goes to the in-page mock.
 *
 * @see docs/website.md § "How the demo works"
 */

function fakeWindow() {
  const realFetches: string[] = [];
  const realSockets: string[] = [];
  class RealWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url: string | URL) {
      realSockets.push(String(url));
    }
  }
  const target = {
    location: new URL("https://site.example/demo/"),
    fetch: async (input: RequestInfo | URL) => {
      realFetches.push(input instanceof Request ? input.url : String(input));
      return new Response("real");
    },
    WebSocket: RealWebSocket,
  };
  return { target: target as unknown as Window & typeof globalThis, realFetches, realSockets };
}

function fakeMock() {
  const requests: string[] = [];
  const sockets: string[] = [];
  return {
    requests,
    sockets,
    fetch: async (request: Request) => {
      requests.push(`${request.method} ${request.url} ${await request.text()}`);
      return new Response("mock");
    },
    makeSocket: (url: string) => {
      sockets.push(url);
      return { mock: true } as unknown as WebSocket;
    },
  };
}

describe("installMockStashShims", () => {
  it("sends the page's own /graphql to the mock, with its body", async () => {
    const { target, realFetches } = fakeWindow();
    const mock = fakeMock();
    installMockStashShims(mock, target);

    const response = await target.fetch("https://site.example/graphql", { method: "POST", body: "{}" });
    expect(await response.text()).toBe("mock");
    await target.fetch("/graphql", { method: "POST", body: "[]" });
    expect(mock.requests).toEqual(["POST https://site.example/graphql {}", "POST https://site.example/graphql []"]);
    expect(realFetches).toEqual([]);
  });

  it("leaves everything else to the real fetch", async () => {
    const { target, realFetches } = fakeWindow();
    const mock = fakeMock();
    installMockStashShims(mock, target);

    await target.fetch("https://site.example/scene/scene-1/stream");
    await target.fetch("https://elsewhere.example/graphql");
    await target.fetch("/graphql/extra");
    expect(realFetches).toEqual([
      "https://site.example/scene/scene-1/stream",
      "https://elsewhere.example/graphql",
      "/graphql/extra",
    ]);
    expect(mock.requests).toEqual([]);
  });

  it("opens the page's own /graphql socket on the mock, and others for real", () => {
    const { target, realSockets } = fakeWindow();
    const mock = fakeMock();
    installMockStashShims(mock, target);

    const socket = new target.WebSocket("wss://site.example/graphql", "graphql-transport-ws");
    expect(socket).toEqual({ mock: true });
    new target.WebSocket("wss://site.example/vite-hmr");
    expect(mock.sockets).toEqual(["wss://site.example/graphql"]);
    expect(realSockets).toEqual(["wss://site.example/vite-hmr"]);
    // graphql-ws checks a WebSocket implementation has these
    expect(target.WebSocket.OPEN).toBe(1);
  });
});
