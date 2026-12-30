/**
 * How the create-marker and loop buttons' panels list a scene's markers.
 *
 * @see docs/action-buttons.md § "Create-Marker Button"
 * @see docs/video-player.md § "Looping part of a video"
 */

import { describe, expect, it } from "vitest";
import { sceneMediaItem } from "../support/mediaItems";
import { markerLabel, markersPlayingAt, sortMarkersByStartTime } from "../../../src/shared/helpers/markers";

function marker(id: string, seconds: number) {
  return { id, seconds };
}

describe("sortMarkersByStartTime", () => {
  it("orders markers by start time without changing the original list", () => {
    const markers = [marker("late", 30), marker("early", 5), marker("middle", 12)];

    expect(sortMarkersByStartTime(markers).map((m) => m.id)).toEqual(["early", "middle", "late"]);
    expect(markers.map((m) => m.id)).toEqual(["late", "early", "middle"]);
  });
});

describe("markerLabel", () => {
  it("shows the start time and title", () => {
    expect(markerLabel({ seconds: 65, title: "Intro", primary_tag: { id: "1", name: "Alpha" } })).toBe("1:05 Intro");
  });

  it("falls back to the primary tag's name for an untitled marker", () => {
    expect(markerLabel({ seconds: 3, title: "", primary_tag: { id: "1", name: "Alpha" } })).toBe("0:03 Alpha");
  });
});

describe("markersPlayingAt", () => {
  const playingAt = (time: number) => {
    const item = sceneMediaItem({
      files: [{ duration: 100 }],
      scene_markers: [
        { id: "ends", seconds: 10, end_seconds: 15 },
        { id: "endless", seconds: 12, end_seconds: null },
      ],
    });
    if (item.entityType !== "scene") throw new Error("Not a scene");
    return markersPlayingAt(item.entity, time, 20).map((marker) => marker.id);
  };

  it("gives the markers that have started and not ended", () => {
    expect(playingAt(9.9)).toEqual([]);
    expect(playingAt(10)).toEqual(["ends"]);
    expect(playingAt(14)).toEqual(["ends", "endless"]);
    expect(playingAt(15)).toEqual(["endless"]);
  });

  it("gives a marker without an end the default length", () => {
    expect(playingAt(31.9)).toEqual(["endless"]);
    expect(playingAt(32)).toEqual([]);
  });
});
