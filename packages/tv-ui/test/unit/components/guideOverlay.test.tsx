import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuideOverlay from "../../../src/components/GuideOverlay";
import { useGlobalState } from "../../../src/store/globalState";

describe("GuideOverlay", () => {
  beforeEach(() => useGlobalState.getState().set("tvConfigLoaded", true));
  afterEach(() => useGlobalState.setState(useGlobalState.getInitialState()));

  it("closes on Escape, once the app's grown back", async () => {
    const onClose = vi.fn();
    render(<GuideOverlay onClose={onClose} />);

    await userEvent.keyboard("{Escape}");

    expect(useGlobalState.getState().guideClosing).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it.each(["keyboardShortcutsOpen", "searchOpen"] as const)("leaves Escape to what's open over it (%s)", async (open) => {
    const onClose = vi.fn();
    render(<GuideOverlay onClose={onClose} />);
    useGlobalState.getState().set(open, true);

    await userEvent.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();
  });
});
