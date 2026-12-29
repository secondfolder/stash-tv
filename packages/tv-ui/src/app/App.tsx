import React, { useEffect, useMemo } from "react";
import FeedPage from "../pages/Feed";
import { useTvConfig } from "../store/tvConfig";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {ConfigurationProvider} from "stash-ui/dist/src/hooks/Config";
import useScript from "stash-ui/dist/src/hooks/useScript";
import { ToastProvider } from "stash-ui/dist/src/hooks/Toast";
import { ErrorMessage } from "stash-ui/dist/src/components/Shared/ErrorMessage";
import { LoadingIndicator } from "stash-ui/wrappers/components/shared/LoadingIndicator";
import { FormattedMessage } from "react-intl";
import { useGuideFrame } from "../components/GuideOverlay/guide-frame";
import { useViewportRotate } from "../hooks/useViewportRotate";
import { useBrowserZoomResetOnViewportChange } from "../hooks/useBrowserZoomResetOnViewportChange";
import { ErrorBoundary } from "stash-ui/dist/src/components/ErrorBoundary";
import { AppIntlProvider } from "./AppIntlProvider";
import {setupLogging} from "../helpers/logging";
import FeedbackOverlay from "../components/FeedbackOverlay";
import NewVersionNotice from "../components/NewVersionNotice";
import { useDevConsoleHelpers } from "../hooks/useDevConsoleHelpers";
import { useGlobalState } from "../store/globalState";
import { useGamepad } from "../hooks/useGamepad";
import { useFakeGamepad } from "../hooks/useFakeGamepad";
import { useShallow } from "zustand/react/shallow";

await setupLogging()

const CAST_API_URL = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";

const App = () => {
  const { viewportRotation, showGuideOverlay, logLevel, loggersToShow, loggersToHide } = useTvConfig(useShallow(state => ({
    viewportRotation: state.viewportRotation,
    showGuideOverlay: state.showGuideOverlay,
    logLevel: state.logLevel,
    loggersToShow: state.loggersToShow,
    loggersToHide: state.loggersToHide,
  })))
  const tvConfigLoaded = useGlobalState(state => state.tvConfigLoaded)
  const guideClosing = useGlobalState(state => state.guideClosing)
  useEffect(() => {
    setupLogging({logLevel, logCategoriesToShow: loggersToShow, logCategoriesToHide: loggersToHide});
  }, [logLevel, loggersToShow, loggersToHide]);

  const stashConfig = GQL.useConfigurationQuery();

  const loadedStashConfig = stashConfig.data?.configuration;
  // Kept the same between renders, as Stash's ScenePlayer redraws a scene's markers whenever `ui` is a new object
  const modifiedStashConfig = useMemo(() => loadedStashConfig && {
    ...loadedStashConfig,
    interface: {
      ...loadedStashConfig.interface,
      // Stash TV has it's own autoplay setting so we don't want to have that overridden by Stash settings
      autostartVideo: false,
    },
    ui: {
      ...loadedStashConfig.ui,
      // Every slide's ScenePlayer would load the Cast API again, replacing the one a Chromecast is connected with, so
      // it's loaded once below instead
      enableChromecast: false,
    },
  }, [loadedStashConfig]);
  // Unless it's been turned off, as Stash does
  useScript(CAST_API_URL, !!loadedStashConfig && loadedStashConfig.ui?.enableChromecast !== false);

  useViewportRotate(viewportRotation, useGuideFrame(viewportRotation, tvConfigLoaded && !!showGuideOverlay, guideClosing));
  useBrowserZoomResetOnViewportChange();

  const language = stashConfig.data?.configuration?.interface?.language ?? undefined;

  useDevConsoleHelpers()
  useFakeGamepad()
  useGamepad()

  if (!tvConfigLoaded) return null

  return (
    <AppIntlProvider locale={language}>
      <ErrorBoundary>
        {/* Stash's components (e.g. its marker form) report what they've done, and errors, with toasts */}
        <ToastProvider>
          <FeedbackOverlay />
          <NewVersionNotice />
          {modifiedStashConfig ? (
            <ConfigurationProvider configuration={modifiedStashConfig}>
              <FeedPage />
            </ConfigurationProvider>
          ) : stashConfig.error ? (
            // Stash's components need its configuration, so as in Stash's own app there's no feed without it
            <ErrorMessage
              message={<FormattedMessage id="errors.loading_type" values={{ type: "configuration" }} />}
              error={stashConfig.error.message}
            />
          ) : (
            <LoadingIndicator />
          )}
        </ToastProvider>
      </ErrorBoundary>
    </AppIntlProvider>
  );
};

export default App;
