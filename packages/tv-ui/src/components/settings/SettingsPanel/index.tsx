import React, { memo, useEffect, useId, useMemo } from "react";
import "./SettingsPanel.scss";
import { useTvConfig } from "../../../store/tvConfig";
import { useGlobalState } from "../../../store/globalState";
import { useMediaItems } from "../../../hooks/useMediaItems";
import { useMediaItemFilters } from "../../../hooks/useMediaItemFilters";
import SideDrawer from "../SideDrawer";
import { SettingsSectionPicker } from "../SettingsSectionPicker";
import { useSettingsSections } from "../sections";

/**
 * The settings, in a drawer from the side of the screen, its open section chosen from the list its title expands.
 *
 * @see docs/settings-panel.md
 */
const SettingsPanel = memo(() => {
  const { mediaItemFiltersLoading, mediaItemFiltersError } = useMediaItemFilters()
  const { set: setTvConfig } = useTvConfig();
  const { set: setGlobalState, settingsSection } = useGlobalState();
  const { positions: mediaItems, mediaItemsLoading, mediaItemsNeverLoaded, mediaItemsError } = useMediaItems()

  const sections = useSettingsSections();
  // The section chosen may not be listed, e.g. the game controller's once it's disconnected
  const activeSection = sections.some(section => section.id === settingsSection) ? settingsSection : sections[0].id;
  const sectionTitleId = useId();

  // Tapping the title five times shows the developer options
  const titleRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!titleRef.current) return;
    let clearClickCountTimer: NodeJS.Timeout | undefined;
    let clickCount = 0
    const handlePointerUp = () => {
      clickCount += 1;
      if (clickCount > 4) {
        setTvConfig("showDevOptions", true);
      }
      clearTimeout(clearClickCountTimer);
      clearClickCountTimer = setTimeout(() => {
        clickCount = 0;
      }, 1000);
    };
    titleRef.current.addEventListener("pointerup", handlePointerUp)
    return () => {
      titleRef.current?.removeEventListener("pointerup", handlePointerUp)
    }
  }, [titleRef])

  // The settings can't be closed while there's nothing to go back to
  const noMediaItemsAvailable = !mediaItemFiltersLoading && !mediaItemsLoading && mediaItems.length === 0
  const isFirstLoad = mediaItemsNeverLoaded && !mediaItemFiltersError && !mediaItemsError
  let disableClose: boolean | "because loading" = false;
  if (!isFirstLoad && (mediaItemFiltersLoading || mediaItemsLoading)) {
    disableClose = "because loading";
  } else if (!isFirstLoad && noMediaItemsAvailable) {
    disableClose = true;
  } else if (mediaItemsError || mediaItemFiltersError) {
    disableClose = true;
  }

  // Only the open section is rendered
  const Section = sections.find(section => section.id === activeSection)!.Component;

  return <SideDrawer
    title={useMemo(() => <span ref={titleRef}>Settings</span>, [])}
    closeDisabled={disableClose}
    className="SettingsPanel"
    header={<SettingsSectionPicker
      sections={sections}
      activeSection={activeSection}
      onSelect={section => setGlobalState("settingsSection", section)}
      titleId={sectionTitleId}
    />}
    scrollKey={activeSection}
  >
    <section className="settings-section" key={activeSection} aria-labelledby={sectionTitleId}>
      <Section />
    </section>
  </SideDrawer>
});

SettingsPanel.displayName = "SettingsPanel";
export default SettingsPanel;
