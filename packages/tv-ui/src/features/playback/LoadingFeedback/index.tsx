import React, { useEffect, useState } from "react";
import { Button } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { usePlayer } from "../../../shared/hooks/usePlayer";
import type { LoadingButton } from "./loading-message";
import { LoadingMonitor, type LoadingFeedbackState } from "./loading-monitor";
import "./LoadingFeedback.scss";

type LoadingFeedbackProps = {
  scene: GQL.SceneDataFragment;
  isCurrentVideo: boolean;
  /** Whether it's only a preview that's playing, which the scene's file says nothing about */
  isPreview: boolean;
  /** Goes to the next item, if there is one */
  onSkip?: () => void;
  /** Loads the video again from scratch */
  onTryAgain: () => void;
  /** Loads the video again and plays it from its start */
  onStartOver: () => void;
};

/**
 * Says why the slide's video isn't playing, and what can be done about it.
 *
 * @see docs/video-player.md § "Loading feedback"
 */
export function LoadingFeedback({
  scene,
  isCurrentVideo,
  isPreview,
  onSkip,
  onTryAgain,
  onStartOver,
}: LoadingFeedbackProps) {
  const player = usePlayer();
  const [state, setState] = useState<LoadingFeedbackState | null>(null);
  const [monitor, setMonitor] = useState<LoadingMonitor | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the scene's file and streams are those the player was made with, and a new scene object (made whenever anything about it changes) would lose what's been seen so far
  useEffect(() => {
    if (!player) return;
    const monitor = new LoadingMonitor(
      player,
      { sceneId: scene.id, file: scene.files[0], directUrl: scene.paths.stream ?? null, isPreview },
      setState,
    );
    setMonitor(monitor);
    return () => {
      monitor.dispose();
      setMonitor(null);
      setState(null);
    };
  }, [player, isPreview]);

  useEffect(() => monitor?.setCurrent(isCurrentVideo), [monitor, isCurrentVideo]);

  if (!state || !isCurrentVideo) return null;
  const { message, lowerQuality } = state;

  const buttons: Record<LoadingButton, { label: string; onClick?: () => void }> = {
    skip: { label: "Skip", onClick: onSkip },
    "lower-quality": {
      label: `Try ${lowerQuality ?? "a lower quality"}`,
      onClick: () => monitor?.playLowerQuality(),
    },
    "another-version": { label: "Try another version", onClick: () => monitor?.playAnotherVersion() },
    "keep-place": { label: "Keep my place, lower quality", onClick: () => monitor?.keepPlace() },
    "from-start": { label: "Play from the start", onClick: onStartOver },
    "try-again": { label: "Try again", onClick: onTryAgain },
    "reload-page": { label: "Reload the page", onClick: () => window.location.reload() },
  };
  const shownButtons = message.buttons.filter((button) => buttons[button].onClick);

  return (
    <div className="LoadingFeedback" data-testid="LoadingFeedback">
      <div role="status">
        <div className="message">{message.text}</div>
        {message.detail && <div className="detail">{message.detail}</div>}
      </div>
      {shownButtons.length > 0 && (
        <div className="buttons">
          {shownButtons.map((button) => (
            <Button key={button} variant="secondary" onClick={buttons[button].onClick}>
              {buttons[button].label}
            </Button>
          ))}
        </div>
      )}
      {message.dismissible && (
        <Button variant="link" className="dismiss" aria-label="Dismiss" onClick={() => monitor?.dismiss()}>
          <FontAwesomeIcon icon={faXmark} />
        </Button>
      )}
    </div>
  );
}
