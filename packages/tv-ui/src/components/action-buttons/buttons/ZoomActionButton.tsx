import React from "react";
import * as yup from "yup";
import { useTvConfig } from "../../../config/tvConfig";
import { useOptionalMediaItemState } from "../../../shared/state/mediaItemState";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import ZoomIcon from "../../../assets/zoom.svg?react";
import ZoomOutlineIcon from "../../../assets/zoom-outline.svg?react";
import type { ActionButtonDefinitionInput } from "./index";
import cx from "classnames";
import { useCycleVideoZoom } from "../../../features/playback/useVideoZoom";
import { Button } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faThumbtack } from "@fortawesome/free-solid-svg-icons";
import { VIDEO_ZOOM_LEVEL_DESCRIPTIONS } from "../../../features/playback/video-zoom";
import { DEFAULT_VIDEO_ZOOM_LEVEL, VIDEO_ZOOM_LEVELS } from "../../../config/video-zoom-levels";
import { useShallow } from "zustand/react/shallow";

const id = "zoom";

export const buttonDefinition = {
  id,
  title: {
    active: "Zoom",
    inactive: "Zoom",
  },
  icon: {
    active: ZoomIcon,
    inactive: ZoomOutlineIcon,
  },
  info: "Tap to change to the next zoom level this video offers. Hold to choose a zoom level from a list, including ones this video doesn't offer, which are then used for the videos that do.",
  components: {
    button: ZoomActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

/**
 * Tapping changes to the next zoom level the video offers. Holding opens a panel listing the levels: the one the
 * video's shown at highlighted, the saved one pinned, and those that don't suit this video greyed out. Choosing one
 * saves it, even a greyed out one, which then applies to the videos it suits.
 *
 * @see docs/video-player.md § "Zoom"
 */
export function ZoomActionButton() {
  const { videoZoomLevel, set: setTvConfig } = useTvConfig(
    useShallow((state) => ({
      videoZoomLevel: state.videoZoomLevel,
      set: state.set,
    })),
  );
  // Outside a slide there's no video, so every level is offered
  const videoZoom = useOptionalMediaItemState((state) => state.videoZoom);
  const currentLevel = videoZoom?.level ?? videoZoomLevel;
  const cycleVideoZoom = useCycleVideoZoom(videoZoom);

  return (
    <ActionButtonBase
      state={currentLevel === DEFAULT_VIDEO_ZOOM_LEVEL ? "inactive" : "active"}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      sidePanelClassName="action-button-zoom"
      onClick={cycleVideoZoom}
      holdForSidePanel
      sidePanel={
        <div className="zoom-levels">
          {VIDEO_ZOOM_LEVELS.map((level) => {
            const available = videoZoom?.options.find((option) => option.level === level)?.available ?? true;
            return (
              <Button
                key={level}
                variant={level === currentLevel ? "primary" : "link"}
                className={cx("zoom-level", { unavailable: !available })}
                aria-pressed={level === videoZoomLevel}
                onClick={() => setTvConfig("videoZoomLevel", level)}
              >
                <span className="zoom-level-name">
                  {level === videoZoomLevel && <FontAwesomeIcon icon={faThumbtack} />}
                  Level {level}
                </span>
                <span className="zoom-level-description">{VIDEO_ZOOM_LEVEL_DESCRIPTIONS[level]}</span>
              </Button>
            );
          })}
        </div>
      }
    />
  );
}
