import type React from "react";
import { useTvConfig } from "../../../config/tvConfig";
import type { SettingsSection } from "../../../base/globalState";
import { useGamepadStatus } from "../../../features/input/useGamepadStatus";
import { ChannelSettings } from "../../../features/channels/ChannelSettings";
import { MediaPlayerSettings } from "../../../features/playback/MediaPlayerSettings";
import { UiSettings } from "./UiSettings";
import { KeyboardShortcutSettings } from "../../../features/input/KeyboardShortcutSettings";
import { GamepadSettings } from "../../../features/input/GamepadSettings";
import { HelpSettings } from "./HelpSettings";
import { DeveloperSettings } from "./DeveloperSettings";

/**
 * The settings panel's sections, in the order of its tabs. Adding a section is adding it here.
 *
 * @see docs/settings-panel.md
 */
export const SETTINGS_SECTIONS = [
  { id: "channels", title: "Channels", Component: ChannelSettings },
  { id: "media-player", title: "Media Player", Component: MediaPlayerSettings },
  { id: "ui", title: "UI", Component: UiSettings },
  { id: "keyboard-shortcuts", title: "Keyboard Shortcuts", Component: KeyboardShortcutSettings },
  { id: "gamepad", title: "Game Controller", Component: GamepadSettings },
  { id: "help", title: "Help / Info", Component: HelpSettings },
  { id: "developer-options", title: "Developer Options", Component: DeveloperSettings },
] as const satisfies readonly { id: SettingsSection; title: string; Component: React.ComponentType }[];

// Fails to compile if a section in the SettingsSection type isn't listed
const everySectionListed: Exclude<SettingsSection, (typeof SETTINGS_SECTIONS)[number]["id"]> extends never
  ? true
  : never = true;
void everySectionListed;

export type { SettingsSection };

/** The sections shown: all but the game controller's while none is connected, and the developer options until on */
export function useSettingsSections() {
  const { isConnected: gamepadConnected } = useGamepadStatus();
  const showDevOptions = useTvConfig((state) => state.showDevOptions);
  return SETTINGS_SECTIONS.filter(
    (section) =>
      (section.id !== "gamepad" || gamepadConnected) && (section.id !== "developer-options" || showDevOptions),
  );
}
