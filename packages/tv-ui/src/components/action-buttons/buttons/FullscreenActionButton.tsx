import React from "react"
import * as yup from "yup";
import { useTvConfig } from "../../../store/tvConfig";
import ActionButtonBase from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import { faExpand } from "@fortawesome/free-solid-svg-icons";
import ExpandOutlineIcon from '../../../assets/expand-outline.svg?react';
import type { ActionButtonDefinitionInput } from "./index";
import cx from "classnames";
import { useGlobalState } from "../../../store/globalState";
import { useShallow } from "zustand/react/shallow";

const id = "fullscreen";

export const buttonDefinition = {
  id,
  title: {
    active: "Close fullscreen",
    inactive: "Open fullscreen",
  },
  icon: {
    active: faExpand,
    inactive: ExpandOutlineIcon,
  },
  info: "Only shown in browsers that can go fullscreen (not on iPhones, for one).",
  components: {
    button: FullscreenActionButton,
  },
  configSchema: sharedActionButtonSchema.shape({
    buttonType: yup.string().oneOf([id]).required(),
  })
} as const satisfies ActionButtonDefinitionInput;

export function FullscreenActionButton() {
  const { fullscreen, set: setGlobalState } = useGlobalState(useShallow(state => ({
    fullscreen: state.fullscreen,
    set: state.set,
  })));
  if (!('exitFullscreen' in document)) return null

  return <ActionButtonBase
    state={fullscreen ? "active" : "inactive"}
    icon={buttonDefinition.icon}
    title={buttonDefinition.title}
    className={cx(buttonDefinition.id, "hide-on-ui-hide")}
    data-testid="MediaSlide--fullscreenButton"
    onClick={() => setGlobalState("fullscreen", (prev) => !prev)}
  />
}
