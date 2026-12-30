import { expect, test } from "./helpers/test";
import { currentIndex, currentSlide } from "./helpers/feed";
import { graphql, setTvConfig } from "./helpers/stash";

/** @see docs/state-and-config.md § "When the settings can't be loaded" */

test.afterEach(async ({ request }) => {
  await setTvConfig(request, null);
});

test("a failed request for the settings doesn't lose them", async ({ page, request }) => {
  await setTvConfig(request, { pageSize: 7, playbackRate: 1.5 });
  let failed = false;
  await page.route("**/graphql", async (route) => {
    if (failed || !route.request().postData()?.includes('"operationName":"Configuration"')) return route.fallback();
    failed = true;
    await route.abort();
  });
  await page.goto("/");
  await expect(page.getByText("Error loading configuration")).toBeVisible();

  // What used to save the defaults over them
  await page.keyboard.press("ArrowDown");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(currentSlide(page)).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => currentIndex(page)).toBe(1);

  const { configuration } = await graphql(request, "{ configuration { plugins } }");
  expect(JSON.parse(configuration.plugins["stash-tv"]["app-state"]).state).toMatchObject({
    pageSize: 7,
    playbackRate: 1.5,
  });
});
