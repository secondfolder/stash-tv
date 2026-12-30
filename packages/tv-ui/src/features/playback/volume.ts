import { useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";

/**
 * Mute, or unmute back to the volume it was muted at (set with the `volume` button's slider; full volume if nothing's
 * been muted yet), as tapping the `volume` button and the `toggle-mute` shortcut do.
 *
 * @see docs/action-buttons.md § "Per-Button Behaviour"
 */
export function toggleMute() {
  const volume = useTvConfig.getState().volume;
  if (volume) useGlobalState.getState().set("volumeBeforeMute", volume);
  useTvConfig.getState().set("volume", volume ? 0 : useGlobalState.getState().volumeBeforeMute);
}
