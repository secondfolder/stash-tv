import { useEffect } from "react";
import { useLatest } from "react-use";
import { useToast } from "stash-ui/dist/src/hooks/Toast";
import { useGlobalState } from "../base/globalState";

/**
 * Says when settings couldn't be saved to Stash, as Stash's own errors are shown. Only for the first save to fail, not
 * each one until they work again.
 *
 * @see docs/state-and-config.md § "Saving to Stash"
 */
export function SettingsSaveError() {
  // A new one each time a toast is shown
  const toast = useLatest(useToast());
  const failed = useGlobalState((state) => state.configSaveError !== null);
  useEffect(() => {
    if (!failed) return;
    const error = useGlobalState.getState().configSaveError;
    toast.current.error(`Couldn't save your settings: ${error}. They'll be saved the next time you change one.`);
  }, [failed]);
  return null;
}
