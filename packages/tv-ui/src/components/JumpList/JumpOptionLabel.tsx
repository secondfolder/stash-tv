import React from "react";
import { GeoAltFill } from "react-bootstrap-icons";
import "./JumpOptionLabel.scss";
import { useRenderOnTimeUpdate } from "../../hooks/usePlayer";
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

/** What the marker jump goes to one way, kept right as the video plays past markers */
export const MarkerTarget = ({
  option,
  direction,
  jumps,
}: {
  option: JumpOption;
  direction: JumpDirection;
  jumps: Jumps;
}) => {
  useRenderOnTimeUpdate();
  return <span className="marker-target">{jumps.target(option, direction).name}</span>;
};
