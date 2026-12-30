import React, { useMemo, useState } from "react";
import { Button } from "react-bootstrap";
import { ChevronDown, Link45deg, PencilFill } from "react-bootstrap-icons";
import cx from "classnames";
import { useIntl } from "react-intl";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useFindSavedFilters } from "stash-ui/dist/src/core/StashService";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { getEditableSource, type SceneFilterSource, withSceneFilter } from "../channel-config";
import { updateChannel, useChannel } from "../channel-lists";
import { discardChannelDraft, draftKey, makeFilterModel, useChannelDraft } from "../channel-drafts";
import { type ExtraField, PlainField } from "../FilterEditor";
import { PopoverPanel } from "../../../shared/components/PopoverPanel";
import { SearchInput } from "../../../shared/components/SearchInput";
import { useEditedChannelFilter } from "./useEditedChannelFilter";
import { FIND_SAVED_FILTER_FROM, makeNewFilter, openChannelFilterPart } from "./channel-filter-editing";

/**
 * A marker filter's "Scene filter" field, in its "Scene" group: the scene filter only whose scenes' markers the channel
 * shows (see `SceneMarkersSource`). It's the channel's, not the marker filter's, so it's changed in the channel at once:
 * "Any scene", a scene filter saved in Stash (linked), or a new one of the channel's own, edited (as is a linked one) in
 * the editor in place of the marker filter. Undefined unless `enabled` (for a marker filter, not "All markers").
 *
 * @see docs/channels.md § "Scene filters for markers"
 */
export function useSceneFilterField(channelId: string, enabled: boolean): ExtraField | undefined {
  const { channel } = useChannel(channelId);
  const scenes = getEditableSource(channel?.sources[0], "scenes") as SceneFilterSource | undefined;
  const sceneDraft = useChannelDraft(draftKey(channelId, "scenes"));
  if (!enabled || !channel) return undefined;
  return {
    key: "scene_filter",
    label: "Scene filter",
    group: "Scene",
    isSet: !!scenes,
    render: () => (
      <PlainField
        key="scene_filter"
        row={{
          key: "scene_filter",
          label: "Scene filter",
          isSet: !!scenes,
          // Changes to a linked filter not yet saved, which the dot puts back
          changed: !!sceneDraft,
          revert: () => discardChannelDraft(draftKey(channelId, "scenes")),
          clear: () => setSceneFilter(channelId, undefined),
          control: <SceneFilterControl channelId={channelId} scenes={scenes} />,
        }}
      />
    ),
  };
}

/** Change the channel's scene filter, dropping any unsaved changes to the one it had */
function setSceneFilter(channelId: string, scenes: SceneFilterSource | undefined) {
  updateChannel(channelId, (channel) => ({ ...channel, sources: [withSceneFilter(channel.sources[0], scenes)] }));
  discardChannelDraft(draftKey(channelId, "scenes"));
}

/** What's picked (a dropdown choosing another), its edit button, and what it finds, summed up */
function SceneFilterControl({ channelId, scenes }: { channelId: string; scenes: SceneFilterSource | undefined }) {
  const { filter, missing } = useEditedChannelFilter(channelId, "scenes");
  const summary = useFilterSummary(scenes ? filter : undefined);
  const pickedName = !scenes
    ? "Any scene"
    : missing
      ? "Missing filter"
      : scenes.type === "temporary-filter"
        ? "Custom"
        : (filter?.name ?? "Loading…");

  return (
    <div className="SceneFilterControl">
      <div className="scene-filter-line">
        <PopoverPanel
          className="SceneFilterPopover outlined"
          placement="bottom"
          content={({ close }) => (
            <SceneFilterPicker
              picked={scenes}
              pick={(picked) => {
                close();
                if (picked === "new") {
                  setSceneFilter(channelId, { type: "temporary-filter", filter: makeNewFilter(GQL.FilterMode.Scenes) });
                  openChannelFilterPart(channelId, "scenes");
                } else {
                  setSceneFilter(channelId, picked);
                }
              }}
            />
          )}
        >
          {({ onClick, ref }) => (
            <Button
              ref={ref}
              variant="secondary"
              className="scene-filter-picker"
              aria-label="Scene filter"
              onClick={onClick}
            >
              {scenes?.type === "stash-saved-filter" && <Link45deg aria-hidden title="Linked to the filter in Stash" />}
              <span className="picked-name">{pickedName}</span>
              <ChevronDown aria-hidden />
            </Button>
          )}
        </PopoverPanel>
        {scenes && !missing && (
          <Button
            variant="link"
            className="edit-scene-filter"
            aria-label="Edit scene filter"
            title="Edit the scene filter"
            onClick={() => openChannelFilterPart(channelId, "scenes")}
          >
            <PencilFill aria-hidden />
          </Button>
        )}
      </div>
      {scenes && summary && <div className="scene-filter-summary text-muted">{summary}</div>}
    </div>
  );
}

/** Each of a filter's criteria, as Stash labels them ("Rating is 5"), one after another */
function useFilterSummary(filter: ReturnType<typeof useEditedChannelFilter>["filter"]) {
  const intl = useIntl();
  const { configuration } = useConfigurationContext();
  return useMemo(() => {
    if (!filter) return undefined;
    const labels = makeFilterModel(filter, configuration)
      .criteria // Always on, so not worth saying (see `getSceneMarkersSceneFilter()`)
      .filter((criterion) => criterion.criterionOption.type !== "has_markers")
      .map((criterion) => criterion.getLabel(intl, !!configuration?.interface.sfwContentMode));
    return labels.length ? labels.join(" · ") : "Every scene";
  }, [filter, configuration, intl]);
}

/** "Any scene", the scene filters saved in Stash (found by name if there are many), and a new one */
function SceneFilterPicker({
  picked,
  pick,
}: {
  picked: SceneFilterSource | undefined;
  pick: (picked: SceneFilterSource | undefined | "new") => void;
}) {
  const [find, setFind] = useState("");
  const { data } = useFindSavedFilters(GQL.FilterMode.Scenes);
  const savedFilters = data?.findSavedFilters ?? [];
  const listed = savedFilters
    .filter((f) => f.name.toLowerCase().includes(find.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const pickedId = picked?.type === "stash-saved-filter" ? picked.savedFilterId : undefined;
  return (
    <div className="SceneFilterPicker">
      <Button variant="link" className={cx("any-scene", { picked: !picked })} onClick={() => pick(undefined)}>
        Any scene
      </Button>
      <hr />
      {savedFilters.length > FIND_SAVED_FILTER_FROM && (
        <SearchInput value={find} onChange={setFind} placeholder="Find a filter" aria-label="Find a filter" autoFocus />
      )}
      <ul className="saved-filters" aria-label="Scene filters">
        {listed.map((f) => (
          <li key={f.id}>
            <Button
              variant="link"
              className={cx({ picked: f.id === pickedId })}
              onClick={() => pick({ type: "stash-saved-filter", savedFilterId: f.id })}
            >
              {f.name}
            </Button>
          </li>
        ))}
      </ul>
      {listed.length === 0 && <p className="no-matches">No filters match</p>}
      <hr />
      <Button variant="link" className="new-scene-filter" onClick={() => pick("new")}>
        New scene filter…
      </Button>
    </div>
  );
}
