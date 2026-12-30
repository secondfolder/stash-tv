import React from "react";
import { GeoAltFill, PlayFill } from "react-bootstrap-icons";
import { objectTitle } from "stash-ui/dist/src/core/files";
import type { SceneDataFragment } from "stash-ui/dist/src/core/generated-graphql";
import { useHoverTooltip } from "../../../shared/hooks/useHoverTooltip";
import "./MarkerScene.scss";

/**
 * Which scene the marker playing is from, beside its name, with a button to play on into the rest of the scene, and
 * then one to go back to just the marker.
 *
 * @see docs/video-player.md § "Playing on into the whole scene"
 */
export function MarkerScene({
  scene,
  playingScene,
  onChange,
  uiShown,
}: {
  scene: SceneDataFragment;
  playingScene: boolean;
  /** Left out where there's only the marker to play (its preview), so there's no button */
  onChange?: (playingScene: boolean) => void;
  uiShown: boolean;
}) {
  const label = playingScene ? "Play just the marker" : "Play the whole scene from here";
  const { ref, tooltip } = useHoverTooltip({ content: label, placement: "top", disabled: !uiShown });
  const Icon = playingScene ? GeoAltFill : PlayFill;
  return (
    <div className="MarkerScene vjs-control">
      <span className="from">from</span>
      <span className="scene-name">{objectTitle(scene)}</span>
      {onChange && (
        <button type="button" ref={ref} aria-label={label} onClick={() => onChange(!playingScene)}>
          <Icon />
        </button>
      )}
      {tooltip}
    </div>
  );
}
