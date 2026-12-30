import { gql, type ApolloClient, type TypedDocumentNode } from "@apollo/client";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { ChannelSourceEntityType } from "../../channels/channel-config";
import { fetchByIdsSkippingMissing } from "../../../helpers/fetch-by-ids";

/**
 * What the list editor shows of the scenes or markers in a list, and of those found to add to it: a thumbnail, a title
 * and what tells them apart. Written here rather than in stash-ui's `stash-tv.graphql`, as only the editor needs them.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */

type ListVariables = { ids?: string[]; filter?: GQL.FindFilterType };

export type ListScene = Pick<GQL.Scene, "id" | "title" | "date"> & {
  studio?: Pick<GQL.Studio, "id" | "name"> | null;
  paths: Pick<GQL.ScenePathsType, "screenshot">;
  files: Pick<GQL.VideoFile, "basename" | "duration">[];
};

export const FindScenesForItemListDocument: TypedDocumentNode<{ findScenes: { scenes: ListScene[] } }, ListVariables> =
  gql`
  query FindScenesForItemList($ids: [ID!], $filter: FindFilterType) {
    findScenes(ids: $ids, filter: $filter) {
      scenes {
        id
        title
        date
        studio {
          id
          name
        }
        paths {
          screenshot
        }
        files {
          basename
          duration
        }
      }
    }
  }
`;

export type ListMarker = Pick<GQL.SceneMarker, "id" | "title" | "seconds" | "screenshot"> & {
  primary_tag: Pick<GQL.Tag, "id" | "name">;
  scene: Pick<GQL.Scene, "id" | "title"> & { files: Pick<GQL.VideoFile, "basename">[] };
};

export const FindMarkersForItemListDocument: TypedDocumentNode<
  { findSceneMarkers: { scene_markers: ListMarker[] } },
  ListVariables
> = gql`
  query FindMarkersForItemList($ids: [ID!], $filter: FindFilterType) {
    findSceneMarkers(ids: $ids, filter: $filter) {
      scene_markers {
        id
        title
        seconds
        screenshot
        primary_tag {
          id
          name
        }
        scene {
          id
          title
          files {
            basename
          }
        }
      }
    }
  }
`;

/** A scene or marker as the editor shows it */
export type ListItemInfo = {
  id: string;
  title: string;
  /** What tells it apart: a scene's studio and date, a marker's scene */
  details: string;
  /** A scene's length, or where a marker is in its scene */
  time?: number;
  thumbnail?: string | null;
};

function sceneInfo(scene: ListScene): ListItemInfo {
  return {
    id: scene.id,
    title: scene.title || scene.files[0]?.basename || `Scene ${scene.id}`,
    details: [scene.studio?.name, scene.date].filter(Boolean).join(" · "),
    time: scene.files[0]?.duration,
    thumbnail: scene.paths.screenshot,
  };
}

function markerInfo(marker: ListMarker): ListItemInfo {
  return {
    id: marker.id,
    title: marker.title || marker.primary_tag.name,
    details: marker.scene.title || marker.scene.files[0]?.basename || `Scene ${marker.scene.id}`,
    time: marker.seconds,
    thumbnail: marker.screenshot,
  };
}

/** The scenes or markers with the ids, and those of them no longer in Stash */
export async function fetchListItems(client: ApolloClient<object>, entityType: ChannelSourceEntityType, ids: string[]) {
  if (entityType === "scene") {
    const { found, missing } = await fetchByIdsSkippingMissing(ids, async (pageIds) => {
      const { data } = await client.query({ query: FindScenesForItemListDocument, variables: { ids: pageIds } });
      return data.findScenes.scenes;
    });
    return { found: new Map([...found].map(([id, scene]) => [id, sceneInfo(scene)])), missing };
  }
  const { found, missing } = await fetchByIdsSkippingMissing(ids, async (pageIds) => {
    const { data } = await client.query({ query: FindMarkersForItemListDocument, variables: { ids: pageIds } });
    return data.findSceneMarkers.scene_markers;
  });
  return { found: new Map([...found].map(([id, marker]) => [id, markerInfo(marker)])), missing };
}

/** How many are found for what's typed to add */
const SEARCH_COUNT = 20;

/** The variables finding the scenes or markers matching what's typed */
export function listSearchVariables(query: string): ListVariables & { filter: GQL.FindFilterType } {
  return { filter: { q: query, per_page: SEARCH_COUNT } };
}

/** The scenes or markers matching what's typed, as Stash's own search box matches them */
export async function searchListItems(
  client: ApolloClient<object>,
  entityType: ChannelSourceEntityType,
  query: string,
) {
  const { filter } = listSearchVariables(query);
  if (entityType === "scene") {
    const { data } = await client.query({ query: FindScenesForItemListDocument, variables: { filter } });
    return data.findScenes.scenes.map(sceneInfo);
  }
  const { data } = await client.query({ query: FindMarkersForItemListDocument, variables: { filter } });
  return data.findSceneMarkers.scene_markers.map(markerInfo);
}
