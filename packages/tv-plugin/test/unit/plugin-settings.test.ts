/**
 * Plugin settings tests
 *
 * Drives the real PluginSettings patch from main.tsx: pass-through for other
 * plugins, the reset button persisting an empty config via ConfigurePlugin,
 * and the dev-options JSON inspector gated on showDevOptions.
 */

import { describe, it, expect } from "vitest";
import { afterPatchArgs, flatten } from "./plugin-api-mock";
import { importPlugin } from "./test-harness";

const Original = () => "original";

const ownProps = { pluginID: "stash-tv" };
const otherProps = { pluginID: "some-other-plugin" };

function stashConfigWithAppState(showDevOptions: boolean) {
  return {
    plugins: {
      "stash-tv": {
        "app-state": JSON.stringify({ state: { showDevOptions } }),
      },
    },
    interface: { menuItems: [] },
  };
}

/** Let pending promise chains (config fetch → setState) settle. */
async function flushAsyncWork() {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

/** Invoke a patch implementation as a component render. */
function render(
  mock: Awaited<ReturnType<typeof importPlugin>>,
  patch: { implementation: (...args: unknown[]) => unknown },
  props: unknown,
) {
  mock.react.beginRender();
  return patch.implementation(props, undefined, Original);
}

describe("PluginSettings patch", () => {
  it("renders the original settings for other plugins", async () => {
    const mock = await importPlugin({ plugins: { "stash-tv": { initialSetupComplete: true } } });
    const patch = mock.patchFor("PluginSettings");

    const result = render(mock, patch, otherProps);

    expect(Array.isArray(result)).toBe(false);
    expect((result as { type: unknown }).type).toBe(Original);
  });

  it("hands another plugin's after patch the whole render for its own settings", async () => {
    const mock = await importPlugin({ plugins: { "stash-tv": { initialSetupComplete: true } } });
    const patch = mock.patchFor("PluginSettings");

    const result = render(mock, patch, ownProps);

    expect(afterPatchArgs([ownProps, undefined], result).at(-1)).toBe(result);
  });

  it("resets all Stash TV settings to an empty config when Reset is clicked", async () => {
    const mock = await importPlugin({
      plugins: { "stash-tv": { volume: 50, initialSetupComplete: true } },
    });
    const patch = mock.patchFor("PluginSettings");
    mock.mutate.mockClear();

    const result = render(mock, patch, ownProps);
    const buttons = flatten(result).filter((element) => element.type === mock.pluginApi.libraries.Bootstrap.Button);
    expect(buttons.length).toBeGreaterThan(0);

    const onClick = buttons[0].props.onClick as () => Promise<void>;
    await onClick();
    await flushAsyncWork();

    expect(mock.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: "ConfigurePluginDocument",
        variables: expect.objectContaining({ plugin_id: "stash-tv", input: {} }),
      }),
    );
  });

  it("does not show the dev options JSON inspector when showDevOptions is false", async () => {
    const mock = await importPlugin(stashConfigWithAppState(false));
    const patch = mock.patchFor("PluginSettings");

    render(mock, patch, ownProps);
    mock.react.runEffects();
    await flushAsyncWork();
    const rerendered = render(mock, patch, ownProps);

    expect(JSON.stringify(rerendered)).not.toContain("Stash TV settings JSON");
  });

  it("shows the dev options JSON inspector when showDevOptions is true", async () => {
    const mock = await importPlugin(stashConfigWithAppState(true));
    const patch = mock.patchFor("PluginSettings");

    render(mock, patch, ownProps);
    mock.react.runEffects();
    await flushAsyncWork();
    const rerendered = render(mock, patch, ownProps);

    expect(JSON.stringify(rerendered)).toContain("Stash TV settings JSON");
  });
});

describe("Resetting all Stash TV settings", () => {
  async function renderReset(plugins: Record<string, unknown> = { "stash-tv": { initialSetupComplete: true } }) {
    const mock = await importPlugin({ plugins });
    const patch = mock.patchFor("PluginSettings");
    const renderNow = () => render(mock, patch, ownProps);
    const button = () =>
      flatten(renderNow()).find((element) => element.type === mock.pluginApi.libraries.Bootstrap.Button)!;
    return { mock, renderNow, reset: () => (button().props.onClick as () => Promise<void>)() };
  }
  const saysDone = (tree: unknown) => JSON.stringify(tree).includes('"iconName":"check"');

  it("says it's done only once Stash has saved it", async () => {
    const { mock, renderNow, reset } = await renderReset();
    let save = () => {};
    mock.mutate.mockImplementation(
      () =>
        new Promise<object>((resolve) => {
          save = () => resolve({});
        }),
    );

    const resetting = reset();
    await flushAsyncWork();
    expect(saysDone(renderNow())).toBe(false);
    save();
    await resetting;

    expect(saysDone(renderNow())).toBe(true);
  });

  it("says so if it fails", async () => {
    const { mock, renderNow, reset } = await renderReset();
    mock.mutate.mockRejectedValue(new Error("Stash is busy"));

    await reset();

    expect(saysDone(renderNow())).toBe(false);
    expect(JSON.stringify(renderNow())).toContain("Stash is busy");
  });

  /** The app sends people here when its saved settings can't be read. @see docs/state-and-config.md § "When the settings can't be loaded" */
  it("can still be done when the saved settings can't be read", async () => {
    const { mock, renderNow } = await renderReset({
      "stash-tv": { initialSetupComplete: true, "app-state": "not JSON" },
    });
    renderNow();
    mock.react.runEffects();
    await flushAsyncWork();

    expect(JSON.stringify(renderNow())).toContain("Reset all Stash TV settings");
  });
});
