import { useEffect } from "react";
import { usePrevious } from "react-use";
import { useTvConfig } from "../../config/tvConfig";
import { useFeedback } from "../../shared/components/FeedbackOverlay";
import { useCurrentChannelEntityType, useLimitOrientation } from "./shown-filter";

/**
 * With "Only Show Scenes Matching Orientation" on, say in the feedback overlay which scenes are shown when resizing
 * the window changes the orientation they're limited to, as the feed then changes with no other sign of why.
 * @see docs/channels.md § "Limiting scenes to the window's orientation"
 */
export function useOrientationLimitFeedback() {
  const onlyShowMatchingOrientation = useTvConfig((state) => state.onlyShowMatchingOrientation);
  const limitOrientation = useLimitOrientation();
  const setFeedback = useFeedback((state) => state.setFeedback);
  const previousLimitOrientation = usePrevious(limitOrientation);
  const previousOnlyShowMatchingOrientation = usePrevious(onlyShowMatchingOrientation);
  // Only scenes have an orientation: a channel of markers isn't limited
  const showingScenes = useCurrentChannelEntityType() === "scene";

  // biome-ignore lint/correctness/useExhaustiveDependencies: said only as the limit itself changes
  useEffect(() => {
    // Turning the setting on or off isn't a resize, and the change is shown where it was made
    if (!onlyShowMatchingOrientation || !previousOnlyShowMatchingOrientation) return;
    if (limitOrientation === previousLimitOrientation || !showingScenes) return;
    setFeedback(limitOrientation ? `Showing ${limitOrientation} scenes` : "Showing scenes of any orientation", {
      displayDuration: 3000,
    });
  }, [limitOrientation]);
}
