import React, { useId, useState } from "react";
import { Button, Modal } from "react-bootstrap";
import { ChevronRight, DashLg, ListUl, PlayFill, PlusLg } from "react-bootstrap-icons";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import cx from "classnames";
import { motion, type Transition, useReducedMotion } from "framer-motion";
import { useTvConfig } from "../../../config/tvConfig";
import { showTemporarySource, useActiveChannel } from "../shown-filter";
import { useSavedFilters } from "../useSavedFilters";
import { useChannelListEditing } from "../useChannelListEditing";
import { type ChannelSourceEntityType, getChannelTargetOptions, getSourceTargetKey } from "../channel-config";
import { FIND_SAVED_FILTER_FROM, startNewChannel } from "../ChannelFilterEditor";
import { startNewItemList } from "../item-lists";
import { ChoiceButtons } from "../../../shared/components/ChoiceButtons";
import { SearchInput } from "../../../shared/components/SearchInput";
import { useFeedback } from "../../../shared/components/FeedbackOverlay";
import "./AddChannelDialog.scss";
import { useChannelsState } from "../channelsState";

const entityTypeLabels = { scene: "Scenes", marker: "Markers" } as const satisfies Record<
  ChannelSourceEntityType,
  string
>;

const newFilterLabels = {
  scene: "New scene filter",
  marker: "New marker filter",
} as const satisfies Record<ChannelSourceEntityType, string>;

const newListLabels = {
  scene: "New list of scenes",
  marker: "New list of markers",
} as const satisfies Record<ChannelSourceEntityType, string>;

/** How a filter's row slides to its new place once it's added as a channel or removed as one */
const moveTransition: Transition = { duration: 0.3, ease: [0.4, 0, 0.2, 1] };

const filterModes = {
  scene: GQL.FilterMode.Scenes,
  marker: GQL.FilterMode.SceneMarkers,
} as const satisfies Record<ChannelSourceEntityType, GQL.FilterMode>;

/**
 * Adding a channel, opened from the channel settings' "Add channel": scenes or markers, then a new filter of that type,
 * opening it in the editor, a new list of them, opening it in the list editor, and everything a channel of that type
 * could show. Each of those can be watched for now, in
 * a temporary channel, or added as a channel (the dialog staying open, to add several). Those already channels are
 * greyed out, below the rest, and can only be removed as channels (their filter staying in Stash). A filter added or
 * removed slides to its new place.
 *
 * @see docs/channels.md § "Adding a channel"
 */
export function AddChannelDialog({ show, onClose }: { show: boolean; onClose: () => void }) {
  const [entityType, setEntityType] = useState<ChannelSourceEntityType>("scene");
  const [find, setFind] = useState("");
  // The row just added or removed, over the others as it slides past them
  const [movingKey, setMovingKey] = useState<string>();
  const reduceMotion = useReducedMotion();
  const typeLabelId = useId();
  const channels = useTvConfig((state) => state.channels);
  const temporaryChannels = useChannelsState((state) => state.temporaryChannels);
  const activeChannel = useActiveChannel();
  const { availableSavedFilters, availableSavedFiltersLoading } = useSavedFilters();
  const { addChannel, canRemoveChannels, removeChannels } = useChannelListEditing();

  // What the channel shown is showing, if it's a temporary one: not a channel yet, but it's what's on
  const shownTemporary = temporaryChannels.find((channel) => channel.id === activeChannel?.id);
  const shownTemporaryTargetKey = shownTemporary && getSourceTargetKey(shownTemporary.sources[0]);

  const options = getChannelTargetOptions(entityType, channels, availableSavedFilters);
  const found = options.filter((option) => option.name.toLowerCase().includes(find.trim().toLowerCase()));
  // Those that are channels already below the rest, each in their order
  const listed = [
    ...found.filter((option) => option.channels.length === 0),
    ...found.filter((option) => option.channels.length > 0),
  ];

  return (
    <Modal show={show} onHide={onClose} className="AddChannelDialog" centered scrollable>
      <Modal.Header closeButton>
        <Modal.Title>Add channel</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="entity-type">
          {/* The buttons say what they choose: named for screen readers only */}
          <span id={typeLabelId} className="sr-only">
            Type of filter
          </span>
          <ChoiceButtons<ChannelSourceEntityType>
            choices={entityTypeLabels}
            value={entityType}
            onChange={(type) => {
              setEntityType(type);
              setFind("");
            }}
            labelledBy={typeLabelId}
          />
        </div>

        <Button
          variant="secondary"
          className="new-filter"
          onClick={() => {
            onClose();
            startNewChannel(filterModes[entityType]);
          }}
        >
          <PlusLg className="new-filter-icon bold-icon" aria-hidden />
          <span className="new-filter-name">{newFilterLabels[entityType]}</span>
          <ChevronRight aria-hidden />
        </Button>

        <Button
          variant="secondary"
          className="new-filter new-list"
          onClick={() => {
            onClose();
            startNewItemList(entityType);
          }}
        >
          <ListUl className="new-filter-icon" aria-hidden />
          <span className="new-filter-name">{newListLabels[entityType]}</span>
          <ChevronRight aria-hidden />
        </Button>

        <h6 className="existing-filters-heading">Existing filters</h6>
        {options.length > FIND_SAVED_FILTER_FROM && (
          <SearchInput value={find} onChange={setFind} placeholder="Find a filter" aria-label="Find a filter" />
        )}
        <ul className="existing-filters" aria-label="Existing filters">
          {listed.map(({ target, name, channels: targetChannels }) => {
            const channel = targetChannels[0];
            const key = getSourceTargetKey(target);
            const showing = channel ? channel.id === activeChannel?.id : key === shownTemporaryTargetKey;
            return (
              <motion.li
                key={key}
                layout="position"
                transition={reduceMotion ? { duration: 0 } : moveTransition}
                style={{ zIndex: key === movingKey ? 1 : 0 }}
                onLayoutAnimationComplete={() => setMovingKey((moving) => (moving === key ? undefined : moving))}
                className={cx("existing-filter", { "is-channel": !!channel, showing })}
                aria-current={showing ? "true" : undefined}
              >
                <span className="existing-filter-name">{name}</span>
                {channel ? (
                  <Button
                    variant="link"
                    className="remove-channel"
                    aria-label={`Remove ${name} as a channel`}
                    // There must always be a channel to show
                    disabled={!canRemoveChannels(targetChannels)}
                    title={
                      canRemoveChannels(targetChannels)
                        ? "Remove as a channel (the filter stays in Stash)"
                        : "It's the only channel: there must always be one to show"
                    }
                    onClick={() => {
                      setMovingKey(key);
                      removeChannels(targetChannels);
                    }}
                  >
                    <DashLg className="bold-icon" />
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="link"
                      className="watch"
                      aria-label={`Watch ${name} for now`}
                      title="Watch for now, without adding it as a channel"
                      onClick={() => {
                        showTemporarySource(target);
                        onClose();
                      }}
                    >
                      <PlayFill className="bold-icon" />
                    </Button>
                    <Button
                      variant="link"
                      className="add-as-channel"
                      aria-label={`Add ${name} as a channel`}
                      title="Add as a channel"
                      onClick={() => {
                        setMovingKey(key);
                        addChannel(target).catch((caught: unknown) =>
                          useFeedback
                            .getState()
                            .setFeedback(
                              `Couldn't add the channel: ${caught instanceof Error ? caught.message : String(caught)}`,
                              { displayDuration: 5000 },
                            ),
                        );
                      }}
                    >
                      <PlusLg className="bold-icon" />
                    </Button>
                  </>
                )}
              </motion.li>
            );
          })}
        </ul>
        {availableSavedFiltersLoading && <p className="text-muted">Loading Stash's filters…</p>}
        {!availableSavedFiltersLoading && listed.length === 0 && (
          <p className="text-muted no-matches">No filters match</p>
        )}
      </Modal.Body>
      <Modal.Footer>
        <span className="legend text-muted">
          <PlayFill aria-hidden /> watch for now · <PlusLg aria-hidden /> add as channel · <DashLg aria-hidden /> remove
        </span>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
