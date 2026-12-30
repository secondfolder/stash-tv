import type { MediaItem } from "../features/feed/useMediaItems";
import { useSceneMarkerUpdate } from "stash-ui/dist/src/core/StashService";
import { useSceneUpdate } from "./useSceneUpdate";
import type { SlimTag } from "../components/EditTagSelectionForm";

const tagIdOf = (tag: SlimTag | string) => (typeof tag === "string" ? tag : tag.id);

/** A media item's tags, and ways to change them. A marker's primary tag isn't among them, and can't be removed. */
export function useMediaItemTags(mediaItem: MediaItem) {
  const [updateScene] = useSceneUpdate(mediaItem.entityType === "scene" ? mediaItem.entity : null);
  const [updateMarker] = useSceneMarkerUpdate();

  const tags: SlimTag[] = mediaItem.entity.tags;
  const primaryTag: SlimTag | null = mediaItem.entityType === "marker" ? mediaItem.entity.primary_tag : null;
  const tagIds = tags.map((tag) => tag.id);

  function setTagIds(tagIds: string[]) {
    if (mediaItem.entityType === "scene") {
      updateScene({ variables: { input: { id: mediaItem.entity.id, tag_ids: tagIds } } });
      return;
    }
    const marker = mediaItem.entity;
    updateMarker({
      variables: {
        id: marker.id,
        title: marker.title,
        seconds: marker.seconds,
        end_seconds: marker.end_seconds,
        scene_id: marker.scene.id,
        primary_tag_id: marker.primary_tag.id,
        tag_ids: tagIds,
      },
    });
  }

  return {
    tags,
    primaryTag,
    addTag(tag: SlimTag | string) {
      const tagId = tagIdOf(tag);
      if (tagId !== primaryTag?.id && !tagIds.includes(tagId)) setTagIds([...tagIds, tagId]);
    },
    removeTag(tag: SlimTag | string) {
      const tagId = tagIdOf(tag);
      if (tagId !== primaryTag?.id && tagIds.includes(tagId)) setTagIds(tagIds.filter((id) => id !== tagId));
    },
    setTags: (tags: SlimTag[] | string[]) => setTagIds(tags.map(tagIdOf)),
  };
}
