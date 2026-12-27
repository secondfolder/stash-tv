import React, { useState } from "react"
import * as yup from "yup";
import { useTvConfig } from "../../../store/tvConfig";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import { faRepeat } from "@fortawesome/free-solid-svg-icons";

import LoopOutlineIcon from '../../../assets/loop-outline.svg?react';
import type { ActionButtonDefinitionInput } from "./index";
import cx from "classnames";
import { Button } from "react-bootstrap";
import { GeoAltFill, PinAngleFill } from "react-bootstrap-icons";
import { hasMediaItemStateContext, useMediaItemState } from "../../../store/mediaItemState";
import { type CustomLoop, toggleLooping } from "../../../hooks/useCustomLoop";
import { markerLabel, sortMarkersByStartTime } from "../../../helpers/markers";

const id = "loop";

export const buttonDefinition = {
  id,
  title: {
    active: "Stop looping scene",
    inactive: "Loop scene",
  },
  icon: {
    active: faRepeat,
    inactive: LoopOutlineIcon,
  },
  info: "Tap to loop the whole video, or to stop looping. Hold to loop just part of it: a marker playing at that point, or a stretch you set with two pins on the progress bar.",
  components: {
    button: LoopActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

/**
 * Tapping loops the whole video, or stops whatever's looping. Holding opens a panel for looping part of it: a marker
 * where the video is, or a stretch set with pins on the progress bar.
 *
 * @see docs/video-player.md § "Looping part of a video"
 */
export function LoopActionButton() {
  const looping = useTvConfig(state => state.looping);
  // Outside a slide (e.g. in a story) there's no video to loop part of
  const customLoop = hasMediaItemStateContext() ? useMediaItemState().customLoop : null;

  return <ActionButtonBase
    state={looping || customLoop?.range ? "active" : "inactive"}
    icon={buttonDefinition.icon}
    title={customLoop?.type ? LOOP_PART_TITLES[customLoop.type] : buttonDefinition.title}
    className={cx(buttonDefinition.id, "hide-on-ui-hide")}
    sidePanelClassName="action-button-loop"
    data-testid="MediaSlide--loopButton"
    onClick={() => toggleLooping(customLoop)}
    holdForSidePanel
    sidePanel={customLoop && (({ close }) => <LoopOptions customLoop={customLoop} close={close} />)}
  />
}

const LOOP_PART_TITLES = {
  marker: "Stop looping marker",
  manual: "Stop manual loop",
} satisfies Record<NonNullable<CustomLoop["type"]>, string>;

/** Choosing one closes the panel, so the pins (which its backdrop is over) can be dragged straight away */
function LoopOptions({ customLoop, close }: { customLoop: CustomLoop, close: () => void }) {
  // Those where the video was when the panel opened, or one could go from under the pointer as the video plays on
  const [markers] = useState(() => sortMarkersByStartTime(customLoop.getMarkersHere()));
  const option = (selected: boolean, start: () => void) => ({
    variant: selected ? "primary" : "link",
    className: "loop-option",
    "aria-pressed": selected,
    onClick: () => {
      if (selected) customLoop.clear();
      else start();
      close();
    },
  });

  return (
    <div className="loop-options">
      {markers.map((marker) => (
        <Button key={marker.id} {...option(customLoop.markerId === marker.id, () => customLoop.loopMarker(marker))}>
          <GeoAltFill /> {markerLabel(marker)}
        </Button>
      ))}
      {!markers.length && <div className="no-markers text-muted">No markers at this point</div>}
      <Button {...option(customLoop.type === "manual", customLoop.loopManually)}>
        <PinAngleFill /> Manual loop
      </Button>
    </div>
  );
}
