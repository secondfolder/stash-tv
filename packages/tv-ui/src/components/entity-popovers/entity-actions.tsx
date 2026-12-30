import React from "react";
import { DashCircle, Funnel, PlusCircle } from "react-bootstrap-icons";
import {
  changeActiveChannelOwnFilter,
  showTemporaryFilter,
  useActiveChannelOwnFilter,
} from "../../features/channels/useMediaItemFilters";
import {
  addEntityToFilter,
  canAddEntityToFilter,
  canRemoveEntityFromFilter,
  type FilterEntity,
  type FilterEntityType,
  inRandomOrder,
  makeEntityFilter,
  removeEntityFromFilter,
} from "../../features/channels/temporary-filter";
import { EntityPopoverAction } from "./EntityPopover";

/**
 * The buttons every entity's popover has: show the scenes that have it in the feed (in a temporary channel, in random
 * order, as the search does), and, when the channel shown is a temporary one with a filter of its own, add it to that
 * filter or remove it from it, keeping the channel's order.
 * There's no button opening it in Stash: its card's title links there.
 *
 * @see docs/entity-popovers.md § "Actions"
 */
export function EntityActions({
  entityType,
  entity,
  mediaLabel,
}: {
  entityType: FilterEntityType;
  entity: FilterEntity;
  /** The scenes that have it, e.g. "scenes with this tag" */
  mediaLabel: string;
}) {
  const temporaryFilter = useActiveChannelOwnFilter();
  return (
    <>
      <EntityPopoverAction
        id="show-in-feed"
        label={`Show ${mediaLabel}`}
        icon={<Funnel aria-hidden />}
        onClick={() => showTemporaryFilter(inRandomOrder(makeEntityFilter(entityType, entity)))}
      />
      {canAddEntityToFilter(temporaryFilter, entityType, entity) && (
        <EntityPopoverAction
          id="add-to-filter"
          label="Add to channel filter"
          icon={<PlusCircle aria-hidden />}
          onClick={() => changeActiveChannelOwnFilter(addEntityToFilter(temporaryFilter, entityType, entity))}
        />
      )}
      {canRemoveEntityFromFilter(temporaryFilter, entityType, entity) && (
        <EntityPopoverAction
          id="remove-from-filter"
          label="Remove from channel filter"
          icon={<DashCircle aria-hidden />}
          onClick={() => changeActiveChannelOwnFilter(removeEntityFromFilter(temporaryFilter, entityType, entity))}
        />
      )}
    </>
  );
}
