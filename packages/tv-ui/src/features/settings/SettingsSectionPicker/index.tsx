import React from "react";
import { useGlobalState } from "../../../base/globalState";
import TitlePicker from "../../../shared/components/TitlePicker";
import type { SettingsSection } from "../sections";
import "./SettingsSectionPicker.scss";

/**
 * The settings panel's header: the open section's title, which expands a list of every section over the settings to
 * choose another.
 *
 * @see docs/settings-panel.md
 */
export function SettingsSectionPicker({
  sections,
  activeSection,
  onSelect,
  titleId,
}: {
  sections: readonly { id: SettingsSection; title: string }[];
  activeSection: SettingsSection;
  onSelect: (section: SettingsSection) => void;
  /** For the open section's title, which names the section shown */
  titleId: string;
}) {
  // Collapsed again when the panel closes
  const showSettings = useGlobalState((state) => state.showSettings);
  return (
    <TitlePicker
      className="SettingsSectionPicker"
      // The size the section titles were
      toggleClassName="h3"
      items={sections}
      activeId={activeSection}
      onSelect={onSelect}
      titleId={titleId}
      toggleLabel="Choose a section"
      listLabel="Settings sections"
      collapseKey={showSettings}
    />
  );
}
