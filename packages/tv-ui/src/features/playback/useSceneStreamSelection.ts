import { useEffect, useMemo, useState } from "react";
import {
  getDisplayableVideoSources,
  getSelectedVideoSource,
  isPreferredStream,
  type VideoSource,
} from "./ScenePlayer/video.js/source-selector-access";
import { usePlayer } from "../../shared/hooks/usePlayer";
import { useTvConfig } from "../../config/tvConfig";

/**
 * Tracks the source selector plugin's stream selection for the slide's player.
 *
 * "loadstart" fires whenever the player loads a source, which is the only signal
 * covering every way the selection can change: manual selection via the plugin,
 * its error fallback, and new scenes.
 */
export function useSceneStreamSelection() {
  const player = usePlayer();
  const preferredStreamLabel = useTvConfig((state) => state.preferredStreamLabel);

  const [availableStreams, setAvailableStreams] = useState<VideoSource[]>(
    player ? getDisplayableVideoSources(player) : [],
  );
  const [selectedStream, setSelectedStream] = useState<VideoSource | null>(
    player ? getSelectedVideoSource(player) : null,
  );

  // Update availableStreams & selectedStream if the player changes them
  useEffect(() => {
    if (!player) return;
    const refreshSelection = () => {
      setAvailableStreams(getDisplayableVideoSources(player));
      setSelectedStream(getSelectedVideoSource(player));
    };

    refreshSelection();
    player.on("loadstart", refreshSelection);
    return () => player.off("loadstart", refreshSelection);
  }, [player]);

  const selectedIsPreferred = useMemo<boolean>(
    () => (selectedStream ? isPreferredStream(selectedStream, preferredStreamLabel) : false),
    [selectedStream, preferredStreamLabel],
  );

  const preferredStream = useMemo<VideoSource | null>(() => {
    return availableStreams.find((stream) => isPreferredStream(stream, preferredStreamLabel)) ?? null;
  }, [availableStreams, preferredStreamLabel]);

  return {
    availableStreams,
    selectedStream,
    preferredStream,
    selectedIsPreferred,
  };
}
