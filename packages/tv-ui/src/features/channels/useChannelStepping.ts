import { useCallback, useEffect, useRef } from "react";
import { useAllChannels } from "./channel-lists";
import { setActiveChannel, useActiveChannel } from "./shown-filter";
import { useChannelLabel } from "./useSavedFilters";
import { useFeedback } from "../../shared/components/FeedbackOverlay";
import { getNextOption } from "../../shared/helpers";
import { onShortcut } from "../input/shortcut-actions/input";

/**
 * Switch the feed to the next channel (or with a `step` of -1, the previous one), wrapping around, and say which in the
 * feedback overlay. Shared by tapping the change channel button and the next/previous channel shortcuts. Does nothing
 * while there's only one channel, as there's nothing to change to.
 *
 * @see docs/channels.md § "Active channel"
 */
export function useChannelStepping() {
  // The saved channels then the temporary ones, as they're listed
  const channels = useAllChannels();
  const activeChannel = useActiveChannel();
  const channelLabel = useChannelLabel();
  const setFeedback = useFeedback((state) => state.setFeedback);

  return useCallback(
    (step: 1 | -1 = 1) => {
      if (channels.length <= 1) return;
      // With no active channel (none have been set up) this starts at the first one (or the last)
      const channel = getNextOption(
        channels.map((channel) => ({ value: channel.id, channel })),
        activeChannel?.id ?? "",
        step,
      )?.channel;
      if (!channel) return;
      setActiveChannel(channel.id);
      setFeedback(channelLabel(channel), { displayDuration: 3000 });
    },
    [channels, activeChannel, channelLabel, setFeedback],
  );
}

/**
 * Switch channel on the next/previous channel shortcuts (⌘↓/⌘↑ on a Mac, Alt+↓/Alt+↑ elsewhere, by default).
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 */
export function useChannelShortcuts() {
  const stepChannel = useChannelStepping();
  const stepChannelRef = useRef(stepChannel);
  stepChannelRef.current = stepChannel;

  // Captured, so the video player never takes the arrow keys
  useEffect(
    () =>
      onShortcut(
        "press",
        (trigger) => {
          const action = trigger.match(["next-channel", "previous-channel"]);
          if (!action) return;
          // Stops ⌘↓ scrolling the page to its end
          trigger.handled();
          // Each switch reloads the feed, so holding the keys down doesn't race through the channels
          if (trigger.repeat) return;
          stepChannelRef.current(action === "next-channel" ? 1 : -1);
        },
        { capture: true },
      ),
    [],
  );
}
