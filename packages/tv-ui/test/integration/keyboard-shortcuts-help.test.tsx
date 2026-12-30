/**
 * The guide opens at its keyboard shortcut list from the settings. (`?` opening the guide is unit tested, in
 * test/unit/hooks/useGuideKey.test.tsx.)
 *
 * @see docs/keyboard-shortcuts.md § "Help text"
 */

import { describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { setupIntegrationTest, bootApp } from "./helpers/harness";
import { openSettingsSection } from "../helpers/settingsPanel";

setupIntegrationTest();

describe("Keyboard shortcuts help", () => {
  it("opens the keyboard shortcut list from the settings button", async () => {
    const app = await bootApp();

    // fireEvent rather than userEvent: userEvent defines `detail` on its click events as a non-configurable property,
    // which makes MediaSlide's use-gesture workaround (redefining `detail` on every click) throw. Real clicks don't.
    await openSettingsSection("Help / Info");
    fireEvent.click(await screen.findByRole("button", { name: "Show Keyboard Shortcuts" }));

    // The guide's beside <body>, which `screen` is only the inside of
    expect(
      await within(document.documentElement).findByRole("region", { name: "Keyboard Shortcuts" }),
    ).toBeInTheDocument();

    await app.unmount();
  });
});
