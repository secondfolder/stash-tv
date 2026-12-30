import { useEffect, useMemo, useRef } from "react";
import { useApolloClient, useFragment } from "@apollo/client";
import { getLogger } from "@logtape/logtape";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import {
  type MarkerForTv,
  type MediaItem,
  type MediaItemRef,
  mediaItemFragment,
  mediaItemFromEntity,
} from "../helpers/mediaItem";
import { makeMediaItemPreviewOnly } from "../helpers/makeMediaItemPreviewOnly";
import { useTvConfig } from "../config/tvConfig";
import { usePreviewLengths } from "./usePreviewLengths";
import { useDefaultMarkerLength } from "./useDefaultMarkerLength";
import { useShallow } from "zustand/react/shallow";

const logger = getLogger(["stash-tv", "useLiveMediaItem"]);

function sceneIdOf(mediaItem: MediaItem | undefined) {
  if (!mediaItem) return undefined;
  return mediaItem.entityType === "scene" ? mediaItem.entity.id : mediaItem.entity.scene.id;
}

/**
 * The current data for a feed entry, read live from the Apollo cache. Re-renders only when this entity's data changes
 * (e.g. a rating, tags or play position), and keeps returning the same object otherwise.
 *
 * Returns undefined only while the entity isn't fully in the cache (it's refetched, below). If it later goes missing
 * (e.g. it was deleted and the slide is about to be removed) the last complete data is returned instead, so the slide
 * doesn't blank out.
 *
 * @see docs/media-loading.md § "Live item data"
 */
export function useLiveMediaItem(ref: MediaItemRef): MediaItem | undefined {
  const { data, complete } = useFragment<GQL.SceneDataFragment | MarkerForTv>({
    ...mediaItemFragment(ref.entityType),
    from: ref.cacheId,
  });

  const liveMediaItem = useMemo(
    () => (complete ? mediaItemFromEntity(ref.entityType, data) : undefined),
    [complete, data, ref.entityType],
  );
  const lastCompleteMediaItem = useRef(liveMediaItem);
  if (liveMediaItem) lastCompleteMediaItem.current = liveMediaItem;
  const mediaItem = liveMediaItem ?? lastCompleteMediaItem.current;

  // Some Stash mutations evict the fields they changed rather than updating them (e.g. creating a marker evicts its
  // scene's `scene_markers`), relying on a watched query to refetch them. The feed has no watched queries, so refetch
  // the item's scene ourselves, which completes the fragment again. That includes a slide first rendered after an
  // eviction (e.g. one further down the feed when a scene was deleted), which has no earlier complete data to name its
  // scene from, so the entry itself does.
  const client = useApolloClient();
  const sceneIdToRefetch = complete
    ? undefined
    : (sceneIdOf(lastCompleteMediaItem.current) ??
      (ref.entityType === "scene" ? ref.id.replace(/^scene:/, "") : (data as Partial<MarkerForTv>).scene?.id));
  useEffect(() => {
    if (!sceneIdToRefetch) return;
    client
      .query({ query: GQL.FindSceneDocument, variables: { id: sceneIdToRefetch }, fetchPolicy: "network-only" })
      .catch((error) =>
        logger.error("Failed to refetch scene {sceneId} after its cached data was evicted {*}", {
          sceneId: sceneIdToRefetch,
          error,
        }),
      );
  }, [client, sceneIdToRefetch]);

  const { scenePreviewOnly, markerPreviewOnly } = useTvConfig(
    useShallow((state) => ({
      scenePreviewOnly: state.scenePreviewOnly,
      markerPreviewOnly: state.markerPreviewOnly,
    })),
  );
  const previewOnly = ref.entityType === "scene" ? scenePreviewOnly : markerPreviewOnly;
  const previewLength = usePreviewLengths((previewLengths) => previewLengths[ref.id]);
  const { configuration: stashConfig } = useConfigurationContext();
  const previewSegmentDuration = stashConfig?.general.previewSegmentDuration ?? undefined;
  const previewSegments = stashConfig?.general.previewSegments ?? undefined;
  const defaultMarkerLength = useDefaultMarkerLength();

  return useMemo(
    () =>
      mediaItem && previewOnly
        ? makeMediaItemPreviewOnly(mediaItem, {
            previewLength,
            previewSegmentDuration,
            previewSegments,
            defaultMarkerLength,
          })
        : mediaItem,
    [mediaItem, previewOnly, previewLength, previewSegmentDuration, previewSegments, defaultMarkerLength],
  );
}
