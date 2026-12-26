import React, { memo } from "react";
import cx from "classnames";
import { FastForwardFill, GeoAltFill, RewindFill, SkipBackwardFill, SkipForwardFill } from "react-bootstrap-icons";
import "./JumpMenu.scss";
import {
  pointAt,
  ringSlices,
  type PieOption,
} from "../../helpers/jump-menu-geometry";
import type { JumpDirection } from "../../helpers/jump-options";
import type { Point } from "../../helpers/viewport-rotation";
import { useJumpMenuState, type JumpPie } from "../../store/jumpMenuState";

/** Room around the rings for the outlines' shadow, which the menu's fading would otherwise cut off */
const margin = 16;
/**
 * How far from the pointer the menu's fully shown, before it fades (as far as it does by twice that). This and the outlines' are
 * fractions of how far the outer ring's options are from the centre, so those are as faint when the menu opens however
 * big it is.
 */
const lightReach = 0.74;
/** How much of it shows far from the pointer */
const unlitOpacity = 0.15;
/** How far from the pointer the outlines of the options that aren't pointed at reach, and how bright they are */
const outlineLightReach = 0.79;
const outlineOpacity = 0.3;
const directionIconSize = 28;

/** The outline of a slice of a ring, from one angle to another */
function slicePath(ring: { from: number, to: number }, from: number, to: number): string {
  const corner = (radius: number, angle: number) => {
    const { x, y } = pointAt(radius, angle);
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  return `M${corner(ring.to, from)}A${ring.to} ${ring.to} 0 0 1 ${corner(ring.to, to)}`
    + `L${corner(ring.from, to)}A${ring.from} ${ring.from} 0 0 0 ${corner(ring.from, from)}Z`;
}

type Slice = PieOption & {
  ring: "inner" | "outer",
  path: string,
  label: Point,
  text: string,
  isMarker: boolean,
  small: boolean,
  isHit: boolean,
};

/** Every option showing, with its outline and where its label goes */
function pieSlices({ jumps, rates, geometry, hit, resting }: JumpPie): Slice[] {
  // Once it's pointed to one side, the other hides. Left open, it's as likely to be used on either.
  const onlyDirection = !resting && hit && hit.zone !== "centre" ? hit.direction : null;
  const directions: JumpDirection[] = onlyDirection ? [onlyDirection] : ["forwards", "backwards"];
  const rings = [
    {
      ring: "inner" as const,
      options: jumps.map((jump) => ({ text: jump.shortLabel, isMarker: jump.kind === "marker", small: jump.kind === "frame" })),
    },
    { ring: "outer" as const, options: resting ? [] : rates.map((rate) => ({ text: `${rate}x`, isMarker: false, small: true })) },
  ];
  return rings.flatMap(({ ring, options }) => directions.flatMap((direction) =>
    ringSlices(options.length).map(({ from, middle, to }, index) => {
      const size = ring === "inner" ? geometry.innerRing : geometry.outerRing;
      // The left half's the right one mirrored
      const [start, centre, end] = direction === "forwards" ? [from, middle, to] : [180 - to, 180 - middle, 180 - from];
      return {
        ...options[index],
        ring,
        direction,
        index,
        path: slicePath(size, start, end),
        label: pointAt(size.labels, centre),
        isHit: hit?.zone === ring && hit.option?.direction === direction && hit.option.index === index,
      };
    })
  ));
}

function light(size: number, { x, y }: Point, stops: string): React.CSSProperties {
  const gradient = `radial-gradient(circle at ${(size / 2 + x).toFixed(1)}px ${(size / 2 + y).toFixed(1)}px, ${stops})`;
  return { maskImage: gradient, WebkitMaskImage: gradient };
}

/**
 * The jump menu: a pie of jumps, with skim rates in a ring around them, open around where the video's being held (or in
 * the middle, for a gamepad). It's only drawn here, letting presses through to the video: `useJumpMenu()` works it.
 *
 * @see docs/video-player.md § "The jump menu"
 */
const JumpMenu = memo(({ mediaItemId }: { mediaItemId: string }) => {
  const pie = useJumpMenuState((state) => state.pie?.mediaItemId === mediaItemId ? state.pie : null);
  if (!pie) return null;
  const { centre, geometry, hit, pointer, resting, hasClose } = pie;
  const size = 2 * (geometry.outerRing.to + margin);
  const slices = pieSlices(pie);
  const svgProps = { width: size, height: size, viewBox: `${-size / 2} ${-size / 2} ${size} ${size}` };
  const lightRadius = lightReach * geometry.outerRing.labels;
  const outlineLightRadius = outlineLightReach * geometry.outerRing.labels;
  const pointedAt = slices.find((slice) => slice.isHit);

  return (
    <div
      className={cx("JumpMenu", { resting })}
      style={{ left: centre.x - size / 2, top: centre.y - size / 2, width: size, height: size }}
      role="img"
      aria-label="Jump menu"
    >
      {!resting && pointedAt && (
        <svg
          {...svgProps}
          className="outlines video-overlay-shadow"
          style={light(size, pointer, `rgb(0 0 0 / ${outlineOpacity}) ${outlineLightRadius * 0.3}px, transparent ${outlineLightRadius}px`)}
        >
          {slices.filter((slice) => slice.ring === hit?.zone && !slice.isHit).map((slice) => (
            <path key={`${slice.direction} ${slice.index}`} className="outline" d={slice.path} />
          ))}
        </svg>
      )}
      <svg
        {...svgProps}
        className="labels video-overlay-shadow"
        style={resting ? undefined : light(size, pointer, `#000 ${lightRadius}px, rgb(0 0 0 / ${unlitOpacity}) ${lightRadius * 2}px`)}
      >
        {slices.map((slice) => (
          <g
            key={`${slice.ring} ${slice.direction} ${slice.index}`}
            className={cx("option", slice.ring, { "pointed-at": slice.isHit, small: slice.small })}
            data-direction={slice.direction}
            transform={`translate(${slice.label.x.toFixed(2)} ${slice.label.y.toFixed(2)})`}
          >
            {slice.isMarker ? <MarkerLabel direction={slice.direction} /> : <text><LabelText text={slice.text} /></text>}
          </g>
        ))}
        {hasClose && (
          <g className={cx("close-button", { "pointed-at": hit?.zone === "centre" })}>
            <circle r="22" />
            <path d="M-7 -7l14 14M7 -7l-14 14" />
          </g>
        )}
      </svg>
      {pointedAt && (
        <svg {...svgProps} className="video-overlay-shadow">
          <path className="outline" d={pointedAt.path} />
          {!hasClose && <DirectionIcon direction={pointedAt.direction} skimming={pointedAt.ring === "outer"} />}
        </svg>
      )}
    </div>
  );
});

/** What the option pointed at does, in the middle of the menu: skip, or for a rate fast forward or rewind */
const DirectionIcon = ({ direction, skimming }: { direction: JumpDirection, skimming: boolean }) => {
  const forwards = direction === "forwards";
  const Icon = skimming
    ? (forwards ? FastForwardFill : RewindFill)
    : (forwards ? SkipForwardFill : SkipBackwardFill);
  return <Icon
    className="direction-icon"
    x={-directionIconSize / 2}
    y={-directionIconSize / 2}
    width={directionIconSize}
    height={directionIconSize}
  />;
};

/**
 * A label, with a percentage's sign smaller: full size it's half as wide again as a digit, crowding the options beside it.
 * It's moved down to sit on the same line as the digits, as text here is centred on its line.
 */
const LabelText = ({ text }: { text: string }) => text.endsWith("%")
  ? <>{text.slice(0, -1)}<tspan className="percent-sign" dy="0.14em">%</tspan></>
  : <>{text}</>;

/** A marker's icon, with a chevron on the side of the way it jumps */
const MarkerLabel = ({ direction }: { direction: JumpDirection }) => {
  const chevron = direction === "forwards" ? "M9 -3l3 3-3 3" : "M-9 -3l-3 3 3 3";
  return <>
    <title>Marker</title>
    <GeoAltFill x={direction === "forwards" ? -13 : -7} y={-10} width={20} height={20} />
    <path className="outline" d={chevron} />
  </>;
};

export default JumpMenu;
