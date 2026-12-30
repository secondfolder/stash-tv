import { useGlobalState } from "../base/globalState";
import { useCurrentOpenPopover } from "../shared/components/PopoverPanel";

function setSceneInfoOpen(open: boolean) {
  // Opening the panel closes any side panel (each slide's open folder closes itself, see ActionButtonStack)
  if (open) useCurrentOpenPopover.setState(null);
  useGlobalState.getState().set("sceneInfoOpen", open);
}

/** Whether the scene info panel's open, and opening or closing it */
export function useSceneInfoOpen() {
  const sceneInfoOpen = useGlobalState((state) => state.sceneInfoOpen);
  return { sceneInfoOpen, setSceneInfoOpen };
}
