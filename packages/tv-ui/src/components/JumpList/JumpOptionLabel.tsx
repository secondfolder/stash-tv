import React, { useEffect, useReducer } from "react";
import { GeoAltFill } from "react-bootstrap-icons";
import type { VideoJsPlayer } from "video.js";
import "./JumpOptionLabel.scss";
import type { Jumps } from "../../hooks/useJumps";
import type { JumpDirection, JumpOption } from "../../helpers/jump-options";
import { formatSpeed } from "../../helpers/seek-speed";

/**
 * A jump or a speed (by its rate) in a list, with whatever's given beside it on either side, which doesn't move it. A
 * marker's icon can have its name with it, as part of the label.
 */
export const JumpOptionLabel = ({
  option,
  markerName,
  backwards,
  forwards,
}: {
  option: JumpOption | number;
  markerName?: React.ReactNode;
} & { [Direction in JumpDirection]?: React.ReactNode }) => (
  <span className="JumpOptionLabel">
    {backwards && <span className="beside backwards">{backwards}</span>}
    {typeof option === "number" ? (
      formatSpeed(option)
    ) : option.kind === "marker" ? (
      <>
        <GeoAltFill title={option.label} />
        {markerName}
      </>
    ) : (
      option.label
    )}
    {forwards && <span className="beside forwards">{forwards}</span>}
  </span>
);

/** Re-renders as the video plays (or is moved), for what depends on where it is */
export function useRenderOnTimeUpdate(playerRef: React.RefObject<VideoJsPlayer | null>) {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.on("timeupdate", rerender);
    return () => {
      if (!player.isDisposed()) player.off("timeupdate", rerender);
    };
  }, []);
}

/** What the marker jump goes to one way, kept right as the video plays past markers */
export const MarkerTarget = ({
  option,
  direction,
  jumps,
  playerRef,
}: {
  option: JumpOption;
  direction: JumpDirection;
  jumps: Jumps;
  playerRef: React.RefObject<VideoJsPlayer | null>;
}) => {
  useRenderOnTimeUpdate(playerRef);
  return <span className="marker-target">{jumps.target(option, direction).name}</span>;
};
