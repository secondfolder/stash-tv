import { test, expect } from "./helpers/test";
import { setTvConfig } from "./helpers/stash";
import { currentIndex, box, currentSlide } from "./helpers/feed";
import { stoppedMoving } from "./helpers/layout";
import { expandSectionPicker, openSettingsSection, sectionItem, sectionPickerToggle } from "./helpers/settings";

/**
 * E2E tests: choosing the settings panel's section, from a list its title expands over the settings, with a backdrop
 * dimming them. Needs layout, to see what's over what.
 *
 * @see docs/settings-panel.md
 */

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

test.beforeEach(async ({ page, request }) => {
  await setTvConfig(request, { showDevOptions: true });
  await page.goto("/");
  await currentSlide(page).getByRole("button", { name: "Settings" }).click();
  await stoppedMoving(page.locator(".SideDrawer")); // The panel's finished sliding in
});

test("the list of sections opens over the settings, shows the one chosen, and collapses", async ({ page }) => {
  const settingBefore = page.getByText("Channel on Startup");
  const { y: settingY } = await box(settingBefore);

  await expandSectionPicker(page);

  const list = page.locator(".title-picker-list");
  await stoppedMoving(list);
  // Over the settings, which haven't moved
  expect((await box(settingBefore)).y).toBe(settingY);
  const listBox = await box(list);
  expect(listBox.y + listBox.height).toBeGreaterThan(settingY);
  // What's at the setting's place is the list, not the setting
  const covering = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest(".title-picker-list") !== null,
    {
      x: listBox.x + listBox.width / 2,
      y: settingY + 2,
    },
  );
  expect(covering).toBe(true);

  await sectionItem(page, "UI").click();

  await expect(sectionPickerToggle(page)).toContainText("UI");
  await expect(sectionPickerToggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(list).toBeHidden();
  await expect(page.getByText("Auto-hide UI")).toBeVisible();
});

test("pressing the backdrop over the settings collapses the list, leaving the section as it was", async ({ page }) => {
  await expandSectionPicker(page);
  const backdrop = page.locator(".title-picker-backdrop");
  await expect(backdrop).toHaveCSS("opacity", "1");

  // Below the list, over the settings
  const drawerBox = await box(page.locator(".SideDrawer"));
  await page.mouse.click(drawerBox.x + drawerBox.width / 2, drawerBox.y + drawerBox.height - 120);

  await expect(sectionPickerToggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(sectionPickerToggle(page)).toContainText("Channels");
  await expect(backdrop).toHaveCSS("opacity", "0");
  await expect(page.locator(".title-picker-list")).toBeHidden();
});

test("a section opened from the keyboard: Enter expands the list, arrows move through it, Escape collapses it", async ({
  page,
}) => {
  await sectionPickerToggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(sectionItem(page, "Channels")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  // Moving through the list only moves focus: it's Enter that chooses
  await expect(sectionItem(page, "Media Player")).toBeFocused();
  await expect(sectionPickerToggle(page)).toContainText("Channels");
  // End and Home move through it too, and none of them move the feed behind it
  await page.keyboard.press("End");
  await expect(sectionItem(page, "Media Player")).not.toBeFocused();
  await page.keyboard.press("Home");
  await expect(sectionItem(page, "Channels")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(sectionItem(page, "Media Player")).toBeFocused();
  expect(await currentIndex(page)).toBe(0);
  await page.keyboard.press("Enter");
  await expect(sectionPickerToggle(page)).toContainText("Media Player");
  await expect(sectionPickerToggle(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(sectionPickerToggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(sectionPickerToggle(page)).toBeFocused();

  await openSettingsSection(page, "Developer Options");
  await expect(page.getByText("Log Level to Show")).toBeVisible();
});

// @see docs/settings-panel.md § "Layout"
test("fits between the status bar and the bottom of the screen, clear of the home indicator", async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 874 });
  // As in an app on an iPhone's home screen
  await page.addStyleTag({
    content:
      "html { --safe-inset-top: 82px !important; --safe-inset-top-min: 62px !important; --safe-inset-bottom-min: 14px !important; }",
  });
  const drawer = page.locator(".SideDrawer");
  await stoppedMoving(drawer);
  const { y, height } = await box(drawer);
  expect(y).toBe(62);
  expect(y + height).toBe(874);
  const close = await box(drawer.locator(".footer .close-button"));
  expect(874 - close.y - close.height).toBeGreaterThan(30);
});

// The browser here never draws behind a status bar, so it's given the room as an iPhone is
// @see docs/state-and-config.md § "Behind the status bar"
test("covers only its own part of the video behind the status bar, dimming the rest", async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 812 });
  await page.addStyleTag({ content: "html { --status-bar-room: 62px !important; }" });
  // To scroll to where the slide now rests
  await page.setViewportSize({ width: 402, height: 800 });
  const drawer = page.locator(".SideDrawer");
  await stoppedMoving(drawer);
  await expect.poll(async () => (await box(currentSlide(page))).y).toBe(-62);
  const { x, width } = await box(drawer);

  const background = await box(page.locator(".side-drawer-background"));
  const backdrop = await box(page.locator(".settings-overlay"));

  expect([background.x, background.width]).toEqual([x, width]);
  expect(background.y).toBeLessThanOrEqual(-62);
  expect([backdrop.x, backdrop.width]).toEqual([0, 402]);
  expect(backdrop.y).toBeLessThanOrEqual(-62);
  // iOS would paint the whole strip the colour of either
  await expect(drawer).toHaveCSS("visibility", "hidden");
  await expect(page.locator(".settings-overlay")).toHaveCSS("position", "absolute");
});
