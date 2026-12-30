import { gql, type TypedDocumentNode } from "@apollo/client";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";

/** Only some plugins' config, rather than everything there is to configure as Stash's own `Configuration` query asks for */
export const PluginConfigDocument: TypedDocumentNode<
  { configuration: Pick<GQL.ConfigResult, "plugins"> },
  { pluginIds: string[] }
> = gql`
  query StashTvPluginConfig($pluginIds: [ID!]) {
    configuration {
      plugins(include: $pluginIds)
    }
  }
`;
