import React from "react";
import * as yup from "yup";
import cx from "classnames";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import type { ActionButtonDefinitionInput } from "./index";
import { useMediaItemState } from "../../../shared/state/mediaItemState";

import FilmStripIcon from "../../../assets/film-strip.svg?react";
import FilmStripOutlineIcon from "../../../assets/film-strip-outline.svg?react";

const id = "timeline-frames";

export const buttonDefinition = {
  id,
  title: {
    active: "Hide video frames",
    inactive: "Show video frames",
  },
  icon: {
    active: FilmStripIcon,
    inactive: FilmStripOutlineIcon,
  },
  info: "Shows frames from the video, to tap one to jump to it. They can also be pulled up by dragging up from the progress bar while scrubbing. Needs the scene's sprite to have been generated in Stash.",
  components: {
    button: TimelineFramesActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

/**
 * Opens the slide's timeline frames as a strip, as dragging up from the progress bar does. While they're open, pressing
 * it closes them, as any action button does (see `ActionButtonStack`). Not rendered on slides with none (previews).
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
export function TimelineFramesActionButton() {
  const timelineFrames = useMediaItemState((state) => state.timelineFrames);
  if (!timelineFrames) return null;
  return (
    <ActionButtonBase
      state={timelineFrames.open ? "active" : "inactive"}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      onClick={timelineFrames.show}
    />
  );
}
