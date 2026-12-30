import React, { memo } from "react";
import cx from "classnames";
import type { VideoJsPlayer } from "video.js";
import "./JumpList.scss";
import { useWindowSize } from "../../hooks/useWindowSize";
import { useGlobalState } from "../../store/globalState";
import type { Jumps } from "../../hooks/useJumps";
import type { JumpDirection } from "../../helpers/jump-options";
import { JumpOptionLabel, MarkerTarget } from "./JumpOptionLabel";
import { CloseIcon } from "./CloseIcon";
import { isCloseSelected, useJumpListState } from "../../store/jumpListState";

/** Its rows' height, as in the styles, and what a close button below them takes, with as much above as it's centred */
const rowHeight = 36;
const closeButtonRoom = 80;

/** How opaque the rows are, by how far they are from the selected one */
const rowOpacities = [1, 0.55, 0.4, 0.3, 0.22];

/**
 * The list of jumps, skim rates or speeds shown while its key's held (or kept open), with the one ← and → use selected.
 * It's only drawn here, apart from a click on its close button: `useShortcutSeeking()` works it.
 *
 * @see docs/video-player.md § "The jump and skim lists"
 */
const JumpList = memo(
  ({
    mediaItemId,
    jumps,
    playerRef,
  }: {
    mediaItemId: string;
    jumps: Jumps;
    playerRef: React.RefObject<VideoJsPlayer | null>;
  }) => {
    const list = useJumpListState((state) => (state.list?.mediaItemId === mediaItemId ? state.list : null));
    // One that's kept open makes way for whatever's opened over the video, and comes back after it
    const isCovered = useJumpListState((state) => state.holdList !== null);
    const thumbnailsOpen = useGlobalState((state) => state.thumbnailPanel !== null);
    const { height } = useWindowSize();
    if (!list || (list.keptOpen && (isCovered || thumbnailsOpen))) return null;
    const { heldDirection } = list;
    const options = list.kind === "jump" ? list.jumps : list.rates;
    // Holding a seek key it's already going that way, so there's no choosing the other
    const arrows: JumpDirection[] =
      list.kind !== "speed" ? ["backwards", "forwards"] : heldDirection ? [heldDirection] : [];

    return (
      <ul
        className="JumpList video-overlay-shadow"
        data-kind={list.kind}
        aria-label={list.kind === "jump" ? "Jumps" : "Speeds"}
        style={
          {
            "--most-scale": height / (options.length * rowHeight + (list.keptOpen ? closeButtonRoom : 0)),
          } as React.CSSProperties
        }
      >
        {options.map((option, index) => {
          const selected = index === list.selected;
          const beside = (direction: JumpDirection) =>
            selected &&
            arrows.includes(direction) && (
              <>
                <span className={cx("arrow", { held: heldDirection === direction })}>
                  {direction === "forwards" ? "→" : "←"}
                </span>
                {typeof option !== "number" && option.kind === "marker" && (
                  <MarkerTarget option={option} direction={direction} jumps={jumps} playerRef={playerRef} />
                )}
              </>
            );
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
        {list.keptOpen && (
          <li
            className={cx("close-row", { selected: isCloseSelected(list) })}
            aria-current={isCloseSelected(list) || undefined}
          >
            <button type="button" onClick={() => useJumpListState.setState({ list: null })}>
              <CloseIcon />
            </button>
          </li>
        )}
      </ul>
    );
  },
);

export default JumpList;
