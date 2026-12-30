import { type GuideScreenId, useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";

/** Opens the guide at one of its pages, or goes to it if it's open already */
export function openGuide(page: GuideScreenId = "watching") {
  useGlobalState.getState().set("guidePageToOpen", page);
  useTvConfig.getState().set("showGuideOverlay", true);
}
