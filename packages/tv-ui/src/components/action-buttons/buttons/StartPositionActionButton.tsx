import React from "react";
import * as yup from "yup";
import { useTvConfig } from "../../../config/tvConfig";
import { sharedActionButtonSchema } from "../action-button-config";
import LocationPlayIcon from "../../../assets/location-play-outline.svg?react";
import type { ActionButtonDefinitionInput } from "./index";
import { usePlaybackPositionOptions } from "../../../features/playback/usePlaybackPositionOptions";
import { useCurrentChannelEntityType } from "../../../features/channels/shown-filter";
import { CycleOptionActionButton, cycleOptionTitle } from "./CycleOptionActionButton";
import { useShallow } from "zustand/react/shallow";

const id = "start-position";
const name = "Start point";

export const buttonDefinition = {
  id,
  title: cycleOptionTitle(name, () => usePlaybackPositionOptions().startPositionOptions, "Change start point"),
  icon: LocationPlayIcon,
  info: "Tap to change where videos start playing, cycling through the Start Point options in the Media Player settings. Hold to choose one from a list. Hidden while the channel plays markers, which always play their whole clip.",
  components: {
    button: StartPositionActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

export function StartPositionActionButton() {
  const { startPosition, set: setTvConfig } = useTvConfig(
    useShallow((state) => ({
      startPosition: state.startPosition,
      set: state.set,
    })),
  );
  const { startPositionOptions } = usePlaybackPositionOptions();
  // A marker plays its clip, so where it starts and ends isn't up to these settings
  const channelEntityType = useCurrentChannelEntityType();

  if (channelEntityType === "marker") return null;

  return (
    <CycleOptionActionButton
      id={id}
      name={name}
      options={startPositionOptions}
      value={startPosition}
      unlabelledValue="beginning"
      onChange={(value) => setTvConfig("startPosition", value)}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
    />
  );
}
