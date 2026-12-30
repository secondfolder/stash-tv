import React from "react";
import * as yup from "yup";
import { Button, Form } from "react-bootstrap";
import { ArrowClockwise, ArrowCounterclockwise } from "react-bootstrap-icons";
import type { useFormik } from "formik";
import { getLogger } from "@logtape/logtape";
import cx from "classnames";
import { useTvConfig } from "../../../config/tvConfig";
import { useOptionalMediaItemState } from "../../../shared/state/mediaItemState";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import PortraitOutlineIcon from "../../../assets/portrait-rotation-outline.svg?react";
import LandscapeIcon from "../../../assets/landscape-rotation.svg?react";
import type { ActionButtonDefinitionInput } from "./";
import { useWindowSize } from "../../../shared/hooks/useWindowSize";
import { ChoiceButtons } from "../../../shared/components/ChoiceButtons";
import {
  rotateBy,
  rotatedOrientation,
  ROTATION_DIRECTIONS,
  type Orientation,
  type Rotation,
  type RotationDirection,
} from "../../../base/viewport-rotation";
import { useShallow } from "zustand/react/shallow";

const logger = getLogger(["stash-tv", "RotateActionButton"]);

const id = "rotate";

/** What a tap turns: the whole page (the viewport rotation), or only the slide's video */
const ROTATE_TARGETS = ["screen", "video"] as const;
type RotateTarget = (typeof ROTATE_TARGETS)[number];

/** Whether a tap turns it a quarter turn and back again, or another quarter turn every time */
const ROTATE_MODES = ["toggle", "cycle"] as const;
type RotateMode = (typeof ROTATE_MODES)[number];

const configSchema = sharedActionButtonSchema.shape({
  buttonType: yup.string().oneOf([id]).required(),
  target: yup.string().oneOf(ROTATE_TARGETS).optional(),
  direction: yup.string().oneOf(ROTATION_DIRECTIONS).optional(),
  mode: yup.string().oneOf(ROTATE_MODES).optional(),
});

type RotateSettings = { target: RotateTarget; direction: RotationDirection; mode: RotateMode };

/** A button's settings, with the defaults (what forced landscape did: the screen, 90° anticlockwise and back) */
function rotateSettings(config: Partial<yup.InferType<typeof configSchema>> | undefined): RotateSettings {
  return {
    target: config?.target ?? "screen",
    direction: config?.direction ?? "anticlockwise",
    mode: config?.mode ?? "toggle",
  };
}

/** What a tap turns something already turned by `rotation` to */
function nextRotation(rotation: Rotation, { direction, mode }: RotateSettings): Rotation {
  if (mode === "toggle" && rotation !== 0) return 0;
  return rotateBy(rotation, direction);
}

export const buttonDefinition = {
  id,
  // Its name in the settings: what it does on a slide depends on how it's turned, which `rotateTitle` says
  title: ({ config }: { state: string; config?: Record<string, unknown> }) => {
    if (!config) return <>Rotate</>;
    return <>{config.target === "video" ? "Rotate video" : "Rotate screen"}</>;
  },
  info: RotateInfo,
  icon: {
    active: LandscapeIcon,
    inactive: PortraitOutlineIcon,
  },
  components: {
    button: RotateActionButton,
    settings: SettingsForm,
  },
  configSchema,
} as const satisfies ActionButtonDefinitionInput<yup.InferType<typeof configSchema>>;

/** What a tap does with the button's settings, and what holding it does */
function RotateInfo({ config }: { config?: Record<string, unknown> }) {
  const settings = rotateSettings(configSchema.isValidSync(config) ? config : undefined);
  const what = settings.target === "video" ? "just the video" : "the whole screen";
  const again = settings.mode === "toggle" ? "and tap again to rotate it back" : "and again each tap";
  return (
    <>
      Tap to rotate {what} 90° {settings.direction}, {again} (set in this button's settings). Hold for buttons to rotate
      the screen or the video either way.
    </>
  );
}

/**
 * What a tap will do, as the button's title: for the screen, the orientation it'll then be in, `screenOrientation`
 * being the screen's own (unturned) orientation.
 */
function rotateTitle({ target, direction }: RotateSettings, next: Rotation, screenOrientation: Orientation): string {
  if (target === "video") return next === 0 ? "Rotate video back" : `Rotate video ${direction}`;
  if (screenOrientation === "square") return next === 0 ? "Rotate screen back" : `Rotate screen ${direction}`;
  if (next === 0) return `Rotate back to ${screenOrientation}`;
  if (next === 180) return "Rotate upside down";
  return `Rotate to ${rotatedOrientation(screenOrientation, next)}`;
}

/**
 * Turns the whole page (the viewport rotation) or, with its `target` setting, only the slide's video: a quarter turn
 * and back again on each tap, or with its `mode` setting another quarter turn each time, in its `direction`. Holding it
 * opens a panel for turning either way, which stays open while it's used.
 *
 * @see docs/action-buttons.md § "Rotate Button"
 */
export function RotateActionButton({ config }: { config: Record<string, unknown> }) {
  let settings = rotateSettings(undefined);
  try {
    settings = rotateSettings(buttonDefinition.configSchema.validateSync(config));
  } catch (error) {
    logger.warn("Invalid config for rotate action button, falling back to rotating the screen", { error, config });
  }
  const { viewportRotation, set: setTvConfig } = useTvConfig(
    useShallow((state) => ({
      viewportRotation: state.viewportRotation,
      set: state.set,
    })),
  );
  // Outside a slide there's no video to turn
  const videoRotation = useOptionalMediaItemState((state) => state.videoRotation);
  // The window's size is the turned page's, so turned sideways the screen's own orientation is the other one
  const { orientation } = useWindowSize();
  const screenOrientation = rotatedOrientation(orientation, viewportRotation);

  const rotateScreen = (update: (rotation: Rotation) => Rotation) => setTvConfig("viewportRotation", update);
  const rotateVideo = (update: (rotation: Rotation) => Rotation) => videoRotation?.set(update);
  const rotate = settings.target === "video" ? rotateVideo : rotateScreen;
  const rotation = settings.target === "video" ? (videoRotation?.rotation ?? 0) : viewportRotation;

  return (
    <ActionButtonBase
      state={rotation !== 0 ? "active" : "inactive"}
      icon={buttonDefinition.icon}
      title={rotateTitle(settings, nextRotation(rotation, settings), screenOrientation)}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      sidePanelClassName="action-button-rotate"
      onClick={() => rotate((previous) => nextRotation(previous, settings))}
      holdForSidePanel
      sidePanel={
        <div className="rotate-menu">
          <RotateMenuRow
            name="Screen"
            onRotate={(direction) => rotateScreen((previous) => rotateBy(previous, direction))}
          />
          <RotateMenuRow
            name="Video"
            onRotate={
              videoRotation ? (direction) => rotateVideo((previous) => rotateBy(previous, direction)) : undefined
            }
          />
        </div>
      }
    />
  );
}

/** One thing the hold panel turns: its name, and a button for turning it each way */
function RotateMenuRow({
  name,
  onRotate,
}: {
  name: string;
  /** Undefined when it can't be turned here */
  onRotate?: (direction: RotationDirection) => void;
}) {
  const directionIcons = { anticlockwise: ArrowCounterclockwise, clockwise: ArrowClockwise };
  return (
    <div className="rotate-menu-row">
      <span className="rotate-menu-name">{name}</span>
      {ROTATION_DIRECTIONS.map((direction) => {
        const Icon = directionIcons[direction];
        const label = `Rotate ${name.toLowerCase()} ${direction}`;
        return (
          <Button
            key={direction}
            variant="secondary"
            className={cx("rotate-menu-button", direction)}
            aria-label={label}
            title={label}
            disabled={!onRotate}
            onClick={() => onRotate?.(direction)}
          >
            <Icon />
          </Button>
        );
      })}
    </div>
  );
}

function SettingsForm({ formik }: { formik: ReturnType<typeof useFormik<yup.InferType<typeof configSchema>>> }) {
  const settings = rotateSettings(formik.values);
  return (
    <>
      <Form.Group>
        <label id="rotate-target-label">Rotate</label>
        <div>
          <ChoiceButtons
            choices={{ screen: "Whole screen", video: "Just the video" }}
            value={settings.target}
            onChange={(target) => formik.setFieldValue("target", target)}
            labelledBy="rotate-target-label"
          />
        </div>
        <Form.Text className="text-muted">
          Rotating the video turns only the one being shown, for a video that was recorded sideways.
        </Form.Text>
      </Form.Group>
      <Form.Group>
        <label id="rotate-direction-label">Direction</label>
        <div>
          <ChoiceButtons
            choices={{
              anticlockwise: {
                name: "Anticlockwise",
                content: (
                  <>
                    <ArrowCounterclockwise /> Anticlockwise
                  </>
                ),
              },
              clockwise: {
                name: "Clockwise",
                content: (
                  <>
                    <ArrowClockwise /> Clockwise
                  </>
                ),
              },
            }}
            value={settings.direction}
            onChange={(direction) => formik.setFieldValue("direction", direction)}
            labelledBy="rotate-direction-label"
          />
        </div>
      </Form.Group>
      <Form.Group>
        <label id="rotate-mode-label">Each tap</label>
        <div>
          <ChoiceButtons
            choices={{ toggle: "Rotates 90° or back", cycle: "Rotates another 90°" }}
            value={settings.mode}
            onChange={(mode) => formik.setFieldValue("mode", mode)}
            labelledBy="rotate-mode-label"
          />
        </div>
        <Form.Text className="text-muted">
          Whether tapping the button rotates by 90° and then back again, or keeps rotating by another 90° each time.
        </Form.Text>
      </Form.Group>
    </>
  );
}
