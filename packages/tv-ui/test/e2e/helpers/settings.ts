import type { Page } from "@playwright/test";
import { expect } from "./test";

/**
 * Using the settings panel's sections.
 *
 * @see docs/settings-panel.md
 */

/** The button showing the open section's title, which expands the list of sections */
export const sectionPickerToggle = (page: Page) => page.locator(".SideDrawer .title-picker-toggle");

/** A section's item in the list of sections. Only found while the list is expanded: collapsed, it's hidden */
export const sectionItem = (page: Page, title: string) =>
  page.locator(".SideDrawer .title-picker-list").getByRole("button", { name: title, exact: true });

/** Expand the list of sections, if it isn't already, and wait for it to be shown */
export async function expandSectionPicker(page: Page) {
  const toggle = sectionPickerToggle(page);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(page.locator(".SideDrawer .title-picker-list")).toBeVisible();
}

/** Open a section, as a user does: expanding the list of sections from the open one's title, then choosing it */
export async function openSettingsSection(page: Page, title: string) {
  await expandSectionPicker(page);
  await sectionItem(page, title).click();
  await expect(sectionPickerToggle(page)).toContainText(title);
}

/** Start a new scene filter from the channel settings' "Add channel" dialog, opening the filter editor */
export async function startNewSceneFilter(page: Page) {
  await page.getByRole("button", { name: "Add channel", exact: true }).click();
  const dialog = page.locator(".AddChannelDialog");
  await dialog.getByRole("button", { name: "Scenes", exact: true }).click();
  await dialog.getByRole("button", { name: "New scene filter", exact: true }).click();
  await expect(page.locator(".ChannelFilterEditorHeader")).toBeVisible();
}
