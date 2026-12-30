import { useEffect, useMemo, useState } from "react";
import { useLatest } from "react-use";
import { useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";

/** How long markers stay shown after the timeline's used, in seconds, when the UI isn't set to auto-hide */
const DEFAULT_LINGER_SECONDS = 3;
/** The least time they stay, however soon the UI hides, so they can be seen once a finger's out of the way */
const LEAST_LINGER_SECONDS = 1;

/**
 * Whether a slide's timeline is being used other than with a mouse on the progress bar (which shows its markers while
 * it's hovered over): seeking at a speed, jumping, or a finger on the bar. Its markers are shown while it is, and for as
 * long after as the UI takes to auto-hide. `useUiAutoHide` brings the UI back for it too, by `globalState.timelineUse`.
 *
 * @see docs/video-player.md § "Showing markers while seeking"
 */
export function useTimelineUse(options: { mediaItemId: string; isCurrentVideo: boolean }) {
  const { isCurrentVideo } = options;
  const latest = useLatest(options);
  const [inUse, setInUse] = useState(false);

  const timelineUse = useMemo(() => {
    // Only the current slide's: leaving it ends its seek, which isn't a use of it
    let active = false;
    let seeking = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    function finish() {
      clearTimeout(timeout);
      seeking = false;
      setInUse(false);
      const { get, set } = useGlobalState.getState();
      if (get("timelineUse")?.mediaItemId === latest.current.mediaItemId) set("timelineUse", null);
    }

    function used() {
      if (!active) return;
      clearTimeout(timeout);
      setInUse(true);
      // A new object each time, so each use restarts the UI's auto-hide timer
      useGlobalState.getState().set("timelineUse", { mediaItemId: latest.current.mediaItemId, seeking });
      if (seeking) return;
      const autoHideDelay = useTvConfig.getState().get("uiAutoHideDelay");
      timeout = setTimeout(
        finish,
        (autoHideDelay < 0 ? DEFAULT_LINGER_SECONDS : Math.max(autoHideDelay, LEAST_LINGER_SECONDS)) * 1000,
      );
    }

    return {
      /** The video was jumped through */
      jumped: used,
      /** Seeking started or changed speed, or a finger was put on the progress bar (true), or it stopped (false) */
      setSeeking(isSeeking: boolean) {
        seeking = isSeeking;
        used();
      },
      activate() {
        active = true;
        return () => {
          active = false;
          finish();
        };
      },
    };
  }, []);

  useEffect(() => {
    if (isCurrentVideo) return timelineUse.activate();
  }, [isCurrentVideo, timelineUse]);

  return { ...timelineUse, inUse };
}
