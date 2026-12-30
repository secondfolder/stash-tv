import React, { useEffect, useMemo, useState } from "react";
import * as yup from "yup";
import { useTvConfig } from "../../../config/tvConfig";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";

import { FastForward, FastForwardFill } from "react-bootstrap-icons";
import type { ActionButtonDefinitionInput } from "./index";
import cx from "classnames";
import type { VideoJsPlayer } from "video.js";
import { Button } from "react-bootstrap";
import { useFeedback } from "../../FeedbackOverlay";

/** The speeds the button steps through and lists */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 4, 8];

/** The next speed up from `rate`, after the fastest going back to the slowest */
export function nextPlaybackRate(rate: number) {
  return PLAYBACK_RATES.find((speed) => speed > rate) ?? PLAYBACK_RATES[0];
}

const id = "playback-rate";

export const buttonDefinition = {
  id,
  title: {
    active: "Set playback rate",
    inactive: "Set playback rate",
  },
  icon: {
    active: FastForwardFill,
    inactive: FastForward,
  },
  info: "Tap to speed up to the next playback speed, going back to 0.5x after 8x. Hold to choose a speed from a list.",
  components: {
    button: PlaybackRateActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

/**
 * Tapping steps up to the next speed (after the fastest, back to the slowest), saying which in the feedback overlay.
 * Holding opens a panel listing the speeds. The button follows the player's rate wherever it was changed from.
 *
 * @see docs/action-buttons.md § "Per-Button Behaviour"
 */
export function PlaybackRateActionButton({ playerRef }: { playerRef: React.RefObject<VideoJsPlayer> }) {
  const desiredPlaybackRate = useTvConfig((state) => state.playbackRate);
  const [playbackRate, setPlaybackRate] = useState(desiredPlaybackRate);
  const active = useMemo(() => playbackRate !== 1, [playbackRate]);
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onRateChange = () => setPlaybackRate(player.playbackRate());
    player.on("ratechange", onRateChange);
    return () => player.off("ratechange", onRateChange);
  }, [playerRef.current]);
  const setFeedback = useFeedback((state) => state.setFeedback);
  const stepPlaybackRate = () => {
    const player = playerRef.current;
    if (!player) return;
    const speed = nextPlaybackRate(player.playbackRate());
    player.playbackRate(speed);
    setFeedback(`${speed}x speed`);
  };
  return (
    <ActionButtonBase
      state={active ? "active" : "inactive"}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      onClick={stepPlaybackRate}
      holdForSidePanel
      sidePanel={
        <>
          {PLAYBACK_RATES.map((speed) => (
            <Button
              key={speed}
              variant="link"
              className={cx("current", { active: playbackRate === speed })}
              onClick={() => playerRef.current?.playbackRate(speed)}
            >
              {speed}x
            </Button>
          ))}
        </>
      }
    />
  );
}
