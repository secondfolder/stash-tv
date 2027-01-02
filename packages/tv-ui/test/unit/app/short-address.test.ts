import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showShortAddress } from "../../../src/app/short-address";
import { APP_PATH } from "../../../src/base/constants";

function setDisplayMode(mode: "browser" | "standalone") {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === `(display-mode: ${mode})` }));
}

const address = () => window.location.pathname + window.location.search + window.location.hash;

/** @see docs/plugin.md § "The short address" */
describe("showShortAddress", () => {
  beforeEach(() => {
    setDisplayMode("browser");
    document.head.innerHTML = `<link rel="manifest" href="manifest.json" />`;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.innerHTML = "";
    window.history.replaceState(null, "", "/");
  });

  it("shows /tv, keeping the page's params", () => {
    window.history.replaceState(null, "", `${APP_PATH}?qs=1&scene=1#x`);
    showShortAddress();
    expect(address()).toBe("/tv?qs=1&scene=1#x");
  });

  it("keeps the page's links pointing at the app's files", () => {
    window.history.replaceState(null, "", APP_PATH);
    showShortAddress();
    expect(new URL(document.querySelector("link")!.href).pathname).toBe(`${APP_PATH}manifest.json`);
  });

  it("leaves the address alone in an app opened from the home screen", () => {
    setDisplayMode("standalone");
    window.history.replaceState(null, "", APP_PATH);
    showShortAddress();
    expect(address()).toBe(APP_PATH);
  });

  it.each(["/", "/demo/"])("leaves the address alone at %s, where there's no /tv", (path) => {
    window.history.replaceState(null, "", path);
    showShortAddress();
    expect(address()).toBe(path);
  });
});
