import React, { memo, useEffect, useReducer } from "react";
import cx from "classnames";
import { GeoAltFill } from "react-bootstrap-icons";
import { type VideoJsPlayer } from "video.js";
import "./JumpList.scss";
import type { Jumps } from "../../hooks/useJumps";
import type { JumpDirection, JumpOption } from "../../helpers/jump-options";
import { formatSpeed } from "../../helpers/seek-speed";
import { useJumpMenuState } from "../../store/jumpMenuState";

/** How opaque the rows are, by how far they are from the selected one */
const rowOpacities = [1, 0.55, 0.4, 0.3, 0.22];

/**
 * The list of jumps, skim rates or speeds shown while its key's held, with the one ← and → use selected. It's only drawn
 * here: `useShortcutSeeking()` works it.
 *
 * @see docs/video-player.md § "The jump and skim lists"
 */
const JumpList = memo(({ mediaItemId, jumps, playerRef }: {
  mediaItemId: string,
  jumps: Jumps,
  playerRef: React.RefObject<VideoJsPlayer | null>,
}) => {
  const list = useJumpMenuState((state) => state.list?.mediaItemId === mediaItemId ? state.list : null);
  if (!list) return null;
  const rows = list.kind === "jump"
    ? list.jumps.map((jump) => ({ id: jump.id, label: jump.label, jump }))
    : list.rates.map((rate) => ({ id: String(rate), label: formatSpeed(rate), jump: null }));

  return (
    <ul className="JumpList video-overlay-shadow" aria-label={list.kind === "jump" ? "Jumps" : "Speeds"}>
      {rows.map(({ id, label, jump }, index) => {
        const selected = index === list.selected;
        const isMarker = jump?.kind === "marker";
        // Holding a seek key it's already going that way, so there's no choosing the other
        const arrow = (direction: JumpDirection) => selected && (list.kind !== "speed" || list.heldDirection === direction) && (
          <span className={cx("arrow", direction, { held: list.heldDirection === direction })}>
            {direction === "forwards" ? "→" : "←"}
            {isMarker && <MarkerTarget option={jump} direction={direction} jumps={jumps} playerRef={playerRef} />}
          </span>
        );
        return (
          <li
            key={id}
            className={cx({ selected })}
            aria-current={selected || undefined}
            style={{ opacity: rowOpacities[Math.min(rowOpacities.length - 1, Math.abs(index - list.selected))] }}
          >
            <span className="label">
              {arrow("backwards")}
              {isMarker ? <GeoAltFill title={label} /> : label}
              {arrow("forwards")}
            </span>
          </li>
        );
      })}
    </ul>
  );
});

/** What the marker jump goes to one way, kept right as the video plays past markers */
const MarkerTarget = ({ option, direction, jumps, playerRef }: {
  option: JumpOption,
  direction: JumpDirection,
  jumps: Jumps,
  playerRef: React.RefObject<VideoJsPlayer | null>,
}) => {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.on("timeupdate", rerender);
    return () => {
      if (!player.isDisposed()) player.off("timeupdate", rerender);
    };
  }, []);
  return <span className="marker-target">{jumps.target(option, direction).name}</span>;
};

export default JumpList;
