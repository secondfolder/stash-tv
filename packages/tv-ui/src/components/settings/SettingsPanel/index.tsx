import React, { memo, useEffect, useId, useMemo } from "react";
import "./SettingsPanel.scss";
import { useTvConfig } from "../../../store/tvConfig";
import { useGlobalState } from "../../../store/globalState";
import { useMediaItems } from "../../../hooks/useMediaItems";
import { useMediaItemFilters } from "../../../hooks/useMediaItemFilters";
import SideDrawer from "../SideDrawer";
import { SettingsSectionPicker } from "../SettingsSectionPicker";
import { useSettingsSections } from "../sections";
import {
  ChannelFilterEditorBody,
  ChannelFilterEditorFooter,
  ChannelFilterEditorHeader,
  FILTER_EDITOR_COLUMN_WIDTH,
} from "../ChannelFilterEditor";
import { useShallow } from "zustand/react/shallow";

/**
 * The settings, in a drawer from the side of the screen, its open section chosen from the list its title expands.
 *
 * @see docs/settings-panel.md
 */
const SettingsPanel = memo(() => {
  const { mediaItemFiltersLoading, mediaItemFiltersError } = useMediaItemFilters()
  const setTvConfig = useTvConfig(state => state.set);
  const { set: setGlobalState, settingsSection, channelFilterEditor } = useGlobalState(useShallow(state => ({
    set: state.set,
    settingsSection: state.settingsSection,
    channelFilterEditor: state.channelFilterEditor,
  })));
  // How many columns the channel filter editor's fields are in, the drawer widening to fit them
  const [filterEditorLayout, setFilterEditorLayout] = React.useState({ columns: 1, scrollBarWidth: 0 });
  // Where, in the header, the channel filter editor puts its box finding a field
  const [filterEditorFindBar, setFilterEditorFindBar] = React.useState<HTMLDivElement | null>(null);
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

  const title = useMemo(() => <span ref={titleRef}>Settings</span>, []);

  // A channel's filter being edited takes the place of the sections
  if (channelFilterEditor) {
    const { channelId, isNew } = channelFilterEditor;
    return <SideDrawer
      title={title}
      closeDisabled={disableClose}
      className="SettingsPanel editing-channel-filter"
      // The feed previews the channel beside it (see docs/channels.md § "Previewing a channel being edited")
      besideFeed
      width={filterEditorLayout.columns * FILTER_EDITOR_COLUMN_WIDTH + filterEditorLayout.scrollBarWidth}
      header={<ChannelFilterEditorHeader channelId={channelId} isNew={isNew} findBarRef={setFilterEditorFindBar} />}
      footer={<ChannelFilterEditorFooter channelId={channelId} />}
      scrollKey={channelId}
    >
      <ChannelFilterEditorBody
        channelId={channelId}
        columns={filterEditorLayout.columns}
        findBarContainer={filterEditorFindBar}
        onLayoutChange={layout => setFilterEditorLayout(previous =>
          previous.columns === layout.columns && previous.scrollBarWidth === layout.scrollBarWidth ? previous : layout)}
      />
    </SideDrawer>
  }

  return <SideDrawer
    title={title}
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
