import { act, fireEvent, screen } from "@testing-library/react";

/**
 * Using the settings panel, for its unit and integration tests alike.
 *
 * @see docs/settings-panel.md
 */

/** The button showing the open section's title, which expands the list of sections */
export function sectionPickerToggle() {
  const toggle = document.querySelector<HTMLElement>(".section-picker-toggle");
  if (!toggle) throw new Error("The settings panel's section picker isn't shown");
  return toggle;
}

/** A section's item in the section picker's list */
export function sectionItem(title: string) {
  return screen.getByText(title, { selector: ".section-picker-item" });
}

/** The sections listed in the section picker, as their titles */
export function listedSections() {
  return [...document.querySelectorAll(".section-picker-item")].map((item) => item.textContent);
}

/**
 * Open a section of the settings panel, as a user does: expanding the list of sections from the open one's title, then
 * choosing it. (fireEvent rather than userEvent, which MediaSlide's use-gesture workaround can't take on a booted
 * app: see test/integration/keyboard-shortcuts-help.test.tsx)
 */
export async function openSettingsSection(title: string) {
  await act(async () => {
    fireEvent.click(sectionPickerToggle());
  });
  await act(async () => {
    fireEvent.click(sectionItem(title));
  });
}
