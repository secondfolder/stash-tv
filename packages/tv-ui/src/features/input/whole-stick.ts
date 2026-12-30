import { DIRECTION_GROUP_IDS, DIRECTION_GROUPS } from "./gamepad/controls";
import { useGamepadState } from "./gamepadState";

/** Whether a stick choosing a playback rate is pushed now: only one that is has all its directions pressed at once */
export function isWholeStickPushed(): boolean {
  const { pressedControls } = useGamepadState.getState();
  return DIRECTION_GROUP_IDS.some((groupId) =>
    DIRECTION_GROUPS[groupId].directions.every((control) => pressedControls.has(control)),
  );
}
