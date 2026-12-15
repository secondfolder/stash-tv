import React, { memo, useEffect, useRef } from "react";
import "./Feed.scss";
import VideoScroller from "../../components/VideoScroller";
import FeedOverview from "../../components/FeedOverview";
import { useTvConfig } from "../../store/tvConfig";
import SettingsPanel from "../../components/settings/SettingsPanel";
import { useMediaItems } from "../../hooks/useMediaItems";
import { LoadingIndicator } from "stash-ui/wrappers/components/shared/LoadingIndicator";
import { useMediaItemFilterLoading, useMediaItemFilters } from "../../hooks/useMediaItemFilters";
import GuideOverlay from "../../components/GuideOverlay";
import { KeyboardShortcutsInfo } from "../../components/settings/KeyboardShortcutsInfo";
import { SearchPalette } from "../../components/SearchPalette";
import { ErrorMessage } from "stash-ui/dist/src/components/Shared/ErrorMessage";
import cx from "classnames";
import { SettingsActionButton } from "../../components/action-buttons/buttons/SettingsActionButton";
import { useGlobalState } from "../../store/globalState";
import { useShortcutListKey } from "../../hooks/useShortcutListKey";
import { useChannelShortcuts } from "../../hooks/useChannelStepping";
import { useHeldKeyTracking, useSyncRatingSystem } from "../../hooks/useKeyboardShortcuts";
import { useUiAutoHide } from "../../hooks/useUiAutoHide";
import { useOrientationLimitFeedback } from "../../hooks/useOrientationLimitFeedback";
import { useChannelPreviewFeedback } from "../../hooks/useChannelPreviewFeedback";
import { useShallow } from "zustand/react/shallow";

interface FeedPageProps {
  className?: string;
}

const FeedPage: React.FC<FeedPageProps> = memo(({className}) => {
  const { showDebuggingInfo, showGuideOverlay, set: setTvConfig } = useTvConfig(useShallow(state => ({
    showDebuggingInfo: state.showDebuggingInfo,
    showGuideOverlay: state.showGuideOverlay,
    set: state.set,
  })));
  const { showSettings, fullscreen, keyboardShortcutsOpen, set: setGlobalState } = useGlobalState(useShallow(state => ({
    showSettings: state.showSettings,
    fullscreen: state.fullscreen,
    keyboardShortcutsOpen: state.keyboardShortcutsOpen,
    set: state.set,
  })))
  // Here as the feed page is always mounted, so the active channel's filter is always loaded
  useMediaItemFilterLoading()
  const {
    currentMediaItemFilter,
    mediaItemFiltersLoading,
    lastLoadedCurrentMediaItemFilter,
    mediaItemFiltersError
  } = useMediaItemFilters()
  const {
    positions,
    mediaItemsLoading,
    mediaItemsNeverLoaded,
    mediaItemsError,
    waitingForMediaItemsFilter
  } = useMediaItems()

  const loadedButNoScenes = !mediaItemsNeverLoaded && !mediaItemsLoading && positions.length === 0

  // Show settings tab if we've finished loading scenes but have no scenes to show
  if (loadedButNoScenes && !showSettings) {
    setGlobalState("showSettings", true);
  }

    useEffect(() => {
      if (!showGuideOverlay) return;
      setGlobalState("showSettings", false);
    }, [showGuideOverlay]);

  /* ------------------------------- Fullscreen ------------------------------- */
  const initialLoad = useRef(true);
  useEffect(() => {
    if (initialLoad.current) {
      initialLoad.current = false;
      return;
    }
    if (fullscreen) {
      document.scrollingElement?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }, [fullscreen]);

  /* --------------------------- Keyboard shortcuts --------------------------- */
  useShortcutListKey();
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
    if (mediaItemFiltersLoading || (waitingForMediaItemsFilter && !mediaItemFiltersError)) return <LoadingIndicator message="Loading media filters..." />
    if (mediaItemsLoading) return <LoadingIndicator message="Loading filters..." />
    if (mediaItemFiltersError || mediaItemsError) {
      const error = mediaItemFiltersError || mediaItemsError
      const message = String(typeof error === "object" && error && 'message' in error ? error.message : error)
      console.error("Error loading media items:", message);
      return (
        <ErrorMessage error={message} />
      );
    }
    const message = currentMediaItemFilter
      ? `No media found for ${currentMediaItemFilter.entityType} filter ${currentMediaItemFilter.savedFilter?.name}.`
      : "No media filter selected or loaded.";
    console.error("Error:", message);
    console.info({
      mediaItemFilters: {
        loading: mediaItemFiltersLoading,
        error: mediaItemFiltersError,
        current: currentMediaItemFilter,
        lastLoaded: lastLoadedCurrentMediaItemFilter,
      },
      mediaItems: {
        waitingForFilters: waitingForMediaItemsFilter,
        loading: mediaItemsLoading,
        neverLoaded: mediaItemsNeverLoaded,
        count: positions.length,
        error: mediaItemsError,
      },
    })
    return <ErrorMessage error={message} />;
  }

  return (
  <main data-testid="FeedPage" className={cx("FeedPage", className)}>
    {positions.length === 0
      ? <>
        <div className="status-info">
          {statusInfo()}
          {showDebuggingInfo.includes("onscreen-info") && <pre>
            {JSON.stringify({
              mediaItemFilters: {
                loading: mediaItemFiltersLoading,
                error: mediaItemFiltersError,
                current: currentMediaItemFilter?.savedFilter?.name || currentMediaItemFilter,
                lastLoaded: lastLoadedCurrentMediaItemFilter?.savedFilter?.name || lastLoadedCurrentMediaItemFilter,
              },
              mediaItems: {
                waitingForFilters: waitingForMediaItemsFilter,
                loading: mediaItemsLoading,
                neverLoaded: mediaItemsNeverLoaded,
                count: positions.length,
                error: mediaItemsError,
              },
              showSettings,
            }, null, 2)}
          </pre>}
        </div>
        <SettingsActionButton />
      </>
      : <>
        <VideoScroller />
        <FeedOverview />
      </>}
    <SettingsPanel />
    {showGuideOverlay && <GuideOverlay onClose={() => setTvConfig("showGuideOverlay", false)} />}
    <KeyboardShortcutsInfo
      show={keyboardShortcutsOpen}
      onHide={() => setGlobalState("keyboardShortcutsOpen", false)}
    />
    <SearchPalette />
  </main>
  );
});

FeedPage.displayName = "FeedPage";

export default FeedPage;
