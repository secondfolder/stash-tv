import React from "react";
import { Form } from "react-bootstrap";
import { useTvConfig } from "../../../../config/tvConfig";
import Select from "../../../../components/settings/Select";
import Switch from "../../../../components/settings/Switch";
import { ActionButtonSettings } from "../../../action-buttons/ActionButtonSettings";
import { useShallow } from "zustand/react/shallow";

const uiAutoHideDelayOptions = [
  { value: 0, label: "Immediately" },
  ...[1, 2, 3, 5, 10].map((seconds) => ({
    value: seconds,
    label: `After ${seconds} second${seconds === 1 ? "" : "s"}`,
  })),
  { value: -1, label: "Don't auto hide" },
];

/** The settings panel's UI section: handedness, auto-hiding, and the action buttons */
export function UiSettings() {
  const {
    leftHandedUi,
    uiAutoHideDelay,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      leftHandedUi: state.leftHandedUi,
      uiAutoHideDelay: state.uiAutoHideDelay,
      set: state.set,
    })),
  );

  return (
    <>
      <Form.Group>
        <Switch
          id="left-handed-ui"
          label="Left-handed UI"
          checked={leftHandedUi}
          onChange={(event) => setTvConfig("leftHandedUi", event.target.checked)}
        />
        <Form.Text className="text-muted">Flip the user interface for left-handed use.</Form.Text>
      </Form.Group>
      <Form.Group>
        <label htmlFor="ui-auto-hide-delay">Auto-hide UI</label>
        <Select<(typeof uiAutoHideDelayOptions)[number]>
          inputId="ui-auto-hide-delay"
          value={uiAutoHideDelayOptions.find((option) => option.value === uiAutoHideDelay) ?? null}
          onChange={(newValue: (typeof uiAutoHideDelayOptions)[number] | null) =>
            newValue && setTvConfig("uiAutoHideDelay", newValue.value)
          }
          options={uiAutoHideDelayOptions}
        />
        <Form.Text className="text-muted">
          Fade out the UI after this long without any interaction. Moving the mouse, or a touch anywhere, brings it
          back.
        </Form.Text>
      </Form.Group>
      <ActionButtonSettings />
    </>
  );
}
