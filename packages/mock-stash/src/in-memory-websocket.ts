import { handleProtocols, type Server } from "graphql-ws";

/**
 * A stand-in for the browser's `WebSocket`, connected in memory to a graphql-ws server (`makeServer()`) rather than
 * to the network: what the browser entry (`browser.ts`) gives the app in place of a real socket to `/graphql`.
 *
 * It implements as much of `WebSocket` as graphql-ws's client (which Stash's Apollo client uses) needs: the `on…`
 * handlers and `addEventListener`, `send()`, `close()`, `readyState` and `protocol`.
 *
 * ⚠️ Messages are passed to the server without waiting for it: graphql-ws's handler for a `subscribe` message doesn't
 * return until the subscription ends, so waiting would stall the socket on the first subscription.
 */
export class InMemoryWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSING = 2;
  readonly CLOSED = 3;

  readonly url: string;
  readonly protocol: string;
  readonly extensions = "";
  binaryType: BinaryType = "blob";
  readonly bufferedAmount = 0;
  readyState: number = InMemoryWebSocket.CONNECTING;

  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  #toServer: ((data: string) => Promise<void>) | undefined;
  #serverClosed: ((code?: number, reason?: string) => Promise<void>) | undefined;

  constructor(url: string, protocols: string | string[] | undefined, server: Server<unknown>) {
    super();
    this.url = url;
    this.protocol = (protocols && handleProtocols(protocols)) || "";
    // Opens on a later task, as a real socket does, so the caller can set its handlers first
    setTimeout(() => {
      if (this.readyState !== InMemoryWebSocket.CONNECTING) return;
      this.#serverClosed = server.opened(
        {
          protocol: this.protocol,
          send: (data) => {
            if (this.readyState === InMemoryWebSocket.OPEN) this.#dispatch(new MessageEvent("message", { data }));
          },
          close: (code = 1000, reason = "") => this.#closed(code, reason),
          onMessage: (callback) => {
            this.#toServer = callback;
          },
        },
        {},
      );
      this.readyState = InMemoryWebSocket.OPEN;
      this.#dispatch(new Event("open"));
    });
  }

  send(data: string) {
    if (this.readyState !== InMemoryWebSocket.OPEN)
      throw new DOMException("The socket isn't open", "InvalidStateError");
    // Not awaited: see the class's comment
    this.#toServer?.(String(data)).catch((error: unknown) => {
      console.error("[mock-stash] WebSocket message failed", error);
    });
  }

  close(code = 1000, reason = "") {
    if (this.readyState === InMemoryWebSocket.CLOSING || this.readyState === InMemoryWebSocket.CLOSED) return;
    void this.#serverClosed?.(code, reason);
    this.#closed(code, reason);
  }

  #closed(code: number, reason: string) {
    if (this.readyState === InMemoryWebSocket.CLOSED) return;
    this.readyState = InMemoryWebSocket.CLOSED;
    // On a later task, as a real socket's close event is
    setTimeout(() => this.#dispatch(new CloseEvent("close", { code, reason, wasClean: true })));
  }

  #dispatch(event: Event) {
    const handler = (this as unknown as Record<string, unknown>)[`on${event.type}`];
    if (typeof handler === "function") handler.call(this, event);
    this.dispatchEvent(event);
  }
}
