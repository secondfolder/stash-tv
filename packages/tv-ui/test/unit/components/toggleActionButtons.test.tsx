import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// RTL cleanup runs centrally in test/setup.ts
import { UiVisibilityActionButton } from "../../../src/components/action-buttons/buttons/UiVisibilityActionButton";
import { SettingsActionButton } from "../../../src/components/action-buttons/buttons/SettingsActionButton";
import { LoopActionButton } from "../../../src/components/action-buttons/buttons/LoopActionButton";
import { FullscreenActionButton } from "../../../src/components/action-buttons/buttons/FullscreenActionButton";
import { ShowSceneInfoActionButton } from "../../../src/components/action-buttons/buttons/ShowSceneInfoActionButton";
import { useTvConfig } from "../../../src/config/tvConfig";
import { useGlobalState } from "../../../src/base/globalState";
import { resetStores } from "../support/stores";

/**
 * Buttons that switch a single on/off setting. Each click flips the setting, and
 * the button's accessible title says what the next click will do.
 *
 * @see docs/action-buttons.md § "Anatomy of a Button"
 */

beforeEach(() => {
  resetStores();
});

const tvConfigToggles = [
  {
    name: "UiVisibilityActionButton",
    Button: UiVisibilityActionButton,
    setting: "uiVisible",
    titles: { on: "Hide UI", off: "Show UI" },
  },
  {
    name: "LoopActionButton",
    Button: LoopActionButton,
    setting: "looping",
    titles: { on: "Stop looping scene", off: "Loop scene" },
  },
] as const;

describe.each(tvConfigToggles)("$name", ({ Button, setting, titles }) => {
  it(`turns ${setting} on when it's off`, async () => {
    useTvConfig.getState().set(setting, false);
    render(<Button />);

    await userEvent.click(screen.getByRole("button", { name: titles.off }));

    expect(useTvConfig.getState()[setting]).toBe(true);
    expect(screen.getByRole("button", { name: titles.on })).toBeInTheDocument();
  });

  it(`turns ${setting} off when it's on`, async () => {
    useTvConfig.getState().set(setting, true);
    render(<Button />);

    await userEvent.click(screen.getByRole("button", { name: titles.on }));

    expect(useTvConfig.getState()[setting]).toBe(false);
    expect(screen.getByRole("button", { name: titles.off })).toBeInTheDocument();
  });
});

describe("SettingsActionButton", () => {
  it("opens the settings when they're closed", async () => {
    render(<SettingsActionButton />);

    await userEvent.click(screen.getByRole("button", { name: "Show Settings" }));

    expect(useGlobalState.getState().showSettings).toBe(true);
    expect(screen.getByRole("button", { name: "Hide Settings" })).toBeInTheDocument();
  });

  it("closes the settings when they're open", async () => {
    useGlobalState.getState().set("showSettings", true);
    render(<SettingsActionButton />);

    await userEvent.click(screen.getByRole("button", { name: "Hide Settings" }));

    expect(useGlobalState.getState().showSettings).toBe(false);
  });
});

/** @see docs/state-and-config.md § "Fullscreen" */
describe("FullscreenActionButton", () => {
  // jsdom has no Fullscreen API, so stand in for the browser's
  let fullscreenElement: Element | null;
  const setFullscreenElement = (element: Element | null) => {
    fullscreenElement = element;
    document.dispatchEvent(new Event("fullscreenchange"));
  };
  const requestFullscreen = vi.fn(async () => setFullscreenElement(document.documentElement));
  const exitFullscreen = vi.fn(async () => setFullscreenElement(null));

  beforeEach(() => {
    fullscreenElement = null;
    vi.clearAllMocks();
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
    Object.defineProperty(document, "scrollingElement", { configurable: true, value: document.documentElement });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exitFullscreen });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
  });
  afterEach(() => {
    for (const name of ["fullscreenElement", "scrollingElement", "exitFullscreen"])
      Reflect.deleteProperty(document, name);
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("enters fullscreen when not fullscreen", async () => {
    render(<FullscreenActionButton />);

    await userEvent.click(screen.getByRole("button", { name: "Open fullscreen" }));

    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: "Close fullscreen" })).toBeInTheDocument();
  });

  it("leaves fullscreen when fullscreen", async () => {
    fullscreenElement = document.documentElement;
    render(<FullscreenActionButton />);

    await userEvent.click(screen.getByRole("button", { name: "Close fullscreen" }));

    expect(exitFullscreen).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: "Open fullscreen" })).toBeInTheDocument();
  });

  it("stops being active when the browser leaves fullscreen by itself, and can enter it again", async () => {
    render(<FullscreenActionButton />);
    await userEvent.click(screen.getByRole("button", { name: "Open fullscreen" }));
    await screen.findByRole("button", { name: "Close fullscreen" });

    act(() => setFullscreenElement(null));
    await userEvent.click(screen.getByRole("button", { name: "Open fullscreen" }));

    expect(requestFullscreen).toHaveBeenCalledTimes(2);
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  it("stays inactive when the browser refuses to go fullscreen", async () => {
    requestFullscreen.mockRejectedValueOnce(new TypeError("Permissions check failed"));
    render(<FullscreenActionButton />);

    await userEvent.click(screen.getByRole("button", { name: "Open fullscreen" }));

    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Open fullscreen" })).toBeInTheDocument();
  });

  it("renders nothing when the browser has no Fullscreen API", () => {
    Reflect.deleteProperty(document, "exitFullscreen");
    const { container } = render(<FullscreenActionButton />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("ShowSceneInfoActionButton", () => {
  it("opens the scene info when it's closed", async () => {
    const setSceneInfoOpen = vi.fn();
    render(<ShowSceneInfoActionButton sceneInfoOpen={false} setSceneInfoOpen={setSceneInfoOpen} />);

    await userEvent.click(screen.getByRole("button", { name: "Show scene info" }));

    expect(setSceneInfoOpen).toHaveBeenCalledWith(true);
  });

  it("closes the scene info when it's open", async () => {
    const setSceneInfoOpen = vi.fn();
    render(<ShowSceneInfoActionButton sceneInfoOpen={true} setSceneInfoOpen={setSceneInfoOpen} />);

    await userEvent.click(screen.getByRole("button", { name: "Close scene info" }));

    expect(setSceneInfoOpen).toHaveBeenCalledWith(false);
  });
});
