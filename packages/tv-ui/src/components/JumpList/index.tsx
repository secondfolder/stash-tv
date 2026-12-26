import React, { memo } from "react";
import cx from "classnames";
import { type VideoJsPlayer } from "video.js";
import "./JumpList.scss";
import type { Jumps } from "../../hooks/useJumps";
import type { JumpDirection } from "../../helpers/jump-options";
import { JumpOptionLabel, MarkerTarget } from "./JumpOptionLabel";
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
  const { heldDirection } = list;
  const options = list.kind === "jump" ? list.jumps : list.rates;
  // Holding a seek key it's already going that way, so there's no choosing the other
  const arrows: JumpDirection[] = list.kind !== "speed" ? ["backwards", "forwards"] : heldDirection ? [heldDirection] : [];

  return (
    <ul className="JumpList video-overlay-shadow" aria-label={list.kind === "jump" ? "Jumps" : "Speeds"}>
      {options.map((option, index) => {
        const selected = index === list.selected;
        const beside = (direction: JumpDirection) => selected && arrows.includes(direction) && <>
          <span className={cx("arrow", { held: heldDirection === direction })}>{direction === "forwards" ? "→" : "←"}</span>
          {typeof option !== "number" && option.kind === "marker" &&
            <MarkerTarget option={option} direction={direction} jumps={jumps} playerRef={playerRef} />}
        </>;
        return (
          <li
            key={typeof option === "number" ? option : option.id}
            className={cx({ selected })}
            aria-current={selected || undefined}
            style={{ opacity: rowOpacities[Math.min(rowOpacities.length - 1, Math.abs(index - list.selected))] }}
          >
            <JumpOptionLabel option={option} backwards={beside("backwards")} forwards={beside("forwards")} />
          </li>
        );
      })}
    </ul>
  );
});

export default JumpList;
