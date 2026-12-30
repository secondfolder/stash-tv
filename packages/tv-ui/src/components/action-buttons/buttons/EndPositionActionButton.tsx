import React from "react";
import * as yup from "yup";
import { useTvConfig } from "../../../config/tvConfig";
import { sharedActionButtonSchema } from "../action-button-config";
import LocationStopIcon from "../../../assets/location-stop-outline.svg?react";
import type { ActionButtonDefinitionInput } from "./index";
import { usePlaybackPositionOptions } from "../../../features/playback/usePlaybackPositionOptions";
import { useCurrentChannelEntityType } from "../../../features/channels/shown-filter";
import { CycleOptionActionButton, cycleOptionTitle } from "./CycleOptionActionButton";
import { useShallow } from "zustand/react/shallow";

const id = "end-position";
const name = "End point";

export const buttonDefinition = {
  id,
  title: cycleOptionTitle(name, () => usePlaybackPositionOptions().endPositionOptions, "Change end point"),
  icon: LocationStopIcon,
  info: "Tap to change where videos stop playing, cycling through the End Point options in the Media Player settings. Hold to choose one from a list. Hidden while the channel plays markers, which always play their whole clip.",
  components: {
    button: EndPositionActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

export function EndPositionActionButton() {
  const { endPosition, set: setTvConfig } = useTvConfig(
    useShallow((state) => ({
      endPosition: state.endPosition,
      set: state.set,
    })),
  );
  const { endPositionOptions } = usePlaybackPositionOptions();
  // A marker plays its clip, so where it starts and ends isn't up to these settings
  const channelEntityType = useCurrentChannelEntityType();

  if (channelEntityType === "marker") return null;

  return (
    <CycleOptionActionButton
      id={id}
      name={name}
      options={endPositionOptions}
      value={endPosition}
      unlabelledValue="video-end"
      onChange={(value) => setTvConfig("endPosition", value)}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
    />
  );
}
