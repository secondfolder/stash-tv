import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPenToSquare, faShuffle, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { ChevronDown, PlusLg } from "react-bootstrap-icons";
import cx from "classnames";
import { useTvConfig } from "../../../store/tvConfig";
import { showTemporarySource, useMediaItemFilters } from "../../../hooks/useMediaItemFilters";
import { ConfigList, ConfigListItem } from "../ConfigList";
import { ChannelSettingsModal } from "../ChannelSettingsModal";
import {
  ChannelConfig,
  ChannelSourceTarget,
  createChannelFromTarget,
  getChannelName,
  getSourceTargetKey,
  getSourceTargetOptions,
  isTemporaryChannel,
  persistedChannels,
} from "../../channels/channel-config";
import "./ChannelList.scss";

/** How long a filter added as a channel takes to fly up into the channels' list */
const FLY_UP_DURATION_MS = 450;

/**
 * The user's list of channels: reorder, add, edit, delete, and click one to show it in the feed. Below it, a section
 * that expands to list the filters that aren't channels yet, greyed out: clicking one shows it in the temporary channel,
 * and its button adds it as a channel, flying it up into the list.
 *
 * @see docs/channels.md § "Settings UI"
 */
export function ChannelList() {
  const { channels, otherFiltersExpanded, set: setTvConfig } = useTvConfig()
  const { activeChannel, setActiveChannel, availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters()
  const otherFiltersId = useId()

  // The channel being edited
  const [channelDraft, setChannelDraft] = useState<ChannelConfig | null>(null)
  // The temporary channel goes when Stash TV closes, so it doesn't count towards there being one to show
  const savedChannels = persistedChannels(channels)
  const persistedChannelCount = savedChannels.length
  const temporaryChannel = channels.find(isTemporaryChannel)
  const temporaryTargetKey = temporaryChannel && getSourceTargetKey(temporaryChannel.sources[0])

  // Everything a channel could show that no saved channel does yet: all scenes, all markers, and Stash's filters
  const filtersNotChannels = useMemo(() => {
    const channelTargets = new Set(persistedChannels(channels).map(channel => getSourceTargetKey(channel.sources[0])))
    return (["scene", "marker"] as const)
      .flatMap(entityType => getSourceTargetOptions(entityType, availableSavedFilters))
      .filter(({ target }) => !channelTargets.has(getSourceTargetKey(target)))
  }, [channels, availableSavedFilters])

  // Whether the temporary channel is showing one of those (chosen from them), which is shown as theirs, not as the
  // temporary channel
  const temporaryIsOtherFilter = filtersNotChannels.some(({ target }) => getSourceTargetKey(target) === temporaryTargetKey)

  const saveChannelDraft = (channel: ChannelConfig) => {
    setTvConfig("channels", channels.map(otherChannel => otherChannel.id === channel.id ? channel : otherChannel))
  }

  // A filter just added as a channel, flying from where its row was to the channel's row once it's rendered
  const flyingChannelRef = useRef<{ channelId: string, from: DOMRect } | null>(null)
  useLayoutEffect(() => {
    const flying = flyingChannelRef.current
    if (!flying) return
    flyingChannelRef.current = null
    const row = document.querySelector<HTMLElement>(`.ChannelList [data-channel-id="${CSS.escape(flying.channelId)}"]`)
    if (!row) return
    const to = row.getBoundingClientRect()
    row.animate?.([
      // As it was: where its row was, greyed out (see .not-a-channel in ChannelList.scss)
      { transform: `translate(${flying.from.left - to.left}px, ${flying.from.top - to.top}px)`, opacity: 0.45 },
      { transform: "none", opacity: 1 },
    ], { duration: FLY_UP_DURATION_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" })
  }, [channels])

  const addAsChannel = (target: ChannelSourceTarget, row: HTMLElement | null) => {
    const channel = createChannelFromTarget(target)
    if (row) flyingChannelRef.current = { channelId: channel.id, from: row.getBoundingClientRect() }
    if (getSourceTargetKey(target) === temporaryTargetKey) {
      // It's showing in the temporary channel, which the new channel takes the place of
      setTvConfig("channels", [...savedChannels, channel])
      setActiveChannel(channel.id)
    } else {
      setTvConfig("channels", [...channels, channel])
    }
  }

  /** A channel's name, with the prefix saying its filter's type */
  const renderChannelTitle = (channel: ChannelConfig) => {
    const { prefix, name } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading)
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
    // The temporary channel's filter can't be edited
    const temporary = isTemporaryChannel(channel)
    return <ConfigListItem
      className={cx("channel", {active: isActive, missing: sourceInfo?.missing, temporary})}
      data-channel-id={channel.id}
      dragHandleProps={dragHandleProps}
      title={<Button
        variant="link"
        className="select-channel"
        aria-current={isActive ? "true" : undefined}
        onClick={() => setActiveChannel(channel.id)}
      >
        {renderChannelTitle(channel)}
        {temporary && <Badge
          variant="secondary"
          className="temporary-badge"
          title="Not saved: it's gone once Stash TV is closed"
        >
          Temporary
        </Badge>}
        {source?.randomise && !sourceInfo?.sortedRandomly && <FontAwesomeIcon
          className="randomised-icon"
          icon={faShuffle}
          title="Randomised"
        />}
      </Button>}
      controls={<>
        {!temporary && <Button
          variant="link"
          className={cx("edit-channel", "muted")}
          onClick={() => setChannelDraft(channel)}
          aria-label="Edit channel"
        >
          <FontAwesomeIcon icon={faPenToSquare} />
        </Button>}
        {/* There must always be a channel to show */}
        {(temporary || persistedChannelCount > 1) && <Button
          variant="link"
          className={cx("delete-channel", "muted")}
          onClick={() => setTvConfig("channels", channels.filter(otherChannel => otherChannel !== channel))}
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
        {renderChannelTitle({ id: getSourceTargetKey(target), sources: [{ ...target, randomise: false }] })}
      </Button>}
      controls={<Button
        variant="link"
        className="add-as-channel"
        onClick={event => addAsChannel(target, event.currentTarget.closest<HTMLElement>(".config-list-item"))}
        aria-label="Add as channel"
        title="Add as channel"
      >
        <PlusLg />
      </Button>}
    />
  }

  // Lists after the first carry on its stripes
  const continuedListItemClass = (index: number) => ({ "odd-row": index % 2 === 0 })

  // Shown after the channels: the temporary channel, unless what it shows is listed in the expanded section below, as
  // the filter it is, marked as the one showing. Collapsed, it's shown here so what's showing is still in sight.
  const temporaryRow = temporaryChannel && (
    !temporaryIsOtherFilter ? renderChannel(temporaryChannel)
    : !otherFiltersExpanded ? renderFilterNotChannel(temporaryChannel.sources[0])
    : null
  )

  return <>
    {channelDraft && <ChannelSettingsModal
      initialChannelConfig={channelDraft}
      onClose={() => setChannelDraft(null)}
      onSave={channel => {
        saveChannelDraft(channel)
        setChannelDraft(null)
      }}
    />}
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
        Showing all scenes. Add a channel from "Other filters" to choose what the feed shows.
      </Form.Text>}

      {/* Only once there's something for it to list */}
      {!availableSavedFiltersLoading && filtersNotChannels.length > 0 && <div
        className={cx("other-filters", { expanded: otherFiltersExpanded })}
      >
        <Button
          variant="link"
          className={cx("other-filters-toggle", "settings-label")}
          aria-expanded={otherFiltersExpanded}
          aria-controls={otherFiltersId}
          onClick={() => setTvConfig("otherFiltersExpanded", !otherFiltersExpanded)}
        >
          <span>Other filters</span>
          <ChevronDown className="other-filters-chevron" aria-hidden />
        </Button>
        {otherFiltersExpanded && <div id={otherFiltersId}>
          <Form.Text className="text-muted">
            Filters saved in Stash that aren't channels yet. Click one to watch it, or <PlusLg /> to add it as a channel.
          </Form.Text>
          <ul className={cx("ConfigList", "channel-list", "continued-channel-list", "filters-not-channels")}>
            {filtersNotChannels.map(({ target }, index) => <li
              key={getSourceTargetKey(target)}
              className={cx(continuedListItemClass(index))}
            >
              {renderFilterNotChannel(target)}
            </li>)}
          </ul>
        </div>}
      </div>}
    </Form.Group>
  </>
}
