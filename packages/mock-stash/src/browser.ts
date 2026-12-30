/// <reference types="vite/client" />
import { makeServer } from "graphql-ws";
import { buildStashSchema } from "./schema-core";
import { createStore, type MockStore } from "./store";
import { createContextFactory, type ContextHolder } from "./context";
import { createMockYoga, type MockOperation } from "./yoga";
import { InMemoryWebSocket } from "./in-memory-websocket";
import type { Fixtures } from "./types";

/**
 * mock-stash's browser entry: the same schema, resolvers and store as the Node server (`server.ts`), with no server.
 * The website's demo runs it in the visitor's tab, sending the app's GraphQL requests to `fetch` and its WebSocket to
 * `makeSocket` (see docs/website.md).
 *
 * ⚠️ Everything it imports must stay free of Node APIs (`node:*`, `process`). Only Vite can build it: the schema comes
 * from `import.meta.glob`.
 *
 * It serves Stash develop's schema only, the version Stash TV is built against.
 */

const typeDefinitionFiles = import.meta.glob<string>("../../stash-ui/stash/graphql/schema/**/*.graphql", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Stash develop's GraphQL type definitions, as the Node entry's `loadStashTypeDefinitions()` gives them */
export function browserStashTypeDefinitions(): string {
  return Object.keys(typeDefinitionFiles)
    .sort()
    .map((file) => `\n${typeDefinitionFiles[file]}`)
    .join("");
}

export interface StartBrowserMockStashOptions {
  /** The records to start from, unless `store` is given */
  fixtures: Fixtures;
  /** A store to use as it is (e.g. one restored with `restoreStore()`), in place of a fresh one from `fixtures` */
  store?: MockStore;
  /** The origin the media URLs it gives start with (e.g. `location.origin`) */
  baseUrl: string;
  /** Called for every operation, before it runs (e.g. to save the store after a mutation) */
  onOperation?: (operation: MockOperation) => void;
}

export interface BrowserMockStash {
  /** Answers a GraphQL-over-HTTP request to `/graphql` */
  fetch(request: Request): Promise<Response>;
  /** A `WebSocket` stand-in connected to the mock's graphql-ws server (see `InMemoryWebSocket`) */
  makeSocket(url: string, protocols?: string | string[]): WebSocket;
  store: MockStore;
}

export function startBrowserMockStash(options: StartBrowserMockStashOptions): BrowserMockStash {
  const store = options.store ?? createStore(structuredClone(options.fixtures));
  const schema = buildStashSchema(browserStashTypeDefinitions(), "develop");
  const holder: ContextHolder = { storeFor: () => store, baseUrl: options.baseUrl, stashVersion: "develop" };
  const context = createContextFactory(holder);
  const yoga = createMockYoga({ schema, context: () => context(undefined), onOperation: options.onOperation });
  // Yoga's execute and subscribe, so its plugins (`onOperation`) see the socket's operations too, and they use the
  // same copy of graphql as the schema
  const enveloped = yoga.getEnveloped({});
  const socketServer = makeServer({
    schema,
    context: () => context(undefined),
    execute: enveloped.execute,
    subscribe: enveloped.subscribe,
  });
  return {
    fetch: (request) => Promise.resolve(yoga.fetch(request)),
    makeSocket: (url, protocols) => new InMemoryWebSocket(url, protocols, socketServer) as unknown as WebSocket,
    store,
  };
}

export { createStore, serializeStore, restoreStore, type MockStore, type SerializedStore } from "./store";
export {
  createDefaultFixtureRecords,
  MEDIA_SPECS,
  mediaFileFor,
  type MediaFileFacts,
  type MediaFactsLookup,
} from "./fixture-records";
export type { MockOperation } from "./yoga";
export type * from "./types";
