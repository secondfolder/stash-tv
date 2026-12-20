import { makeExecutableSchema } from "@graphql-tools/schema";
import type { GraphQLSchema } from "graphql";
import { resolvers } from "./resolvers";
import type { StashVersion } from "./stash-versions";

/**
 * Builds the executable schema from a Stash version's type definitions and the mock's resolvers. Kept free of Node
 * APIs: the Node entry reads the type definitions from disk (`schema.ts`), the browser entry gets them from Vite
 * (`browser.ts`).
 */
export function buildStashSchema(typeDefs: string, version: StashVersion): GraphQLSchema {
  return makeExecutableSchema({
    typeDefs,
    resolvers,
    // The resolvers are written for develop, so some are for fields a release doesn't have
    resolverValidationOptions: { requireResolversToMatchSchema: version === "develop" ? "error" : "ignore" },
  });
}
