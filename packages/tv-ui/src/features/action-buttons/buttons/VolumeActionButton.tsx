import React from "react";
import * as yup from "yup";
import { useTvConfig } from "../../../config/tvConfig";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import { faVolumeHigh as faVolume } from "@fortawesome/free-solid-svg-icons";

import VolumeMuteOutlineIcon from "../../../assets/volume-mute-outline.svg?react";
import type { ActionButtonDefinitionInput } from "./";
import cx from "classnames";
import { UAParser } from "ua-parser-js";
import Slider from "../../../shared/components/controls/slider";
import { toggleMute } from "../../playback/volume";
import { useShallow } from "zustand/react/shallow";

const id = "volume";

export const buttonDefinition = {
  id,
  title: {
    active: "Volume",
    inactive: "Volume",
  },
  icon: {
    active: faVolume,
    inactive: VolumeMuteOutlineIcon,
  },
  info: "Tap to mute, or unmute back to the volume you had. Hold for a volume slider (except on iPhones and iPads, where a video's volume can't be set, only muted).",
  components: {
    button: VolumeActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

/**
 * Tapping mutes, or unmutes back to the volume it was muted at. Holding opens a volume slider, except on iOS, where a
 * video's volume can't be set from code (only muted), so there a hold does nothing more than a tap.
 *
 * @see docs/action-buttons.md § "Per-Button Behaviour"
 */
export function VolumeActionButton() {
  const { volume, set: setTvConfig } = useTvConfig(useShallow((state) => ({ volume: state.volume, set: state.set })));

  // iOS does not let us control a video's volume programmatically, just mute toggling
  const canSetVolume = !UAParser().os.name?.includes("iOS");

  return (
    <ActionButtonBase
      state={Boolean(volume) ? "active" : "inactive"}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "mute", "hide-on-ui-hide")}
      onClick={toggleMute}
      holdForSidePanel
      sidePanel={
        canSetVolume ? (
          <Slider
            min={0}
            max={100}
            value={[volume * 100]}
            onValueChange={(e) => setTvConfig("volume", Number(e[0]) / 100)}
          />
        ) : undefined
      }
    />
  );
}
