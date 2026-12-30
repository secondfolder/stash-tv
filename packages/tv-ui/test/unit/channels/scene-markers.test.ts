import { describe, expect, it } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {
  getChannelName,
  getEditableSource,
  getSourceTargetKey,
  withEditableSource,
  withSceneFilter,
  type SceneMarkersSource,
} from "../../../src/components/channels/channel-config";
import { getEffectiveSource } from "../../../src/components/channels/channel-drafts";

/**
 * A marker channel's scene filter: the parts of its source that are edited, its drafts, what it's keyed by and named.
 *
 * @see docs/channels.md § "Scene filters for markers"
 */

const source: SceneMarkersSource = {
  type: "scene-markers",
  markers: { type: "stash-saved-filter", savedFilterId: "3" },
  scenes: { type: "stash-saved-filter", savedFilterId: "2" },
};
const sceneFilter = { mode: GQL.FilterMode.Scenes, name: "Mine" };
const markerFilter = { mode: GQL.FilterMode.SceneMarkers, name: "Markers" };

describe("a marker channel's scene filter", () => {
  it("is a part of its own, apart from the marker filter, which is edited as the channel's filter", () => {
    expect(getEditableSource(source)).toEqual(source.markers);
    expect(getEditableSource(source, "scenes")).toEqual(source.scenes);
    expect(getEditableSource(source.markers, "scenes")).toBeUndefined();

    const own = { type: "temporary-filter" as const, filter: sceneFilter };
    expect(withEditableSource(source, own, "scenes")).toEqual({ ...source, scenes: own });
    const ownMarkers = { type: "temporary-filter" as const, filter: markerFilter };
    expect(withEditableSource(source, ownMarkers)).toEqual({ ...source, markers: ownMarkers });
  });

  it("is added to a marker channel, and taken away leaving its marker filter", () => {
    const markers = { type: "all" as const, entityType: "marker" as const };
    expect(withSceneFilter(markers, source.scenes)).toEqual({ type: "scene-markers", markers, scenes: source.scenes });
    expect(withSceneFilter(source, undefined)).toEqual(source.markers);
    expect(() => withSceneFilter({ type: "all", entityType: "scene" }, source.scenes)).toThrow();
  });

  it("has a draft of its own, shown in its place, as the marker filter's is in its", () => {
    const channel = { id: "c", sources: [source] };
    expect(getEffectiveSource(channel, undefined, { filter: sceneFilter, baseline: sceneFilter })).toEqual({
      ...source,
      scenes: { type: "temporary-filter", filter: sceneFilter },
    });
    expect(getEffectiveSource(channel, { filter: markerFilter, baseline: markerFilter }, undefined)).toEqual({
      ...source,
      markers: { type: "temporary-filter", filter: markerFilter },
    });
  });

  it("changes what the channel's keyed by", () => {
    expect(getSourceTargetKey(source)).not.toBe(getSourceTargetKey(source.markers));
    expect(getSourceTargetKey({ ...source, scenes: { type: "stash-saved-filter", savedFilterId: "9" } })).not.toBe(
      getSourceTargetKey(source),
    );
  });

  it("is named after the channel's marker filter", () => {
    const filters = [
      { id: "2", name: "Alpha Scenes", entityType: "scene" as const },
      { id: "3", name: "All Markers", entityType: "marker" as const },
    ];
    const named = getChannelName({ id: "c", sources: [source] }, filters, false);
    expect(named.prefix + named.name).toBe("Markers: All Markers");
  });
});
