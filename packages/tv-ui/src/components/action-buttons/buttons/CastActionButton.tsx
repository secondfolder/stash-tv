import React from "react";
import * as yup from "yup";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import { Cast } from "react-bootstrap-icons";
import CastFillIcon from "../../../assets/cast-fill.svg?react";
import type { ActionButtonDefinitionInput } from "./index";
import cx from "classnames";
import type { VideoJsPlayer } from "video.js";
import { Button } from "react-bootstrap";
import { useCastMethods } from "../../../hooks/useCastMethods";

const id = "cast";

export const buttonDefinition = {
  id,
  title: {
    active: "Casting to a device",
    inactive: "Cast to a device",
  },
  icon: {
    active: CastFillIcon,
    inactive: Cast,
  },
  info: "Only shown when there's a way to cast from this browser: AirPlay in Safari and on iOS, or Chromecast in browsers like Chrome, unless it's been turned off in Stash's interface settings.",
  components: {
    button: CastActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  }),
} as const satisfies ActionButtonDefinitionInput;

/**
 * Opens the browser's picker of devices to cast to. With more than one way to cast (AirPlay and Chromecast), opens a
 * panel to choose which first.
 *
 * @see docs/video-player.md § "Casting"
 */
export function CastActionButton({ playerRef }: { playerRef: React.RefObject<VideoJsPlayer | null> }) {
  const methods = useCastMethods(playerRef.current);
  if (methods.length === 0) return null;

  return (
    <ActionButtonBase
      state={methods.some((method) => method.active) ? "active" : "inactive"}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      sidePanelClassName="action-button-cast"
      // Called synchronously so the click still counts as the user gesture the pickers require
      onClick={methods.length === 1 ? methods[0].openPicker : undefined}
      sidePanel={
        methods.length > 1 &&
        (({ close }) => (
          <div className="cast-methods">
            {methods.map(({ id, name, active, openPicker }) => (
              <Button
                key={id}
                variant={active ? "primary" : "link"}
                className="cast-method"
                onClick={() => {
                  openPicker();
                  close();
                }}
              >
                {name}
              </Button>
            ))}
          </div>
        ))
      }
    />
  );
}
