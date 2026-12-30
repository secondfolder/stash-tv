import React from "react";
import * as yup from "yup";
import { Button } from "react-bootstrap";
import TvChannelOutlineIcon from "../../../assets/tv-channel-outline.svg?react";
import cx from "classnames";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import type { ActionButtonDefinitionInput } from "./index";
import { useTvConfig } from "../../../config/tvConfig";
import { useGlobalState } from "../../../base/globalState";
import { useMediaItemFilters } from "../../../features/channels/useMediaItemFilters";
import { useChannelStepping } from "../../../features/channels/useChannelStepping";
import { type ChannelConfig, getChannelName } from "../../../features/channels/channel-config";

const id = "change-channel";

const configSchema = sharedActionButtonSchema.shape({
  buttonType: yup.string().oneOf([id]).required(),
});

export const buttonDefinition = {
  id,
  title: {
    active: "Change channel",
    inactive: "Change channel",
  },
  // A single icon since the button has no active state
  icon: TvChannelOutlineIcon,
  info: "Tap to switch to the next channel. Hold to choose a channel from a list. Only shown once you have more than one channel.",
  components: {
    button: ChangeChannelActionButton,
  },
  configSchema,
} as const satisfies ActionButtonDefinitionInput<yup.InferType<typeof configSchema>>;

/**
 * Switches the feed to another channel: tapping it to the next channel (showing its name in the feedback overlay),
 * holding it opens a panel listing the channels to choose one, the saved ones then any temporary ones under a heading of
 * their own, as the channel settings list them. Not shown while there's only one channel, as there's nothing to change
 * to.
 *
 * @see docs/action-buttons.md § "Per-Button Behaviour"
 */
export function ChangeChannelActionButton() {
  const channels = useTvConfig((state) => state.channels);
  const temporaryChannels = useGlobalState((state) => state.temporaryChannels);
  const { activeChannel, setActiveChannel, availableSavedFilters, availableSavedFiltersLoading } =
    useMediaItemFilters();
  const stepChannel = useChannelStepping();

  const channelName = (channel: ChannelConfig) => {
    const { prefix, name } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading);
    return prefix + name;
  };

  if (channels.length + temporaryChannels.length <= 1) return null;

  return (
    <ActionButtonBase
      state="inactive"
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      sidePanelClassName="action-button-change-channel"
      onClick={() => stepChannel()}
      holdForSidePanel
      sidePanel={({ close }) => {
        const renderChannel = (channel: ChannelConfig) => {
          const isActive = channel.id === activeChannel?.id;
          return (
            <Button
              key={channel.id}
              variant={isActive ? "primary" : "link"}
              aria-current={isActive ? "true" : undefined}
              onClick={() => {
                setActiveChannel(channel.id);
                close();
              }}
            >
              {channelName(channel)}
            </Button>
          );
        };
        return (
          <>
            {channels.map(renderChannel)}
            {temporaryChannels.length > 0 && (
              <>
                <div className="channel-group-label">Temporary Channels</div>
                {temporaryChannels.map(renderChannel)}
              </>
            )}
          </>
        );
      }}
    />
  );
}
