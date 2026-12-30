import React, { memo } from "react";
import cx from "classnames";
import {
  FastForward,
  FastForwardFill,
  Play,
  PlayFill,
  Rewind,
  RewindFill,
  SkipBackward,
  SkipBackwardFill,
  SkipForward,
  SkipForwardFill,
} from "react-bootstrap-icons";
import "./HoldList.scss";
import { CloseIcon } from "../JumpList/CloseIcon";
import { useRenderOnTimeUpdate } from "../../../shared/hooks/usePlayer";
import { JumpOptionLabel, MarkerTarget } from "../JumpList/JumpOptionLabel";
import type { Jumps } from "../useJumps";
import type { JumpDirection, JumpOption } from "../../../shared/helpers/jump-options";
import { closeButtonDistance, rowY, skipButtonOffset, skipButtonsY } from "../../../shared/helpers/hold-list-geometry";
import { useJumpListState } from "../../../shared/state/jumpListState";

const directions = ["backwards", "forwards"] as const;
/** Each way's icons: an outline, and solid for the way that's active */
const skimIcons = { backwards: [Rewind, RewindFill], forwards: [FastForward, FastForwardFill] };
/** ...at 1x, which is just playing: there's no icon for backwards, so it's turned round */
const playIcons = { backwards: [Play, PlayFill], forwards: [Play, PlayFill] };
const skipIcons = { backwards: [SkipBackward, SkipBackwardFill], forwards: [SkipForward, SkipForwardFill] };
/** How opaque the speeds are, by how far they are from the one it's on */
const rowOpacities = [1, 0.7, 0.55, 0.45];

/**
 * The list opened by holding the video: speeds going up (or down) from where it's held, or the jumps they can be changed
 * for with the skip buttons on the other side. It's only drawn here, letting presses through to the video:
 * `useHoldList()` works it.
 *
 * @see docs/video-player.md § "The hold list"
 */
const HoldList = memo(({ mediaItemId, jumps }: { mediaItemId: string; jumps: Jumps }) => {
  const list = useJumpListState((state) => (state.holdList?.mediaItemId === mediaItemId ? state.holdList : null));
  if (!list) return null;
  const { layout, hit } = list;
  const onRow = hit?.on === "row" ? hit : null;
  const onSkip = hit?.on === "skip" ? hit.direction : null;
  // Swiping a jump to a side goes that way
  const jumpDirection = list.kind === "jumps" ? (onRow?.direction ?? list.direction) : null;
  const activeSkip = jumpDirection ?? onSkip;
  // Only from 1x can they be got to
  const showsSkips = list.kind === "jumps" || !onRow || onRow.index === 0;
  const at = (y: number, across = 0): React.CSSProperties => ({
    left: layout.labelsX + across * layout.scale,
    top: y,
  });

  return (
    <ul
      className={cx("HoldList video-overlay-shadow", list.kind)}
      aria-label={list.kind === "jumps" ? "Jumps" : "Speeds"}
      style={{ "--list-scale": layout.scale } as React.CSSProperties}
    >
      {list.kind === "speeds" &&
        list.rates.map((rate, index) => {
          // Held where it was opened, it's on 1x
          const selectedIndex = hit ? onRow?.index : 0;
          const selected = index === selectedIndex;
          const icon = (direction: JumpDirection) =>
            selected && (
              <SkimIcon
                icons={rate === 1 ? playIcons : skimIcons}
                direction={direction}
                active={onRow?.direction === direction}
              />
            );
          const opacity =
            selectedIndex === undefined
              ? undefined
              : rowOpacities[Math.min(rowOpacities.length - 1, Math.abs(index - selectedIndex))];
          return (
            <li
              key={rate}
              className={cx("option", { selected })}
              aria-current={selected || undefined}
              style={{ ...at(rowY(layout, index)), opacity }}
            >
              <JumpOptionLabel option={rate} backwards={icon("backwards")} forwards={icon("forwards")} />
            </li>
          );
        })}
      {list.kind === "jumps" &&
        list.jumps.map((jump, index) => (
          <JumpRow
            key={jump.id}
            jump={jump}
            direction={jumpDirection ?? list.direction}
            selected={index === onRow?.index}
            style={at(rowY(layout, index))}
            jumps={jumps}
          />
        ))}
      {directions.map((direction) => {
        const active = direction === activeSkip;
        const Icon = skipIcons[direction][active ? 1 : 0];
        return (
          <li
            key={direction}
            className={cx("skip", direction, { active, selected: active || direction === onSkip, away: !showsSkips })}
            style={at(skipButtonsY(layout), direction === "forwards" ? skipButtonOffset : -skipButtonOffset)}
          >
            <Icon size={28} title={direction === "forwards" ? "Jump forwards" : "Jump backwards"} />
          </li>
        );
      })}
      {list.kind === "jumps" && (
        <li
          className={cx({ selected: hit?.on === "close" })}
          style={at(skipButtonsY(layout, closeButtonDistance * layout.scale))}
        >
          <CloseIcon />
        </li>
      )}
    </ul>
  );
});

/** A jump, or a gap where it'd be if it's to a marker and there's none that way from where the video is */
const JumpRow = ({
  jump,
  direction,
  selected,
  style,
  jumps,
}: {
  jump: JumpOption;
  direction: JumpDirection;
  selected: boolean;
  style: React.CSSProperties;
  jumps: Jumps;
}) => {
  useRenderOnTimeUpdate();
  return (
    <li className={cx("option", { selected, unavailable: !jumps.hasTarget(jump, direction) })} style={style}>
      <JumpOptionLabel
        option={jump}
        markerName={jump.kind === "marker" && <MarkerTarget option={jump} direction={direction} jumps={jumps} />}
      />
    </li>
  );
};

const SkimIcon = ({
  icons,
  direction,
  active,
}: {
  icons: typeof skimIcons | typeof playIcons;
  direction: JumpDirection;
  active: boolean;
}) => {
  const Icon = icons[direction][active ? 1 : 0];
  return (
    <Icon className={cx("skim-icon", { active, turned: icons === playIcons && direction === "backwards" })} size={18} />
  );
};

export default HoldList;
