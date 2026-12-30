import React from "react";
import { Form } from "react-bootstrap";
import { useTvConfig } from "../../../config/tvConfig";
import { useShownFilterStatus } from "../useShownFilterLoading";
import { useMediaItems } from "../../feed/useMediaItems";
import type { StartupChannel } from "../channel-config";
import { ChannelList } from "../ChannelList";
import Select from "../../../components/settings/Select";
import Switch from "../../../components/settings/Switch";
import { useShallow } from "zustand/react/shallow";

const startupChannelOptions: { value: StartupChannel; label: string }[] = [
  { value: "last-viewed", label: "Last viewed" },
  { value: "first", label: "First in list" },
];

/**
 * The settings panel's Channels section: the channel list, why the channel showing has nothing to show if it doesn't,
 * the channel on startup, and limiting scenes to the window's orientation.
 *
 * @see docs/channels.md § "Settings UI"
 */
export function ChannelSettings() {
  const {
    startupChannel,
    onlyShowMatchingOrientation,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      startupChannel: state.startupChannel,
      onlyShowMatchingOrientation: state.onlyShowMatchingOrientation,
      set: state.set,
    })),
  );
  const { mediaItemFiltersLoading, mediaItemFiltersError } = useShownFilterStatus();
  const { positions: mediaItems, mediaItemsLoading } = useMediaItems();
  const noMediaItemsAvailable = !mediaItemFiltersLoading && !mediaItemsLoading && mediaItems.length === 0;

  return (
    <>
      <ChannelList />
      {mediaItemFiltersError ? (
        <div className="error">
          <h2>An error occurred loading the channel.</h2>
          <p>{mediaItemFiltersError instanceof Error ? mediaItemFiltersError.message : "Try reloading the page."}</p>
        </div>
      ) : null}
      {noMediaItemsAvailable && (
        <div className="error">
          <h2>Channel contains no media!</h2>
          <p>No media was found for the current channel. Please choose a different one.</p>
        </div>
      )}
      <Form.Group>
        <label htmlFor="startup-channel">Channel on Startup</label>
        <Select<(typeof startupChannelOptions)[number]>
          inputId="startup-channel"
          value={startupChannelOptions.find((option) => option.value === startupChannel) ?? null}
          onChange={(option: (typeof startupChannelOptions)[number] | null) =>
            option && setTvConfig("startupChannel", option.value)
          }
          options={startupChannelOptions}
        />
        <Form.Text className="text-muted">Which channel to show when Stash TV opens.</Form.Text>
      </Form.Group>
      <Form.Group>
        <Switch
          id="only-show-matching-orientation"
          label="Only Show Scenes Matching Orientation"
          checked={onlyShowMatchingOrientation}
          onChange={(event) => setTvConfig("onlyShowMatchingOrientation", event.target.checked)}
        />
        <Form.Text className="text-muted">
          Limit scenes to only those in the same orientation as the current window.
        </Form.Text>
      </Form.Group>
    </>
  );
}
