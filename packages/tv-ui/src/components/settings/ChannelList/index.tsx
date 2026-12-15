import React, { useMemo, useState } from "react";
import { Badge, Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPenToSquare, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { PlusLg } from "react-bootstrap-icons";
import cx from "classnames";
import { useTvConfig } from "../../../store/tvConfig";
import { showTemporarySource, useMediaItemFilters } from "../../../hooks/useMediaItemFilters";
import { useChannelListEditing } from "../../../hooks/useChannelListEditing";
import { ConfigList, ConfigListItem } from "../ConfigList";
import { AddChannelDialog } from "../AddChannelDialog";
import { useGlobalState } from "../../../store/globalState";
import { getEffectiveSource, useChannelDrafts } from "../../channels/channel-drafts";
import {
  ChannelConfig,
  ChannelSourceTarget,
  channelForTarget,
  getChannelName,
  getFiltersNotChannels,
  getSourceTargetKey,
  isTemporaryChannel,
  persistedChannels,
} from "../../channels/channel-config";
import "./ChannelList.scss";

/**
 * The user's list of channels: reorder, edit, delete, and click one to show it in the feed. Below it, "Add channel"
 * opens a dialog for adding them (`AddChannelDialog`). The temporary channel showing a filter that isn't a channel yet
 * is listed as that filter, greyed out, with a button adding it as a channel in its place.
 *
 * @see docs/channels.md § "Settings UI"
 */
export function ChannelList() {
  const { channels, set: setTvConfig } = useTvConfig()
  const { activeChannel, setActiveChannel, availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters()
  const { addChannel, canRemoveChannels, removeChannels } = useChannelListEditing()
  const [addingChannel, setAddingChannel] = useState(false)

  const { set: setGlobalState } = useGlobalState()
  // Channels with unsaved changes to their filters
  const drafts = useChannelDrafts()
  // The temporary channel goes when Stash TV closes, so it doesn't count towards there being one to show
  const savedChannels = persistedChannels(channels)
  const temporaryChannel = channels.find(isTemporaryChannel)
  const temporaryTargetKey = temporaryChannel && getSourceTargetKey(temporaryChannel.sources[0])

  const filtersNotChannels = useMemo(
    () => getFiltersNotChannels(channels, availableSavedFilters),
    [channels, availableSavedFilters],
  )

  // Whether the temporary channel is showing one of those (chosen from them), which is shown as theirs (greyed out, with
  // a button adding it as a channel), not as the temporary channel
  const temporaryIsOtherFilter = filtersNotChannels.some(({ target }) => getSourceTargetKey(target) === temporaryTargetKey)

  /**
   * Edit the channel's filter. The feed previews it while it's edited, so the changes can be seen, without it becoming
   * the active channel (see `useMediaItemFilters()`'s `shownChannel`)
   */
  const editChannel = (channel: ChannelConfig) => {
    setGlobalState("channelFilterEditor", { channelId: channel.id })
  }

  /** A channel's name, with the prefix saying its filter's type: as edited, if it has unsaved changes */
  const renderChannelTitle = (channel: ChannelConfig) => {
    const draft = drafts[channel.id]
    const source = draft && getEffectiveSource(channel, draft)
    const named = source ? { ...channel, sources: [source] } : channel
    const { prefix, name } = getChannelName(named, availableSavedFilters, availableSavedFiltersLoading)
    return <span className="channel-title">
      {prefix && <span className="channel-name-prefix">{prefix}</span>}
      <span className="channel-name">{name}</span>
    </span>
  }

  /** A channel's row, which can be dragged by `dragHandleProps` if given */
  const renderChannel = (channel: ChannelConfig, dragHandleProps?: object) => {
    // Channels have a single source for now
    const source = channel.sources[0]
    const { sourceInfo } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading)
    const isActive = channel.id === activeChannel?.id
    const temporary = isTemporaryChannel(channel)
    const unsaved = !temporary && !!drafts[channel.id]
    const editable = !sourceInfo?.missing
    const unsavedTitle = temporary
      ? "Not saved: it's gone once Stash TV is closed"
      : "Its filter has changes that aren't saved to Stash: they're gone once Stash TV is closed"
    return <ConfigListItem
      className={cx("channel", {active: isActive, missing: sourceInfo?.missing, temporary})}
      data-channel-id={channel.id}
      dragHandleProps={dragHandleProps}
      title={<>
        <Button
          variant="link"
          className="select-channel"
          aria-current={isActive ? "true" : undefined}
          onClick={() => setActiveChannel(channel.id)}
        >
          {renderChannelTitle(channel)}
        </Button>
        {/* Beside the button choosing the channel, not in it: it opens the channel's filter, as its edit button does */}
        {(temporary || unsaved) && (editable
          ? <Badge
            as="button"
            type="button"
            className="unsaved-badge"
            title={`${unsavedTitle}. Click to edit it`}
            onClick={() => editChannel(channel)}
          >
            Unsaved
          </Badge>
          : <Badge className="unsaved-badge" title={unsavedTitle}>Unsaved</Badge>
        )}
      </>}
      controls={<>
        {editable && <Button
          variant="link"
          className={cx("edit-channel", "muted")}
          onClick={() => editChannel(channel)}
          aria-label="Edit channel"
        >
          <FontAwesomeIcon icon={faPenToSquare} />
        </Button>}
        {/* There must always be a channel to show */}
        {canRemoveChannels([channel]) && <Button
          variant="link"
          className={cx("delete-channel", "muted")}
          onClick={() => removeChannels([channel])}
          aria-label="Delete channel"
        >
          <FontAwesomeIcon icon={faTrashCan} />
        </Button>}
      </>}
    />
  }

  /**
   * The row of a filter that isn't a channel yet, greyed out: clicking it shows it in the temporary channel (marking it
   * as the one showing), and its button adds it as a channel
   */
  const renderFilterNotChannel = (target: ChannelSourceTarget) => {
    const isActive = temporaryChannel?.id === activeChannel?.id && getSourceTargetKey(target) === temporaryTargetKey
    return <ConfigListItem
      className={cx("channel", "not-a-channel", { active: isActive })}
      title={<Button
        variant="link"
        className="select-channel"
        aria-current={isActive ? "true" : undefined}
        onClick={() => showTemporarySource(target)}
      >
        {/* Named as the channel it would be */}
        {renderChannelTitle(channelForTarget(target))}
      </Button>}
      controls={<Button
        variant="link"
        className="add-as-channel"
        onClick={() => addChannel(target)}
        aria-label="Add as channel"
        title="Add as channel"
      >
        <PlusLg />
      </Button>}
    />
  }

  // Lists after the first carry on its stripes
  const continuedListItemClass = (index: number) => ({ "odd-row": index % 2 === 0 })

  // Shown after the channels: the temporary channel, or the filter that isn't a channel yet it's showing
  const temporaryRow = temporaryChannel && (
    temporaryIsOtherFilter ? renderFilterNotChannel(temporaryChannel.sources[0]) : renderChannel(temporaryChannel)
  )

  return <>
    <Form.Group className="ChannelList">
      <ConfigList<ChannelConfig>
        className="channel-list"
        items={savedChannels}
        onItemsOrderChange={newOrder => setTvConfig("channels", temporaryChannel ? [...newOrder, temporaryChannel] : newOrder)}
        getItemKey={channel => channel.id}
        renderItem={({ item: channel, items, getDragHandleProps }) => renderChannel(
          channel,
          items.length > 1 ? getDragHandleProps({className: "drag-handle"}) : undefined,
        )}
      />
      {/* Always last, so it isn't in the list the others are dragged about in: the list would try to put a channel
          dragged below it there, and with the channels always put back in order, kept trying, crashing the page */}
      {temporaryRow && <ul className={cx("ConfigList", "channel-list", "continued-channel-list")}>
        <li className={cx(continuedListItemClass(savedChannels.length))}>{temporaryRow}</li>
      </ul>}
      {!channels.length && <Form.Text className="text-muted">
        Showing all scenes. Add a channel to choose what the feed shows.
      </Form.Text>}

      <Button variant="primary" className="add-channel" onClick={() => setAddingChannel(true)}>
        <PlusLg aria-hidden /> Add channel
      </Button>
      <AddChannelDialog show={addingChannel} onClose={() => setAddingChannel(false)} />
    </Form.Group>
  </>
}
