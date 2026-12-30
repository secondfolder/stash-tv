import React, { useId, useState } from "react";
import { Badge, Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPenToSquare, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { PlusLg } from "react-bootstrap-icons";
import cx from "classnames";
import { useTvConfig } from "../../../config/tvConfig";
import { setActiveChannel, useActiveChannel } from "../shown-filter";
import { useSavedFilters } from "../useSavedFilters";
import { useChannelListEditing } from "../useChannelListEditing";
import { ConfigList, ConfigListItem } from "../../../components/settings/ConfigList";
import { AddChannelDialog } from "../AddChannelDialog";
import { AddAsChannelButton } from "../AddAsChannelButton";
import { draftKey, getEffectiveSource, useChannelDrafts } from "../channel-drafts";
import { type ChannelConfig, getChannelName } from "../channel-config";
import "./ChannelList.scss";
import { useChannelsState } from "../channelsState";

/**
 * The user's channels: the saved ones, which can be reordered, edited, deleted, and clicked to show in the feed. Then,
 * if there are any, the temporary channels, gone once Stash TV closes: reordered among themselves, edited and deleted
 * in the same way, each with a button saving it (`AddAsChannelButton`) before its edit button. Below both, "Add
 * channel" opens a dialog for adding them (`AddChannelDialog`).
 *
 * @see docs/channels.md § "Settings UI"
 */
export function ChannelList() {
  const channels = useTvConfig((state) => state.channels);
  const temporaryChannels = useChannelsState((state) => state.temporaryChannels);
  const activeChannel = useActiveChannel();
  const { availableSavedFilters, availableSavedFiltersLoading } = useSavedFilters();
  const { canRemoveChannels, removeChannels } = useChannelListEditing();
  const [addingChannel, setAddingChannel] = useState(false);
  const temporaryHeadingId = useId();

  const setChannelsState = useChannelsState((state) => state.set);
  // Channels with unsaved changes to their filters
  const drafts = useChannelDrafts();

  /**
   * Edit the channel's filter. The feed previews it while it's edited, so the changes can be seen, without it becoming
   * the active channel (see `useShownChannel()`)
   */
  const editChannel = (channel: ChannelConfig) => {
    setChannelsState("channelFilterEditor", { channelId: channel.id });
  };

  /** A channel's name, with the prefix saying its filter's type: as edited, if it has unsaved changes */
  const renderChannelTitle = (channel: ChannelConfig) => {
    const draft = drafts[channel.id];
    const sceneDraft = drafts[draftKey(channel.id, "scenes")];
    // As edited, its scene filter too (a marker channel's is named after its name)
    const source = (draft || sceneDraft) && getEffectiveSource(channel, draft, sceneDraft);
    const named = source ? { ...channel, sources: [source] } : channel;
    const { prefix, name } = getChannelName(named, availableSavedFilters, availableSavedFiltersLoading);
    return (
      <span className="channel-title">
        {prefix && <span className="channel-name-prefix">{prefix}</span>}
        <span className="channel-name">{name}</span>
      </span>
    );
  };

  /**
   * A channel's row, which can be dragged by `dragHandleProps` if given. A temporary one isn't marked unsaved, whatever
   * it shows: the list it's in says it's not saved.
   */
  const renderChannel = (channel: ChannelConfig, temporary: boolean, dragHandleProps?: object) => {
    const { sourceInfo } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading);
    const isActive = channel.id === activeChannel?.id;
    const unsaved = !temporary && (!!drafts[channel.id] || !!drafts[draftKey(channel.id, "scenes")]);
    const editable = !sourceInfo?.missing;
    const unsavedTitle = "Its filter has changes that aren't saved to Stash: they're gone once Stash TV is closed";
    // On two lines (see ChannelList.scss), so it takes less of the name's room
    const unsavedLabel = "Unsaved changes";
    return (
      <ConfigListItem
        className={cx("channel", { active: isActive, missing: sourceInfo?.missing, temporary })}
        data-channel-id={channel.id}
        dragHandleProps={dragHandleProps}
        title={
          <>
            <Button
              variant="link"
              className="select-channel"
              aria-current={isActive ? "true" : undefined}
              onClick={() => setActiveChannel(channel.id)}
            >
              {renderChannelTitle(channel)}
            </Button>
            {/* Beside the button choosing the channel, not in it: it opens the channel's filter, as its edit button does */}
            {unsaved &&
              (editable ? (
                <Badge
                  as="button"
                  type="button"
                  className="unsaved-badge"
                  title={`${unsavedTitle}. Click to edit it`}
                  onClick={() => editChannel(channel)}
                >
                  {unsavedLabel}
                </Badge>
              ) : (
                <Badge className="unsaved-badge" title={unsavedTitle}>
                  {unsavedLabel}
                </Badge>
              ))}
          </>
        }
        controls={
          <>
            {temporary && <AddAsChannelButton channel={channel} />}
            {editable && (
              <Button
                variant="link"
                className={cx("edit-channel", "muted")}
                onClick={() => editChannel(channel)}
                aria-label="Edit channel"
              >
                <FontAwesomeIcon icon={faPenToSquare} />
              </Button>
            )}
            {/* There must always be a channel to show */}
            {canRemoveChannels([channel]) && (
              <Button
                variant="link"
                className={cx("delete-channel", "muted")}
                onClick={() => removeChannels([channel])}
                aria-label="Delete channel"
              >
                <FontAwesomeIcon icon={faTrashCan} />
              </Button>
            )}
          </>
        }
      />
    );
  };

  return (
    <div className="ChannelList">
      <Form.Group className="saved-channels">
        <ConfigList<ChannelConfig>
          className="channel-list"
          items={channels}
          onItemsOrderChange={(newOrder) => useTvConfig.getState().set("channels", newOrder)}
          getItemKey={(channel) => channel.id}
          renderItem={({ item: channel, items, getDragHandleProps }) =>
            renderChannel(
              channel,
              false,
              items.length > 1 ? getDragHandleProps({ className: "drag-handle" }) : undefined,
            )
          }
        />
        {!channels.length && (
          <Form.Text className="text-muted">Showing all scenes. Add a channel to choose what the feed shows.</Form.Text>
        )}
      </Form.Group>

      {temporaryChannels.length > 0 && (
        <Form.Group className="temporary-channels" role="group" aria-labelledby={temporaryHeadingId}>
          <h6 id={temporaryHeadingId} className="temporary-channels-heading">
            Temporary Channels
          </h6>
          <Form.Text className="text-muted temporary-channels-description">
            These go once Stash TV is closed, unless they're saved with their +.
          </Form.Text>
          {/* A list of their own: dragging only reorders them among themselves, for as long as they last */}
          <ConfigList<ChannelConfig>
            className="channel-list"
            items={temporaryChannels}
            onItemsOrderChange={(newOrder) => setChannelsState("temporaryChannels", newOrder)}
            getItemKey={(channel) => channel.id}
            // Its handle shown even when it's the only one, as the saved channels' are when there are several
            renderItem={({ item: channel, getDragHandleProps }) =>
              renderChannel(channel, true, getDragHandleProps({ className: "drag-handle" }))
            }
          />
        </Form.Group>
      )}

      {/* Below both lists */}
      <Button variant="primary" className="add-channel" onClick={() => setAddingChannel(true)}>
        <PlusLg aria-hidden /> Add channel
      </Button>
      <AddChannelDialog show={addingChannel} onClose={() => setAddingChannel(false)} />
    </div>
  );
}
