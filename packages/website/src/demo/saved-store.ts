import {
  restoreStore,
  serializeStore,
  type Fixtures,
  type MockStore,
  type SerializedStore,
} from "mock-stash/src/browser";
import { DEMO_RESET_EVENT } from "tv-ui/src/base/constants";

/**
 * Keeps each visitor's copy of the demo's data (the in-page mock's store) in `localStorage`, so what they change
 * (channels, settings, ratings, markers…) survives a reload.
 *
 * The key names a hash of the fixtures, so a deploy that changes them starts every visitor afresh, rather than mixing
 * old saves with new records. "Reset demo" in the app clears `localStorage` and reloads, after sending
 * `DEMO_RESET_EVENT` so nothing's saved again in between.
 *
 * @see docs/website.md § "Saving and resetting"
 */

const KEY_PREFIX = "stash-tv-demo-store:";
const SAVE_DELAY_MS = 500;

/** A short, stable hash of the fixtures (FNV-1a), to version saved stores by */
export function fixturesHash(fixtures: Fixtures): string {
  const text = JSON.stringify(fixtures);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export interface SavedStore {
  /** The saved store, or `undefined` when there's none (or it can't be read) */
  load(): MockStore | undefined;
  /** Saves the store soon, once changes stop coming */
  saveSoon(store: MockStore): void;
  /** Saves a pending change now */
  flush(): void;
}

export function savedStore(
  fixtures: Fixtures,
  storage: Storage = localStorage,
  events: EventTarget = window,
): SavedStore {
  const key = `${KEY_PREFIX}${fixturesHash(fixtures)}`;
  let pending: MockStore | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resetting = false;

  const save = () => {
    clearTimeout(timer);
    if (!pending || resetting) return;
    try {
      storage.setItem(key, JSON.stringify(serializeStore(pending)));
    } catch (error) {
      // Full or unavailable (a private window): the demo still works, just without keeping changes
      console.warn("[demo] Couldn't save the demo's data", error);
    }
    pending = undefined;
  };

  events.addEventListener(DEMO_RESET_EVENT, () => {
    resetting = true;
    clearTimeout(timer);
  });
  events.addEventListener("pagehide", save);

  return {
    load() {
      // Saves of other fixtures are no use now
      for (let i = storage.length - 1; i >= 0; i--) {
        const other = storage.key(i);
        if (other?.startsWith(KEY_PREFIX) && other !== key) storage.removeItem(other);
      }
      const saved = storage.getItem(key);
      if (!saved) return undefined;
      try {
        return restoreStore(JSON.parse(saved) as SerializedStore);
      } catch (error) {
        console.warn("[demo] Couldn't read the demo's saved data, so starting afresh", error);
        storage.removeItem(key);
        return undefined;
      }
    },
    saveSoon(store) {
      pending = store;
      clearTimeout(timer);
      timer = setTimeout(save, SAVE_DELAY_MS);
    },
    flush: save,
  };
}
