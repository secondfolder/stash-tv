import { createYoga } from "graphql-yoga";
import type { DocumentNode, GraphQLSchema } from "graphql";
import type { MockContext } from "./context";

/** A GraphQL operation mock-stash is about to run */
export interface MockOperation {
  document: DocumentNode;
  operationName?: string | null;
  /** Its variables (subscriptions: not given) */
  variables?: unknown;
  /** Executed (a query or mutation over HTTP or the WebSocket), or subscribed to */
  kind: "execute" | "subscribe";
}

export interface CreateMockYogaOptions {
  schema: GraphQLSchema;
  /** The context for a request, given a way to read its headers */
  context: (headers: { header(name: string): string | null | undefined }) => MockContext;
  /**
   * Called for every operation, before it runs (logging, counting, saving the store after a mutation…). One executed
   * waits for any promise it returns
   */
  onOperation?: (operation: MockOperation) => void | Promise<void>;
}

/**
 * The Yoga server both entries use: the Node one (`server.ts`) puts it behind `http`, the browser one (`browser.ts`)
 * calls its `fetch` directly. Kept free of Node APIs.
 */
export function createMockYoga({ schema, context, onOperation }: CreateMockYogaOptions) {
  return createYoga({
    schema,
    graphqlEndpoint: "/graphql",
    landingPage: false,
    logging: false,
    maskedErrors: false,
    cors: { origin: "*" },
    context: ({ request }: { request: Request }) => context({ header: (name) => request.headers.get(name) }),
    plugins: [
      {
        onExecute({
          args,
        }: {
          args: { document: DocumentNode; operationName?: string | null; variableValues?: unknown };
        }) {
          return onOperation?.({
            document: args.document,
            operationName: args.operationName,
            variables: args.variableValues,
            kind: "execute",
          });
        },
        onSubscribe({ args }: { args: { document: DocumentNode; operationName?: string | null } }) {
          void onOperation?.({ document: args.document, operationName: args.operationName, kind: "subscribe" });
        },
      },
    ],
  });
}
