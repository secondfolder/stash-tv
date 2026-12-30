import { useMemo } from "react";
import type { VideoJsPlayer } from "video.js";
import type { Logger } from "@logtape/logtape";
import { useLatest } from "react-use";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import TextUtils from "stash-ui/dist/src/utils/text";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useFeedback } from "../components/FeedbackOverlay";
import { SKIP_BACK_GRACE_SECONDS } from "../base/constants";
import type { MediaItem } from "../helpers/mediaItem";
import {
  frameJumpTime,
  jumpOptions,
  markerToJumpTo,
  skimRates,
  type JumpDirection,
  type JumpOption,
} from "../helpers/jump-options";

type SceneMarker = GQL.SceneDataFragment["scene_markers"][number];

export type Jumps = ReturnType<typeof useJumps>;

const markerName = (marker: SceneMarker) => marker.title || marker.primary_tag.name;

/**
 * Jumping through a slide's video, by what a tap skips or by one of the options the hold list and jump list offer. However
 * far, a jump past the end moves on to the next slide and one before the start to the previous, or on a looping video
 * stays in its loop.
 *
 * @see docs/video-player.md § "Jumps and skim rates"
 */
export function useJumps(options: {
  playerRef: React.RefObject<VideoJsPlayer | null>;
  mediaItem: MediaItem;
  scene: GQL.SceneDataFragment;
  scenePreviewOnly: boolean;
  looping: boolean;
  initialTimestamp: number | undefined;
  endTimestamp: number | undefined;
  /** Whether there's a slide before this one to go back to */
  isFirst: boolean;
  goToPrevious: () => void;
  /** Called with the time jumped to */
  onJump: (time: number) => void;
  logger: Logger;
}) {
  const { configuration: stashConfig } = useConfigurationContext();
  const latest = useLatest({ ...options, stashConfig });

  return useMemo(() => {
    const player = () => latest.current.playerRef.current;
    const duration = () => player()?.duration() || 0;
    const currentTime = () => player()?.currentTime() ?? 0;

    /** The markers that can be jumped between: a scene's. A marker's slide is already a marker. */
    const markers = () => (latest.current.mediaItem.entityType === "scene" ? latest.current.scene.scene_markers : []);

    /** How far a tap skips: a share of the video, or to a marker near there, or to the next segment of a preview */
    function skipLength(direction: JumpDirection) {
      const { mediaItem, scene, scenePreviewOnly, stashConfig, logger } = latest.current;
      const segmentDuration = stashConfig?.general.previewSegmentDuration ?? 0.75;
      const segmentCount = stashConfig?.general.previewSegments ?? 12;

      if (mediaItem.entityType === "scene" && scenePreviewOnly && duration() >= segmentDuration * segmentCount) {
        // Videos with a duration less than segmentDuration * segmentCount will have one segment
        // https://github.com/stashapp/stash/blob/717f968a2c544a3f0c0f0be0b30e45cd0da58f10/pkg/scene/generate/preview.go#L95
        const previewSegmentLength = duration() / segmentCount;
        const newTime =
          Math.floor(currentTime() / previewSegmentLength) * previewSegmentLength +
          previewSegmentLength * (direction === "forwards" ? 1 : -1);
        return Math.abs(newTime - currentTime());
      }

      const share = duration() > 60 * 60 ? 0.05 : duration() > 10 * 60 ? 0.1 : duration() > 60 ? 0.2 : 0.33;
      const length = duration() * share;
      const newTime = currentTime() + (direction === "forwards" ? length : -length);
      // We make the range to look for the next marker a bit larger than the skip amount to avoid
      // skipping to a point just a moment before the marker because the marker was very slightly outside the
      // search range.
      //
      // We also add a small buffer when searching backwards to avoid the case where we've played a tiny bit so we don't
      // just jump back to the the same marker again.
      const searchFrom = direction === "forwards" ? currentTime() : newTime - length * 0.5;
      const searchTo = direction === "forwards" ? newTime + length * 0.5 : currentTime() - 2;
      const markersToSearch = direction === "forwards" ? scene.scene_markers : scene.scene_markers.slice().reverse();
      const marker = markersToSearch.find((marker) => marker.seconds >= searchFrom && marker.seconds <= searchTo);
      if (!marker) return length;
      logger.debug(`Skipping to marker ${markerName(marker)} at ${marker.seconds}s{*}`, { marker, markersToSearch });
      return Math.abs(marker.seconds - currentTime());
    }

    /**
     * Have a paused video show where it's jumped to once it's there. Until a video's first played its poster covers it,
     * and Video.js would leave it there, as if the jump did nothing.
     */
    function showFrameJumpedTo() {
      const jumped = player();
      jumped?.one("seeked", () => jumped.hasStarted(true));
    }

    /** Move to a time, or if that's outside the video (or its loop), wherever going that far goes instead */
    function moveTo(time: number, direction: JumpDirection, { pause = false } = {}) {
      const { looping, initialTimestamp, endTimestamp, isFirst, goToPrevious, onJump, logger } = latest.current;
      logger.info(`Jumping ${direction}{*}`, { from: currentTime(), to: time, duration: duration() });
      let newTime = time;
      if (direction === "forwards") {
        const passesEnd =
          newTime >= duration() ||
          // Or jumps over the end timestamp
          (endTimestamp !== undefined && currentTime() <= endTimestamp && newTime >= endTimestamp);
        if (passesEnd && !looping) {
          player()?.trigger("ended");
          return;
        }
        // If looping then just go back to the initial timestamp or start since going to the end would do that anyway
        if (passesEnd) newTime = initialTimestamp || 0;
      } else if (
        // If looping and we'd be going back past the start of the loop stop there, as at the start of the video, unless
        // we're already there (or only just past it, as playing moves on from it straight away)
        looping &&
        initialTimestamp !== undefined &&
        currentTime() > initialTimestamp + SKIP_BACK_GRACE_SECONDS &&
        newTime < initialTimestamp
      ) {
        newTime = initialTimestamp;
      } else if (newTime < 0) {
        // Go to the start, or if already there (with 2 second grace period to avoid play immediately moving beyond the
        // start and thus preventing us from ever going back further) to the previous item, if there is one
        if (!looping && currentTime() <= SKIP_BACK_GRACE_SECONDS && !isFirst) {
          goToPrevious();
          return;
        }
        newTime = 0;
      }
      // Otherwise it's left as it was: a paused video stays paused where it jumped to
      if (pause) player()?.pause();
      if (player()?.paused()) showFrameJumpedTo();
      player()?.currentTime(newTime);
      onJump(newTime);
    }

    const ready = () => typeof player()?.duration() === "number" && duration() > 0;

    /** Where an option goes, and for a marker what it's called ("Start" or "End" if there's none that way) */
    function target(option: JumpOption, direction: JumpDirection): { time: number; name: string | null } {
      if (option.kind === "marker") {
        const marker = markerToJumpTo(markers(), currentTime(), direction);
        if (marker) return { time: marker.seconds, name: markerName(marker) };
        return direction === "forwards" ? { time: duration(), name: "End" } : { time: 0, name: "Start" };
      }
      if (option.kind === "frame")
        return { time: frameJumpTime(currentTime(), option.frameRate, direction), name: null };
      return { time: currentTime() + (direction === "forwards" ? option.seconds : -option.seconds), name: null };
    }

    return {
      /** The jumps this video offers, biggest first */
      options: () =>
        jumpOptions(duration(), {
          frameRate: latest.current.scene.files[0]?.frame_rate,
          hasMarkers: markers().length > 0,
        }),
      /** The rates this video offers skimming at, fastest first */
      rates: () => skimRates(duration()),
      target,
      /** Whether an option goes anywhere that way: a marker doesn't with none that way, but for the video's start or end */
      hasTarget: (option: JumpOption, direction: JumpDirection) =>
        option.kind !== "marker" || markerToJumpTo(markers(), currentTime(), direction) !== null,
      /** Jump by what a tap on the video (or a seek key) skips */
      skip(direction: JumpDirection) {
        if (!ready()) return;
        moveTo(currentTime() + skipLength(direction) * (direction === "forwards" ? 1 : -1), direction);
      },
      /** Jump by one of the options. A frame pauses the video, or the next one would be gone straight away */
      jump(option: JumpOption, direction: JumpDirection) {
        if (!ready()) return;
        moveTo(target(option, direction).time, direction, { pause: option.kind === "frame" });
      },
      /** What letting go on an option would do, for the feedback overlay: "Let go to jump 5s → 6:12", "Next: Kitchen" */
      describeTarget(option: JumpOption, direction: JumpDirection): string {
        const { time, name } = target(option, direction);
        if (name !== null) return `${direction === "forwards" ? "Next" : "Previous"}: ${name}`;
        const within = Math.min(duration(), Math.max(0, time));
        return `Let go to jump ${option.label} → ${TextUtils.secondsToTimestamp(within)}`;
      },
    };
  }, []);
}

/** Jump by one of the options, saying so in the feedback overlay */
export function jumpWithFeedback(jumps: Jumps, option: JumpOption, direction: JumpDirection) {
  // Before it's jumped: after, it'd be the next marker
  const { name } = jumps.target(option, direction);
  jumps.jump(option, direction);
  useFeedback.getState().setFeedback(jumpFeedback(option, direction, name));
}

/** A jump just made, for the feedback overlay: "+5s", "−1 frame", or the name of the marker it went to */
export function jumpFeedback(option: JumpOption, direction: JumpDirection, markerName: string | null): string {
  return markerName ?? `${direction === "forwards" ? "+" : "−"}${option.label}`;
}
