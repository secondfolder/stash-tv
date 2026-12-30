import "./SceneInfoFieldOptionsModal.css";
import React from "react";
import * as yup from "yup";
import { Form } from "react-bootstrap";
import { ConfigItemModal } from "../../../components/settings/ConfigItemModal";
import Switch from "../../../components/settings/Switch";
import { ChoiceButtons } from "../../../components/settings/ChoiceButtons";
import {
  sceneInfoFieldLabels,
  sceneInfoFieldOptionSchemas,
  type SceneInfoFieldOptions,
  type SceneInfoFieldWithOptions,
} from "./scene-info-config";
import type { OptionsSchema } from "./field-options";

/** Validates a field's options as they're edited, from its options' schema */
function validationSchema(schema: OptionsSchema) {
  return yup.object(
    Object.fromEntries(
      Object.entries(schema).map(([name, option]) => [
        name,
        option.type === "toggle"
          ? yup.boolean().required()
          : yup.string().oneOf(Object.keys(option.choices)).required(),
      ]),
    ),
  );
}

/**
 * The dialog for choosing how a field of the scene info panel is shown, opened with its pill's options button. Its
 * controls are the field's options' schema (see field-options.tsx): a switch for a toggle, a button group for a choice.
 */
export function SceneInfoFieldOptionsModal<F extends SceneInfoFieldWithOptions>({
  field,
  options,
  onClose,
  onSave,
}: {
  field: F;
  options: SceneInfoFieldOptions[F];
  onClose: () => void;
  onSave: (options: SceneInfoFieldOptions[F]) => void;
}) {
  const schema: OptionsSchema = sceneInfoFieldOptionSchemas[field];
  return (
    <ConfigItemModal<Record<string, unknown>>
      className="SceneInfoFieldOptionsModal"
      operation="edit"
      header={<span>{sceneInfoFieldLabels[field]} options</span>}
      initialValues={options}
      schema={validationSchema(schema)}
      onClose={onClose}
      onSave={(values) => onSave(values as SceneInfoFieldOptions[F])}
    >
      {(formik) =>
        Object.entries(schema)
          .filter(([, option]) => !option.shown || option.shown(formik.values))
          .map(([name, option]) => {
            const id = `scene-info-${field}-${name}`;
            const value = formik.values[name];
            return (
              <Form.Group key={name}>
                {option.type === "toggle" ? (
                  <Switch
                    id={id}
                    checked={Boolean(value)}
                    label={option.label}
                    onChange={(event) => formik.setFieldValue(name, event.target.checked)}
                  />
                ) : (
                  <>
                    <label id={`${id}-label`}>{option.label}</label>
                    {/* Styled like the editor's "Show…" buttons */}
                    <div>
                      <ChoiceButtons
                        choices={option.choices}
                        value={typeof value === "string" ? value : undefined}
                        onChange={(choice) => formik.setFieldValue(name, choice)}
                        labelledBy={`${id}-label`}
                      />
                    </div>
                  </>
                )}
                {option.description && <Form.Text className="text-muted">{option.description}</Form.Text>}
              </Form.Group>
            );
          })
      }
    </ConfigItemModal>
  );
}
