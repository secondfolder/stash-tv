import React, { memo, useEffect } from "react";
import "./Feed.scss";
import VideoScroller from "../../components/VideoScroller";
import FeedOverview from "../../features/feed/FeedOverview";
import { useTvConfig } from "../../config/tvConfig";
import SettingsPanel from "../../components/settings/SettingsPanel";
import { useFeedLoading, useMediaItems } from "../../features/feed/useMediaItems";
import { LoadingIndicator } from "stash-ui/wrappers/components/shared/LoadingIndicator";
import { useAllChannels } from "../../features/channels/channel-lists";
import { setActiveChannel, useShownChannel, useShownFilter } from "../../features/channels/shown-filter";
import { useChannelLabel } from "../../features/channels/useSavedFilters";
import { useShownFilterLoading, useShownFilterStatus } from "../../features/channels/useShownFilterLoading";
import { useTrackPreviewLengths } from "../../shared/hooks/usePreviewLengths";
import GuideOverlay from "../../components/GuideOverlay";
import { SearchPalette } from "../../components/SearchPalette";
import { ErrorMessage } from "stash-ui/dist/src/components/Shared/ErrorMessage";
import cx from "classnames";
import { SettingsActionButton } from "../../features/action-buttons/buttons/SettingsActionButton";
import { useGlobalState } from "../../base/globalState";
import { useGuideKey } from "../../hooks/useGuideKey";
import { useChannelShortcuts } from "../../features/channels/useChannelStepping";
import { useHeldKeyTracking, useSyncRatingSystem } from "../../features/input/useKeyboardShortcuts";
import { useUiAutoHide } from "../../hooks/useUiAutoHide";
import { useOrientationLimitFeedback } from "../../features/channels/useOrientationLimitFeedback";
import { useChannelPreviewFeedback } from "../../features/channels/useChannelPreviewFeedback";
import { useShallow } from "zustand/react/shallow";

interface FeedPageProps {
  className?: string;
}

const FeedPage: React.FC<FeedPageProps> = memo(({ className }) => {
  const {
    showDebuggingInfo,
    showGuideOverlay,
    scenePreviewOnly,
    markerPreviewOnly,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      showDebuggingInfo: state.showDebuggingInfo,
      showGuideOverlay: state.showGuideOverlay,
      scenePreviewOnly: state.scenePreviewOnly,
      markerPreviewOnly: state.markerPreviewOnly,
      set: state.set,
    })),
  );
  const { showSettings, set: setGlobalState } = useGlobalState(
    useShallow((state) => ({
      showSettings: state.showSettings,
      set: state.set,
    })),
  );
  // Here as the feed page is always mounted, so what the shown channel's filter finds is always loaded
  useShownFilterLoading();
  const { mediaItemFiltersLoading, mediaItemFiltersError } = useShownFilterStatus();
  const filter = useShownFilter();
  const aboutToLoad = useFeedLoading(filter);
  const { positions, mediaItemsLoading: feedLoading, mediaItemsNeverLoaded, mediaItemsError } = useMediaItems();
  const mediaItemsLoading = feedLoading || aboutToLoad;
  useTrackPreviewLengths(filter?.entityType === "scene" ? scenePreviewOnly : !!filter && markerPreviewOnly);

  const channels = useAllChannels();
  const channelLabel = useChannelLabel();
  const { channelId: shownChannelId } = useShownChannel();

  const loadedButNoScenes = !mediaItemsNeverLoaded && !mediaItemsLoading && positions.length === 0;

  // Show settings tab if we've finished loading scenes but have no scenes to show
  if (loadedButNoScenes && !showSettings) {
    setGlobalState("showSettings", true);
  }

  useEffect(() => {
    if (!showGuideOverlay) return;
    setGlobalState("showSettings", false);
  }, [showGuideOverlay]);

  /* --------------------------- Keyboard shortcuts --------------------------- */
  useGuideKey();
  useChannelShortcuts();
  useSyncRatingSystem();
  useHeldKeyTracking();

  /* ------------------------------ UI auto-hide ------------------------------ */
  useUiAutoHide();

  /* --------------------------- Orientation limit ---------------------------- */
  useOrientationLimitFeedback();

  /* ---------------------------- Channel preview ----------------------------- */
  useChannelPreviewFeedback();

  /* -------------------------------- component ------------------------------- */

  const statusInfo = () => {
    if (mediaItemFiltersLoading || (!filter && !mediaItemFiltersError))
      return <LoadingIndicator message="Loading media filters..." />;
    if (mediaItemsLoading) return <LoadingIndicator message="Loading filters..." />;
    if (mediaItemFiltersError || mediaItemsError) {
      const error = mediaItemFiltersError || mediaItemsError;
      const message = String(typeof error === "object" && error && "message" in error ? error.message : error);
      console.error("Error loading media items:", message);
      return <ErrorMessage error={message} />;
    }
    const message = filter
      ? `No media found for ${filter.entityType} filter ${filter.name}.`
      : "No media filter selected or loaded.";
    console.error("Error:", message);
    console.info({
      mediaItemFilters: {
        loading: mediaItemFiltersLoading,
        error: mediaItemFiltersError,
        lastLoaded: filter,
      },
      mediaItems: {
        loading: mediaItemsLoading,
        neverLoaded: mediaItemsNeverLoaded,
        count: positions.length,
        error: mediaItemsError,
      },
    });
    return <ErrorMessage error={message} />;
  };

  return (
    <main data-testid="FeedPage" className={cx("FeedPage", className)}>
      {positions.length === 0 ? (
        <>
          <div className="status-info">
            {statusInfo()}
            {showDebuggingInfo.includes("onscreen-info") && (
              <pre>
                {JSON.stringify(
                  {
                    mediaItemFilters: {
                      loading: mediaItemFiltersLoading,
                      error: mediaItemFiltersError,
                      lastLoaded: filter?.name || filter,
                    },
                    mediaItems: {
                      loading: mediaItemsLoading,
                      neverLoaded: mediaItemsNeverLoaded,
                      count: positions.length,
                      error: mediaItemsError,
                    },
                    showSettings,
                  },
                  null,
                  2,
                )}
              </pre>
            )}
          </div>
          <SettingsActionButton />
        </>
      ) : (
        <>
          <VideoScroller />
          <FeedOverview
            channels={channels.map((channel) => ({ id: channel.id, name: channelLabel(channel) }))}
            shownChannelId={shownChannelId}
            onChooseChannel={setActiveChannel}
          />
        </>
      )}
      <SettingsPanel />
      {showGuideOverlay && <GuideOverlay onClose={() => setTvConfig("showGuideOverlay", false)} />}
      <SearchPalette />
    </main>
  );
});

FeedPage.displayName = "FeedPage";

export default FeedPage;
