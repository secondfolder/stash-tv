import React, { useEffect, useReducer } from "react";
import { createPortal } from "react-dom";
import type { CustomLoop } from "../../../shared/state/mediaItemState";
import { usePlayer } from "../../../shared/hooks/usePlayer";
import ClipTimestamp from "../ClipTimestamp";
import { LoopPins } from "../LoopPins";

/**
 * Where what a slide plays starts and ends, on its progress bar: lines, or for a loop set by hand, pins to change it
 * with
 */
export function ProgressBarPins({
  customLoop,
  looping,
  start,
  end,
}: {
  customLoop: CustomLoop;
  looping: boolean;
  /** Where it starts (only shown while it loops) and ends, or loops between, in seconds */
  start: number | undefined;
  end: number | undefined;
}) {
  const player = usePlayer();
  const duration = usePlayerDuration();
  const progressControl = player?.getChild("ControlBar")?.getChild("ProgressControl")?.el();
  if (!progressControl || !duration) return null;

  const position = (time: number) => (time / duration) * 100;
  return createPortal(
    customLoop.type === "manual" && customLoop.range ? (
      <LoopPins range={customLoop.range} duration={duration} onChange={customLoop.setManualRange} />
    ) : (
      <>
        {looping && start !== undefined && <ClipTimestamp type="start" progressPercentage={position(start)} />}
        {end !== undefined && <ClipTimestamp type="end" progressPercentage={position(end)} />}
      </>
    ),
    progressControl,
  );
}

/** How long the slide's player says its video is, or 0 until it knows */
function usePlayerDuration() {
  const player = usePlayer();
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!player) return;
    player.on(["loadedmetadata", "durationchange"], rerender);
    return () => {
      if (!player.isDisposed()) player.off(["loadedmetadata", "durationchange"], rerender);
    };
  }, [player]);
  return player?.duration() || 0;
}
