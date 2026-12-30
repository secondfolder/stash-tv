import React, { useEffect, useState } from "react";
import { useLatest } from "react-use";
import { objectKeys } from "ts-extras";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../../../config/tvConfig";
import { toggleFullscreen } from "../../../helpers/fullscreen";
import type { MediaItem } from "../../../helpers/mediaItem";
import { isPictureInPictureSupported, togglePictureInPicture } from "../../../features/playback/picture-in-picture";
import type { ShortcutActionId } from "../../../features/input/shortcut-actions/actions";
import { onShortcut } from "../../../features/input/shortcut-actions/input";
import { toggleMute } from "../../../features/playback/volume";
import { useRatingShortcuts } from "../../../hooks/rating/useRatingShortcuts";
import { toggleLooping } from "../../../features/playback/useCustomLoop";
import { useDeleteMediaItemDialog } from "../../../hooks/useDeleteMediaItemDialog";
import { useMediaItemTags } from "../../../hooks/useMediaItemTags";
import { useGetPlayer } from "../../../shared/hooks/usePlayer";
import { useSceneInfoOpen } from "../../../hooks/useSceneInfoOpen";
import { useCycleVideoZoom } from "../../../features/playback/useVideoZoom";
import { useMediaItemState } from "../../../shared/state/mediaItemState";
import { Modal } from "../../containers/Modal";
import { EditTagsContents } from "../../EditTagsContents";

/**
 * The shortcuts that act on a slide, while it's the current one, and the dialogs they open. (Those for seeking are
 * `useShortcutSeeking()`'s, and those that change slide are `VideoScroller`'s.)
 */
export function SlideShortcuts({
  mediaItem,
  scene,
  isCurrentVideo,
  onMediaItemDeleted,
}: {
  mediaItem: MediaItem;
  scene: GQL.SceneDataFragment;
  isCurrentVideo: boolean;
  onMediaItemDeleted: () => void;
}) {
  const getPlayer = useGetPlayer();
  const { videoZoom, customLoop } = useMediaItemState((state) => ({
    videoZoom: state.videoZoom,
    customLoop: state.customLoop,
  }));
  const cycleVideoZoom = useCycleVideoZoom(videoZoom);
  const { sceneInfoOpen, setSceneInfoOpen } = useSceneInfoOpen();
  const { open: openDeleteConfirmation, dialog: deleteDialog } = useDeleteMediaItemDialog(
    mediaItem,
    onMediaItemDeleted,
  );
  const { tags, primaryTag, setTags } = useMediaItemTags(mediaItem);
  const [showTagEditor, setShowTagEditor] = useState(false);

  const setTvConfig = useTvConfig((state) => state.set);
  const handlers = {
    delete: () => openDeleteConfirmation(),
    "toggle-scene-info": () => setSceneInfoOpen(!sceneInfoOpen),
    "edit-tags": () => setShowTagEditor(true),
    "toggle-mute": toggleMute,
    "toggle-viewport-rotation": () => setTvConfig("viewportRotation", (prev) => (prev ? 0 : 270)),
    "cycle-zoom": cycleVideoZoom,
    "toggle-looping": () => toggleLooping(customLoop),
    "toggle-subtitles": () => setTvConfig("showSubtitles", (prev) => !prev),
    "toggle-fullscreen": () => void toggleFullscreen(),
    "toggle-pip": () => {
      if (!isPictureInPictureSupported()) return;
      // Failures are logged; unlike the action button there's nowhere to show a note
      void togglePictureInPicture(getPlayer());
    },
  } satisfies Partial<Record<ShortcutActionId, () => void>>;
  const latestHandlers = useLatest(handlers);
  useEffect(() => {
    if (!isCurrentVideo) return;
    return onShortcut("press", (trigger) => {
      const action = trigger.match(objectKeys(latestHandlers.current));
      if (action) latestHandlers.current[action]();
    });
  }, [isCurrentVideo]);

  // Every rendered slide calls this but only the current one binds the keys. Markers rate their parent scene.
  useRatingShortcuts(scene, { enabled: isCurrentVideo });

  const closeTagEditor = () => setShowTagEditor(false);
  return (
    <>
      {deleteDialog}
      {showTagEditor && (
        <Modal show onHide={closeTagEditor}>
          <Modal.Header closeButton>
            <Modal.Title>Edit tags</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <EditTagsContents initialTags={tags} primaryTag={primaryTag} save={setTags} cancel={closeTagEditor} />
          </Modal.Body>
        </Modal>
      )}
    </>
  );
}
