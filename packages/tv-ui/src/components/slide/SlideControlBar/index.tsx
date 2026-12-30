import React from "react";
import { createPortal } from "react-dom";
import cx from "classnames";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGamepad } from "@fortawesome/free-solid-svg-icons";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { MediaItem } from "../../../helpers/mediaItem";
import { useGamepadStatus } from "../../../hooks/useGamepadStatus";
import { usePlayer } from "../../../hooks/usePlayer";
import { useSceneStreamSelection } from "../../../hooks/useSceneStreamSelection";
import { isDirectStream, ORIGINAL_RESOLUTION_LABEL } from "../../ScenePlayer/video.js/source-selector-access";
import { MarkerScene } from "../MarkerScene";
import { PlayingMarkers } from "../PlayingMarkers";

/** What a slide adds to its player's control bar: the markers playing, the stream chosen, and a gamepad connecting */
export function SlideControlBar({
  mediaItem,
  scene,
  playingScene,
  onPlayScene,
  uiShown,
}: {
  mediaItem: MediaItem;
  scene: GQL.SceneDataFragment;
  /** Whether a marker's slide is playing its whole scene, and changing that, where it can (see `MarkerScene`) */
  playingScene: boolean;
  onPlayScene?: (playingScene: boolean) => void;
  uiShown: boolean;
}) {
  const controlBar = usePlayer()?.getChild("ControlBar")?.el();
  const { selectedStream } = useSceneStreamSelection();
  const { connectedAt: gamepadConnectedAt } = useGamepadStatus();
  if (!controlBar) return null;

  // Its indicator fades out after a few seconds, which it would do again on each new slide
  const gamepadJustConnected = gamepadConnectedAt !== null && Date.now() - gamepadConnectedAt <= 6000;
  const isMarker = mediaItem.entityType === "marker";
  return createPortal(
    <>
      <div className={cx("center-controls", { "with-scene": isMarker })}>
        <PlayingMarkers mediaItem={mediaItem} />
        {isMarker && <MarkerScene scene={scene} playingScene={playingScene} onChange={onPlayScene} uiShown={uiShown} />}
      </div>
      <div className="vjs-custom-control-spacer vjs-spacer">&nbsp;</div>
      <div className="right-controls">
        {selectedStream && !isDirectStream(selectedStream) && (
          <div className="vjs-control current-stream-indicator">
            {selectedStream.resolutionName !== ORIGINAL_RESOLUTION_LABEL && `${selectedStream.resolutionName} `}
            {selectedStream.format}
          </div>
        )}
        {gamepadJustConnected && (
          <FontAwesomeIcon icon={faGamepad} className="vjs-control gamepad-connected-indicator" />
        )}
      </div>
    </>,
    controlBar,
  );
}
