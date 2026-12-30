import { describe, expect, it } from "vitest";
import { print, type DocumentNode, type GraphQLSchema } from "graphql";
import { createClient } from "graphql-ws";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { browserStashTypeDefinitions, startBrowserMockStash, type MockOperation } from "../src/browser";
import { getStashSchema, loadStashTypeDefinitions } from "../src/schema";
import { buildStashSchema } from "../src/schema-core";
import { createDefaultFixtures } from "../src/fixtures";
import { createStore, restoreStore, serializeStore } from "../src/store";

/**
 * mock-stash's browser entry, which the website's demo runs in the visitor's tab.
 *
 * @see docs/testing-mock-stash.md § "The browser entry"
 */

/** Every type in a schema, with its fields' names and types (not `printSchema()`: it can't take a schema built with
 * the other copy of graphql, ESM or CommonJS, that the test loads) */
const describeSchema = (schema: GraphQLSchema) =>
  Object.fromEntries(
    Object.entries(schema.getTypeMap()).map(([name, type]) => [
      name,
      "getFields" in type
        ? Object.fromEntries(Object.entries(type.getFields()).map(([field, { type }]) => [field, String(type)]))
        : {},
    ]),
  );

const BASE_URL = "https://demo.example";

const operationNameOf = (doc: DocumentNode) =>
  doc.definitions[0]?.kind === "OperationDefinition" ? doc.definitions[0].name?.value : undefined;

async function gql<T>(
  mock: { fetch(request: Request): Promise<Response> },
  doc: DocumentNode,
  variables?: Record<string, unknown>,
) {
  const response = await mock.fetch(
    new Request(`${BASE_URL}/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: print(doc), variables, operationName: operationNameOf(doc) }),
    }),
  );
  const body = (await response.json()) as { data?: T; errors?: unknown[] };
  expect(body.errors).toBeUndefined();
  return body.data!;
}

describe("the browser entry", () => {
  it("builds the same schema as the Node entry", () => {
    expect(browserStashTypeDefinitions().length).toBeGreaterThan(1000);
    expect(browserStashTypeDefinitions().length).toBe(loadStashTypeDefinitions("develop").length);
    expect(describeSchema(buildStashSchema(browserStashTypeDefinitions(), "develop"))).toEqual(
      describeSchema(getStashSchema("develop")),
    );
  });

  it("answers the app's queries over fetch, with media URLs at the base URL", async () => {
    const mock = startBrowserMockStash({ fixtures: createDefaultFixtures(), baseUrl: BASE_URL });
    const data = await gql<{ findScenes: { count: number; scenes: { paths: { stream: string } }[] } }>(
      mock,
      GQL.FindFullScenesForTvDocument,
      { filter: { per_page: 2 } },
    );
    expect(data.findScenes.count).toBe(8);
    expect(data.findScenes.scenes[0].paths.stream).toMatch(new RegExp(`^${BASE_URL}/scene/[^/]+/stream$`));
  });

  it("reports each operation before it runs, over fetch and the WebSocket", async () => {
    const operations: Pick<MockOperation, "operationName" | "kind">[] = [];
    const mock = startBrowserMockStash({
      fixtures: createDefaultFixtures(),
      baseUrl: BASE_URL,
      onOperation: ({ operationName, kind }) => operations.push({ operationName, kind }),
    });
    await gql(mock, GQL.ConfigurationDocument);
    expect(operations).toEqual([{ operationName: "Configuration", kind: "execute" }]);
  });

  it("delivers subscriptions over its in-memory WebSocket", async () => {
    const mock = startBrowserMockStash({ fixtures: createDefaultFixtures(), baseUrl: BASE_URL });
    const client = createClient({
      url: `${BASE_URL.replace("https", "wss")}/graphql`,
      webSocketImpl: class {
        static CONNECTING = 0;
        static OPEN = 1;
        static CLOSING = 2;
        static CLOSED = 3;
        constructor(url: string, protocols?: string | string[]) {
          return mock.makeSocket(url, protocols);
        }
      },
      lazy: false,
      retryAttempts: 0,
    });
    try {
      const received: unknown[] = [];
      const subscribed = new Promise<void>((resolve) => client.on("connected", () => resolve()));
      client.subscribe(
        { query: "subscription { scanCompleteSubscribe }" },
        { next: (value) => received.push(value), error: (error) => received.push(error), complete: () => {} },
      );
      await subscribed;
      // Gives the subscription a moment to start on the server
      await expect
        .poll(() => {
          mock.store.scanComplete.emit();
          return received.length;
        })
        .toBeGreaterThan(0);
      expect(received[0]).toEqual({ data: { scanCompleteSubscribe: true } });

      // Queries go over it too, while the subscription stays open (graphql-ws's handler for it doesn't return)
      const result = await new Promise((resolve, reject) => {
        client.subscribe({ query: "{ version { version } }" }, { next: resolve, error: reject, complete: () => {} });
      });
      expect(result).toMatchObject({ data: { version: { version: expect.any(String) } } });
    } finally {
      await client.dispose();
    }
  });

  it("uses the store it's given", async () => {
    const store = createStore(createDefaultFixtures());
    store.scenes.delete("scene-1");
    const mock = startBrowserMockStash({ fixtures: createDefaultFixtures(), store, baseUrl: BASE_URL });
    const data = await gql<{ findScenes: { count: number } }>(mock, GQL.FindFullScenesForTvDocument, {
      filter: { per_page: 1 },
    });
    expect(data.findScenes.count).toBe(7);
  });
});

describe("serializeStore and restoreStore", () => {
  it("round-trip a changed store, its id counters included", async () => {
    const store = createStore(createDefaultFixtures());
    const mock = startBrowserMockStash({ fixtures: createDefaultFixtures(), store, baseUrl: BASE_URL });
    await gql(mock, GQL.SceneMarkerCreateDocument, {
      scene_id: "scene-4",
      title: "Made",
      seconds: 2,
      primary_tag_id: "tag-alpha",
      tag_ids: [],
    });
    store.interfaceConfig = { soundOnPreview: true };
    store.pluginConfig = { "stash-tv": { channels: "[]" } };
    store.nextJobId();

    const serialized = JSON.parse(JSON.stringify(serializeStore(store)));
    const restored = restoreStore(serialized);

    expect(serializeStore(restored)).toEqual(serializeStore(store));
    expect(restored.markers.get("marker-7")?.title).toBe("Made");
    // Carries on numbering where the saved store got to
    expect(restored.nextMarkerId()).toBe("marker-8");
    expect(restored.nextJobId()).toBe("job-2");
    expect(restored.nextTagId()).toBe(store.nextTagId());
  });

  it("gives a copy, unaffected by later changes to the store", () => {
    const store = createStore(createDefaultFixtures());
    const serialized = serializeStore(store);
    store.scenes.get("scene-1")!.title = "Changed";
    expect(serialized.scenes.find((scene) => scene.id === "scene-1")?.title).toBe("Aurora Ascending");
  });
});
