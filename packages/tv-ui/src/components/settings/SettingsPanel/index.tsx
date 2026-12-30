import React, { memo, useId, useRef } from "react";
import "./SettingsPanel.scss";
import { useTvConfig } from "../../../config/tvConfig";
import { useGlobalState } from "../../../base/globalState";
import { useMediaItems } from "../../../features/feed/useMediaItems";
import { useShownFilterStatus } from "../../../features/channels/useShownFilterLoading";
import SideDrawer from "../SideDrawer";
import { SettingsSectionPicker } from "../SettingsSectionPicker";
import { useSettingsSections } from "../sections";
import {
  ChannelFilterEditorBody,
  ChannelFilterEditorFooter,
  ChannelFilterEditorHeader,
} from "../../../features/channels/ChannelFilterEditor";
import { type DrawerLayout, drawerWidth } from "../SideDrawer/drawer-columns";
import {
  ItemListEditorBody,
  ItemListEditorFooter,
  ItemListEditorHeader,
} from "../../../features/channels/ItemListEditor";
import { useChannel } from "../../../features/channels/channel-lists";
import { useShallow } from "zustand/react/shallow";
import { useChannelsState } from "../../../features/channels/channelsState";

/** The panel's title. Tapping it five times, each within a second of the last, shows the developer options */
function SettingsTitle() {
  const setTvConfig = useTvConfig((state) => state.set);
  const tapsRef = useRef({ count: 0, lastAt: 0 });
  const handleClick = () => {
    const now = performance.now();
    const { count, lastAt } = tapsRef.current;
    tapsRef.current = { count: now - lastAt < 1000 ? count + 1 : 1, lastAt: now };
    if (tapsRef.current.count >= 5) setTvConfig("showDevOptions", true);
  };
  return <span onClick={handleClick}>Settings</span>;
}

/**
 * The settings, in a drawer from the side of the screen, its open section chosen from the list its title expands.
 *
 * @see docs/settings-panel.md
 */
const SettingsPanel = memo(() => {
  const { mediaItemFiltersLoading, mediaItemFiltersError } = useShownFilterStatus();
  const channelFilterEditor = useChannelsState((state) => state.channelFilterEditor);
  const { set: setGlobalState, settingsSection } = useGlobalState(
    useShallow((state) => ({
      set: state.set,
      settingsSection: state.settingsSection,
    })),
  );
  // How many columns the editor of a channel's filter or list is, the drawer widening to fit them
  const [editorLayout, setEditorLayout] = React.useState<DrawerLayout>({ columns: 1, scrollBarWidth: 0 });
  const onEditorLayoutChange = React.useCallback(
    (layout: DrawerLayout) =>
      setEditorLayout((previous) =>
        previous.columns === layout.columns && previous.scrollBarWidth === layout.scrollBarWidth ? previous : layout,
      ),
    [],
  );
  // Where, in the header, the channel filter editor puts its box finding a field
  const [filterEditorFindBar, setFilterEditorFindBar] = React.useState<HTMLDivElement | null>(null);
  const { positions: mediaItems, mediaItemsLoading, mediaItemsNeverLoaded, mediaItemsError } = useMediaItems();
  // A list of scenes or markers is edited as a list, not a filter
  const { channel: editedChannel } = useChannel(channelFilterEditor?.channelId);
  const editingList = editedChannel?.sources[0]?.type === "item-list";

  const sections = useSettingsSections();
  // The section chosen may not be listed, e.g. the game controller's once it's disconnected
  const activeSection = sections.some((section) => section.id === settingsSection) ? settingsSection : sections[0].id;
  const sectionTitleId = useId();

  // The settings can't be closed while there's nothing to go back to
  const noMediaItemsAvailable = !mediaItemFiltersLoading && !mediaItemsLoading && mediaItems.length === 0;
  const isFirstLoad = mediaItemsNeverLoaded && !mediaItemFiltersError && !mediaItemsError;
  let disableClose: boolean | "because loading" = false;
  if (!isFirstLoad && (mediaItemFiltersLoading || mediaItemsLoading)) {
    disableClose = "because loading";
  } else if (!isFirstLoad && noMediaItemsAvailable) {
    disableClose = true;
  } else if (mediaItemsError || mediaItemFiltersError) {
    disableClose = true;
  }

  // Only the open section is rendered
  const Section = sections.find((section) => section.id === activeSection)!.Component;

  const title = <SettingsTitle />;

  // A channel being edited takes the place of the sections: a list of scenes or markers in the list editor
  if (channelFilterEditor && editingList) {
    const { channelId } = channelFilterEditor;
    return (
      <SideDrawer
        title={title}
        closeDisabled={disableClose}
        className="SettingsPanel editing-item-list"
        // The feed previews the list beside it (see docs/channels.md § "Previewing a channel being edited")
        besideFeed
        width={drawerWidth(editorLayout)}
        header={<ItemListEditorHeader channelId={channelId} />}
        footer={<ItemListEditorFooter channelId={channelId} />}
        scrollKey={channelId}
      >
        <ItemListEditorBody
          channelId={channelId}
          columns={editorLayout.columns}
          onLayoutChange={onEditorLayoutChange}
        />
      </SideDrawer>
    );
  }

  // Otherwise its filter, in the filter editor
  if (channelFilterEditor) {
    const { channelId, isNew, part } = channelFilterEditor;
    return (
      <SideDrawer
        title={title}
        closeDisabled={disableClose}
        className="SettingsPanel editing-channel-filter"
        // The feed previews the channel beside it (see docs/channels.md § "Previewing a channel being edited")
        besideFeed
        width={drawerWidth(editorLayout)}
        header={
          <ChannelFilterEditorHeader
            channelId={channelId}
            part={part}
            isNew={isNew}
            findBarRef={setFilterEditorFindBar}
          />
        }
        footer={<ChannelFilterEditorFooter channelId={channelId} part={part} />}
        scrollKey={`${channelId}:${part ?? "filter"}`}
      >
        <ChannelFilterEditorBody
          channelId={channelId}
          part={part}
          columns={editorLayout.columns}
          findBarContainer={filterEditorFindBar}
          onLayoutChange={onEditorLayoutChange}
        />
      </SideDrawer>
    );
  }

  return (
    <SideDrawer
      title={title}
      closeDisabled={disableClose}
      className="SettingsPanel"
      header={
        <SettingsSectionPicker
          sections={sections}
          activeSection={activeSection}
          onSelect={(section) => setGlobalState("settingsSection", section)}
          titleId={sectionTitleId}
        />
      }
      scrollKey={activeSection}
    >
      <section className="settings-section" key={activeSection} aria-labelledby={sectionTitleId}>
        <Section />
      </section>
    </SideDrawer>
  );
});

SettingsPanel.displayName = "SettingsPanel";
export default SettingsPanel;
