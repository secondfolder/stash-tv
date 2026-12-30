import { type GuideScreenId, useGlobalState } from "../store/globalState";
import { useTvConfig } from "../store/tvConfig";

/** Opens the guide at one of its pages, or goes to it if it's open already */
export function openGuide(page: GuideScreenId = "watching") {
  useGlobalState.getState().set("guidePageToOpen", page);
  useTvConfig.getState().set("showGuideOverlay", true);
}
