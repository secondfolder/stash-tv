import { gql, type TypedDocumentNode } from "@apollo/client";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";

/**
 * The queries finding performers, tags, studios and scenes matching what's typed into the search palette, with what its
 * suggestions show of each, and how many scenes and markers match. Written here rather than in stash-ui's `stash-tv.graphql`, as only the search needs them.
 *
 * @see docs/search.md § "Suggestions"
 */

type SearchVariables = { filter: GQL.FindFilterType };

export type SearchPerformer = Pick<
  GQL.Performer,
  | "id"
  | "name"
  | "disambiguation"
  | "alias_list"
  | "image_path"
  | "favorite"
  | "country"
  | "birthdate"
  | "death_date"
  | "scene_count"
>;

export const SearchPerformersForTvDocument: TypedDocumentNode<
  { findPerformers: { performers: SearchPerformer[] } },
  SearchVariables
> = gql`
  query SearchPerformersForTv($filter: FindFilterType) {
    findPerformers(filter: $filter) {
      performers {
        id
        name
        disambiguation
        alias_list
        image_path
        favorite
        country
        birthdate
        death_date
        scene_count
      }
    }
  }
`;

export type SearchTag = Pick<
  GQL.Tag,
  "id" | "name" | "aliases" | "image_path" | "favorite" | "scene_count" | "scene_marker_count"
> & {
  parents: Pick<GQL.Tag, "id" | "name">[];
};

export const SearchTagsForTvDocument: TypedDocumentNode<{ findTags: { tags: SearchTag[] } }, SearchVariables> = gql`
  query SearchTagsForTv($filter: FindFilterType) {
    findTags(filter: $filter) {
      tags {
        id
        name
        aliases
        image_path
        favorite
        scene_count
        scene_marker_count
        parents {
          id
          name
        }
      }
    }
  }
`;

export type SearchStudio = Pick<GQL.Studio, "id" | "name" | "aliases" | "image_path" | "favorite" | "scene_count"> & {
  parent_studio?: Pick<GQL.Studio, "id" | "name"> | null;
};

export const SearchStudiosForTvDocument: TypedDocumentNode<
  { findStudios: { studios: SearchStudio[] } },
  SearchVariables
> = gql`
  query SearchStudiosForTv($filter: FindFilterType) {
    findStudios(filter: $filter) {
      studios {
        id
        name
        aliases
        image_path
        favorite
        scene_count
        parent_studio {
          id
          name
        }
      }
    }
  }
`;

export type SearchScene = Pick<GQL.Scene, "id" | "title" | "date"> & {
  studio?: Pick<GQL.Studio, "id" | "name"> | null;
  paths: Pick<GQL.ScenePathsType, "screenshot">;
  files: Pick<GQL.VideoFile, "id" | "basename" | "duration">[];
};

/** The scenes suggested, and how many match in all, as "Scenes matching" shows */
export const SearchScenesForTvDocument: TypedDocumentNode<
  { findScenes: { count: number; scenes: SearchScene[] } },
  SearchVariables
> = gql`
  query SearchScenesForTv($filter: FindFilterType) {
    findScenes(filter: $filter) {
      count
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
          id
          basename
          duration
        }
      }
    }
  }
`;

/** How many markers match, as "Markers matching" shows */
export const SearchMarkerCountForTvDocument: TypedDocumentNode<
  { findSceneMarkers: { count: number } },
  SearchVariables
> = gql`
  query SearchMarkerCountForTv($filter: FindFilterType) {
    findSceneMarkers(filter: $filter) {
      count
    }
  }
`;

/**
 * How many of each kind are fetched for what's typed, sorted by name, before being ranked by how well they match. Stash
 * decides what matches, and the search only ranks what it's given: more aren't fetched to make up for what this misses
 */
export const SEARCH_FETCH_COUNT = 25;

/** The variables finding the entities whose names (or aliases) match the text */
export function searchVariables(query: string): SearchVariables {
  return { filter: { q: query, per_page: SEARCH_FETCH_COUNT, sort: "name", direction: GQL.SortDirectionEnum.Asc } };
}

/** The variables finding the scenes matching the text, as Stash's own search box matches them */
export function sceneSearchVariables(query: string): SearchVariables {
  return { filter: { q: query, per_page: SEARCH_FETCH_COUNT, sort: "title", direction: GQL.SortDirectionEnum.Asc } };
}

/** The variables counting the markers matching the text, without fetching any */
export function markerCountVariables(query: string): SearchVariables {
  return { filter: { q: query, per_page: 0 } };
}
