import { useEffect } from "react";
import { useFeedback } from "../../shared/components/FeedbackOverlay";
import { getChannelName } from "./channel-config";
import { useGlobalState } from "../../base/globalState";
import { useShownChannel } from "./shown-filter";
import { useSavedFilters } from "./useSavedFilters";
import { useShallow } from "zustand/react/shallow";
import { useChannelsState } from "./channelsState";

/**
 * While a channel's filter is open in the settings' editor, say the feed's previewing it, for as long as the settings
 * are open. Put back if other feedback (e.g. the volume) takes its place. Only while the feed's beside the drawer: with
 * no room for that (a phone), the drawer covers the feed, and the notice with it.
 *
 * @see docs/channels.md § "Previewing a channel being edited"
 */
export function useChannelPreviewFeedback() {
  const channelFilterEditor = useChannelsState((state) => state.channelFilterEditor);
  const { showSettings, feedBesideDrawer } = useGlobalState(
    useShallow((state) => ({
      showSettings: state.showSettings,
      feedBesideDrawer: state.feedBesideDrawer,
    })),
  );
  const { channel: shownChannel, source: shownSource } = useShownChannel();
  const { availableSavedFilters, availableSavedFiltersLoading } = useSavedFilters();
  const editing =
    showSettings && feedBesideDrawer && !!channelFilterEditor && shownChannel?.id === channelFilterEditor.channelId;
  // By the name it has in the editor, which may not be saved yet
  const name =
    editing && shownChannel && shownSource
      ? getChannelName({ ...shownChannel, sources: [shownSource] }, availableSavedFilters, availableSavedFiltersLoading)
          .name
      : undefined;
  const message = name === undefined ? undefined : `Previewing “${name}”`;
  const feedbackCleared = useFeedback((state) => !state.contents);

  // biome-ignore lint/correctness/useExhaustiveDependencies: other feedback clearing is what puts it back
  useEffect(() => {
    if (!message) return;
    const { contents, setFeedback } = useFeedback.getState();
    if (contents && contents !== message) return; // Other feedback's showing: put back once it's gone
    setFeedback(message, { hold: true });
  }, [message, feedbackCleared]);

  // Gone with the editor (or the settings)
  useEffect(() => {
    if (!message) return;
    return () => {
      const { contents, setFeedback } = useFeedback.getState();
      if (contents === message) setFeedback(null);
    };
  }, [message]);
}
