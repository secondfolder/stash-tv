import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reloadFromServer } from "../../../src/app/reloadFromServer";
import { APP_PATH } from "../../../src/base/constants";

const reload = vi.fn();
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response());

function openAt(url: string) {
  vi.stubGlobal("location", Object.assign(new URL(url, "http://stash.local"), { reload }));
}

/** The pages fetched again, skipping the browser's cache */
const refreshed = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.cache === "reload")
    .map(([url]) => url.replace("http://stash.local", ""))
    .sort();

/** @see docs/app-updates.md § "Reloading" */
describe("reloadFromServer", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("refreshes the page and the one the home screen opens, then reloads", async () => {
    openAt(`${APP_PATH}?c=1#x`);
    await reloadFromServer();
    expect(refreshed()).toEqual([APP_PATH, `${APP_PATH}?c=1`]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("refreshes the app's own page from the short address, which is Stash's page", async () => {
    openAt("/tv?c=1");
    await reloadFromServer();
    expect(refreshed()).toEqual([APP_PATH, `${APP_PATH}?c=1`]);
  });

  it("reloads even if the page can't be refreshed", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    openAt(APP_PATH);
    await reloadFromServer();
    expect(reload).toHaveBeenCalledOnce();
  });
});
