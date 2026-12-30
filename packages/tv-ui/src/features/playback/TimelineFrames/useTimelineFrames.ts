import { useEffect, useMemo, useState } from "react";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../../../config/tvConfig";
import {
  type SpriteFrame,
  everyNthFrame,
  frameIndexAt,
  frameStepFor,
  frameSteps,
  loadSpriteFrames,
  spriteSize,
} from "../thumbnails-vtt";
import { useDraftValue } from "../../../shared/hooks/useDraftValue";

/** The most frames a step skips: every tenth frame shown */
export const TIMELINE_FRAME_STEP_MAX = 10;

/** A frame as the timeline shows it: in the player's time, which for a marker is its clip's */
export type TimelineFrame = SpriteFrame & { time: number };

/**
 * The frames of a scene's video to show in the timeline, from its sprite, loaded once it's the current one: every one,
 * or every so many, as the setting has it.
 *
 * @see docs/thumbnail-panels.md § "Timeline frames"
 */
export function useTimelineFrames({
  scene,
  isCurrentVideo,
  clip,
}: {
  scene: GQL.SceneDataFragment;
  isCurrentVideo: boolean;
  /** For a marker's clip: where it starts and ends in the scene. Frames outside it are left out */
  clip?: { start: number; end: number };
}) {
  const setTvConfig = useTvConfig((state) => state.set);
  const savedFrameStep = useTvConfig((state) => state.timelineFrameStep);
  // Shown as it's dragged, saved once it's still
  const [draftFrameStep, setFrameStep] = useDraftValue(savedFrameStep, (step) =>
    setTvConfig("timelineFrameStep", step),
  );

  const [sceneFrames, setSceneFrames] = useState<SpriteFrame[]>([]);
  const vttUrl = scene.paths.vtt;
  useEffect(() => {
    if (!isCurrentVideo || !vttUrl) return;
    let cancelled = false;
    loadSpriteFrames(vttUrl).then((frames) => {
      if (!cancelled) setSceneFrames(frames);
    });
    return () => {
      cancelled = true;
    };
  }, [isCurrentVideo, vttUrl]);

  const { start: clipStart, end: clipEnd } = clip ?? {};
  const allFrames = useMemo((): TimelineFrame[] => {
    if (clipStart === undefined || clipEnd === undefined)
      return sceneFrames.map((frame) => ({ ...frame, time: frame.start }));
    return sceneFrames
      .filter((frame) => frame.end > clipStart && frame.start < clipEnd)
      .map((frame) => ({ ...frame, time: Math.max(0, frame.start - clipStart) }));
  }, [sceneFrames, clipStart, clipEnd]);

  // Every `step`th frame, of the steps that show a different number of this video's frames, each standing for those it
  // skips
  const frameStepChoices = useMemo(() => frameSteps(allFrames.length, TIMELINE_FRAME_STEP_MAX), [allFrames.length]);
  const frameStep = frameStepFor(frameStepChoices, allFrames.length, Math.max(1, Math.round(draftFrameStep)));
  const frames = useMemo(() => everyNthFrame(allFrames, frameStep), [allFrames, frameStep]);
  // From all of its frames, not only those shown, which may leave out the sheet's last column or row
  const sprite = useMemo(() => spriteSize(sceneFrames), [sceneFrames]);

  /** The frame shown for a time in the video */
  const frameAt = (time: number) => {
    const index = frameIndexAt(
      frames.map((frame) => ({ ...frame, start: frame.time })),
      time,
    );
    return Math.min(frames.length - 1, Math.max(0, index));
  };

  return { frames, frameAt, sprite, frameStep, frameStepChoices, setFrameStep };
}
