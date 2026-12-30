import React from "react";
import { getLogger } from "@logtape/logtape";
import { type ActionButtonConfig, getActionButtonDefinition } from "../../action-buttons/buttons";
import { ActionButtonIcon, ActionButtonTitle } from "../../action-buttons/ActionButtonBase";
import { ConfigItemModal } from "../ConfigItemModal";

const logger = getLogger(["stash-tv", "ActionButtonSettingsModal"]);

type Props = {
  initialActionButtonConfig: ActionButtonConfig;
  /** Whether the button is being added to the stack or is already in it */
  operation: "add" | "edit";
  onClose: () => void;
  onSave: (config: ActionButtonConfig) => void;
};

export const ActionButtonSettingsModal = ({
  initialActionButtonConfig: initialConfig,
  operation,
  onClose,
  onSave,
}: Props) => {
  const definition = getActionButtonDefinition(initialConfig.buttonType);
  const SettingsForm = definition.components.settings;
  if (!SettingsForm) {
    logger.warn("Action button definition has no settings component", { definition });
    return null;
  }

  return (
    <ConfigItemModal<ActionButtonConfig>
      className="ActionButtonSettingsModal"
      operation={operation}
      initialValues={initialConfig}
      schema={definition.configSchema}
      onClose={onClose}
      onSave={onSave}
      header={
        <>
          {/* As the button is now, not as it's being edited */}
          <ActionButtonIcon iconDefinition={definition.icon} state="inactive" size="small" config={initialConfig} />
          <span>
            {operation === "add" ? "Add" : "Edit"}{" "}
            <em>
              <ActionButtonTitle title={definition.title} state="inactive" config={initialConfig} />
            </em>{" "}
            Action Button
          </span>
        </>
      }
    >
      {(formik) => <SettingsForm formik={formik} />}
    </ConfigItemModal>
  );
};
