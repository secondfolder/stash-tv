import * as yup from "yup";
import type { ActionButtonConfig, AnyActionButtonDefinition } from "./buttons";
import type { ActionButtonStackConfig } from "./ActionButtonStack";
import { generateConfigId } from "../../base/config-ids";

export const sharedActionButtonSchema = yup.object({
  id: yup.string().required(),
  type: yup.string().oneOf(["button"]).required(),
  pinned: yup.boolean().required(),
});

type SharedActionButtonConfig = yup.InferType<typeof sharedActionButtonSchema>;

/** The part of a button's config that's its own: what its settings form changes */
export type ActionButtonOptions<Config> = Omit<Config, keyof SharedActionButtonConfig | "buttonType">;

/** Every button in the stack, those in folders too */
export function buttonsInStack(stackConfig: ActionButtonStackConfig[]): ActionButtonConfig[] {
  return stackConfig.flatMap((config) => (config.type === "folder" ? config.contents : [config]));
}

/** The config of a button newly added to a stack with the given config */
export function createNewActionButtonConfig(
  definition: AnyActionButtonDefinition,
  stackConfig: ActionButtonStackConfig[],
): ActionButtonConfig {
  const alreadyInStack = buttonsInStack(stackConfig).some((button) => button.buttonType === definition.id);
  const config = {
    id: generateConfigId(),
    type: "button",
    pinned: false,
    buttonType: definition.id,
    ...definition.newButtonOptions?.({ alreadyInStack }),
  };
  // Each definition's options are checked against its own schema, but not its id with them
  return config as ActionButtonConfig;
}
