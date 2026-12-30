import { describe, expect, it } from "vitest";
import { createDefaultFixtures } from "mock-stash";
import { createStore } from "mock-stash/src/store";
import { DEMO_RESET_EVENT } from "tv-ui/src/base/constants";
import { fixturesHash, savedStore } from "../src/demo/saved-store";

/**
 * Keeping each visitor's copy of the demo's data in their browser.
 *
 * @see docs/website.md § "Saving and resetting"
 */

class MemoryStorage implements Storage {
  #items = new Map<string, string>();
  get length() {
    return this.#items.size;
  }
  key(index: number) {
    return [...this.#items.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.#items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.#items.set(key, value);
  }
  removeItem(key: string) {
    this.#items.delete(key);
  }
  clear() {
    this.#items.clear();
  }
}

const fixtures = createDefaultFixtures();

describe("savedStore", () => {
  it("has nothing to load at first", () => {
    expect(savedStore(fixtures, new MemoryStorage(), new EventTarget()).load()).toBeUndefined();
  });

  it("saves a changed store, once changes stop, and loads it back", async () => {
    const storage = new MemoryStorage();
    const saved = savedStore(fixtures, storage, new EventTarget());
    const store = createStore(structuredClone(fixtures));
    store.scenes.get("scene-1")!.rating100 = 20;
    saved.saveSoon(store);
    expect(storage.length).toBe(0);
    await expect.poll(() => storage.length, { timeout: 2000 }).toBe(1);

    const loaded = savedStore(fixtures, storage, new EventTarget()).load();
    expect(loaded?.scenes.get("scene-1")?.rating100).toBe(20);
  });

  it("saves a pending change when the page is hidden", () => {
    const storage = new MemoryStorage();
    const events = new EventTarget();
    savedStore(fixtures, storage, events).saveSoon(createStore(structuredClone(fixtures)));
    events.dispatchEvent(new Event("pagehide"));
    expect(storage.length).toBe(1);
  });

  it("stops saving once the demo's being reset", () => {
    const storage = new MemoryStorage();
    const events = new EventTarget();
    const saved = savedStore(fixtures, storage, events);
    saved.saveSoon(createStore(structuredClone(fixtures)));
    events.dispatchEvent(new Event(DEMO_RESET_EVENT));
    saved.flush();
    events.dispatchEvent(new Event("pagehide"));
    expect(storage.length).toBe(0);
  });

  it("starts afresh, dropping old saves, when the fixtures change", () => {
    const storage = new MemoryStorage();
    const saved = savedStore(fixtures, storage, new EventTarget());
    saved.saveSoon(createStore(structuredClone(fixtures)));
    saved.flush();

    const changed = structuredClone(fixtures);
    changed.scenes[0].title = "Renamed";
    expect(fixturesHash(changed)).not.toBe(fixturesHash(fixtures));
    expect(savedStore(changed, storage, new EventTarget()).load()).toBeUndefined();
    expect(storage.length).toBe(0);
  });

  it("starts afresh when what's saved can't be read", () => {
    const storage = new MemoryStorage();
    storage.setItem(`stash-tv-demo-store:${fixturesHash(fixtures)}`, "{not json");
    expect(savedStore(fixtures, storage, new EventTarget()).load()).toBeUndefined();
    expect(storage.length).toBe(0);
  });
});
