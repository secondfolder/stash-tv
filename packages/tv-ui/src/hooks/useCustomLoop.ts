import { useMemo, useState } from "react";
import { useLatest } from "react-use";
import type { SceneDataFragment } from "stash-ui/dist/src/core/generated-graphql";
import { markersPlayingAt } from "../helpers/markers";
import { markerEndTime } from "../helpers/mediaItem";
import { useGetPlayer } from "./usePlayer";
import { useDefaultMarkerLength } from "./useDefaultMarkerLength";
import { useTvConfig } from "../config/tvConfig";

type SceneMarker = SceneDataFragment["scene_markers"][number];
export type LoopRange = { start: number; end: number };

/** How far either side of where the video is a manual loop starts out reaching, in seconds */
export const MANUAL_LOOP_REACH_SECONDS = 30;

/** What's looped: a marker of the scene, or a stretch set by hand (in the scene's time) */
type LoopSelection = { type: "marker"; markerId: string } | ({ type: "manual" } & LoopRange);

/**
 * Looping only part of a slide's video, chosen from the `loop` button's panel: a marker, or a stretch set by hand with
 * pins on the progress bar. It's the slide's own, and isn't saved. A marker is looked up as it's needed, so its loop
 * follows edits to it, and ends if it's deleted.
 *
 * @see docs/video-player.md § "Looping part of a video"
 */
export function useCustomLoop({
  scene,
  clip,
  previewOnly,
  playWholeScene,
}: {
  scene: SceneDataFragment;
  /** The stretch of the scene the player's time is within (a marker's slide), if it isn't all of it */
  clip: LoopRange | undefined;
  previewOnly: boolean;
  /** Has a marker's slide play the whole scene rather than its clip, for a loop that reaches outside the clip */
  playWholeScene: () => void;
}) {
  const getPlayer = useGetPlayer();
  const defaultMarkerLength = useDefaultMarkerLength();
  const [selection, setSelection] = useState<LoopSelection | null>(null);
  const clipStart = clip?.start ?? 0;

  // A preview is another video, so a time in one means nothing in the other
  const [selectedInPreview, setSelectedInPreview] = useState(previewOnly);
  if (selectedInPreview !== previewOnly) {
    setSelectedInPreview(previewOnly);
    setSelection(null);
  }

  const markerRange = (marker: SceneMarker): LoopRange => ({
    start: marker.seconds,
    end: markerEndTime(marker, scene.files[0].duration, defaultMarkerLength),
  });

  const loopedMarker =
    selection?.type === "marker" ? scene.scene_markers.find((marker) => marker.id === selection.markerId) : undefined;
  const sceneRange = selection?.type === "manual" ? selection : loopedMarker && markerRange(loopedMarker);
  const start = sceneRange && sceneRange.start - clipStart;
  const end = sceneRange && sceneRange.end - clipStart;
  /** The loop in the player's time */
  const range = useMemo(() => (start !== undefined && end !== undefined ? { start, end } : null), [start, end]);

  /** Start looping, from the loop's start if the video isn't in it. `offset` is where the player's time starts. */
  const loop = (newSelection: LoopSelection, { start, end }: LoopRange, offset: number) => {
    setSelection(newSelection);
    const player = getPlayer();
    if (!player) return;
    const time = player.currentTime() + offset;
    if (time < start || time >= end) player.currentTime(start - offset);
  };

  const type = range && selection ? selection.type : null;
  const markerId = loopedMarker?.id ?? null;

  const latestActions = useLatest({
    getMarkersHere: () => {
      const time = getPlayer()?.currentTime();
      return time === undefined ? [] : markersPlayingAt(scene, time + clipStart, defaultMarkerLength);
    },
    loopMarker: (marker: SceneMarker) => {
      const range = markerRange(marker);
      const outsideClip = !!clip && (range.start < clip.start || range.end > clip.end);
      if (outsideClip) playWholeScene();
      loop({ type: "marker", markerId: marker.id }, range, outsideClip ? 0 : clipStart);
    },
    loopManually: () => {
      const player = getPlayer();
      const duration = player?.duration();
      if (!player || !duration) return;
      const time = player.currentTime();
      setSelection({
        type: "manual",
        start: Math.max(0, time - MANUAL_LOOP_REACH_SECONDS) + clipStart,
        end: Math.min(duration, time + MANUAL_LOOP_REACH_SECONDS) + clipStart,
      });
    },
    setManualRange: ({ start, end }: LoopRange) => {
      const range = { start: start + clipStart, end: end + clipStart };
      loop({ type: "manual", ...range }, range, clipStart);
    },
  });
  // Each always the same function, doing what the latest render's would
  const actions = useMemo(
    () => ({
      /** The markers covering where the video is now */
      getMarkersHere: () => latestActions.current.getMarkersHere(),
      loopMarker: (marker: SceneMarker) => latestActions.current.loopMarker(marker),
      /** Loop a stretch around where the video is now */
      loopManually: () => latestActions.current.loopManually(),
      /** Change the stretch looped by hand, given in the player's time */
      setManualRange: (range: LoopRange) => latestActions.current.setManualRange(range),
      clear: () => setSelection(null),
    }),
    [],
  );

  // The same object until the loop changes, as the slide's state holds it: a new one redraws what reads it
  return useMemo(() => ({ range, type, markerId, ...actions }), [range, type, markerId, actions]);
}

export type CustomLoop = ReturnType<typeof useCustomLoop>;

/**
 * Turn looping on for whole videos, or off altogether: with part of a video looping, off is both that and the setting,
 * so one press always stops the video looping.
 */
export function toggleLooping(customLoop: Pick<CustomLoop, "range" | "clear"> | null) {
  const { set } = useTvConfig.getState();
  if (customLoop?.range) {
    customLoop.clear();
    set("looping", false);
  } else {
    set("looping", (prev) => !prev);
  }
}
