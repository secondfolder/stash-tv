/**
 * Plugin script re-run tests
 *
 * Stash runs every plugin's script again in a page that's already running, e.g. when it resets its Apollo store after a
 * scan finishes. Running Stash TV's again must not stack its patches on the first run's, or two copies of the scene
 * page's queue button end up fighting over their place in the page, which froze the tab and used all the memory.
 *
 * @see docs/channels.md § "Opening Stash's queue"
 */

import { afterEach, describe, it, expect, vi } from "vitest";
import type { MockReactElement } from "./plugin-api-mock";
import { importPlugin, rerunPlugin } from "./test-harness";

const configuredPlugin = { plugins: { "stash-tv": { initialSetupComplete: true } } };

describe("Running the plugin's script again in the same page", () => {
  it("registers its patches once", async () => {
    const mock = await importPlugin(configuredPlugin);
    const registered = mock.patches.length;

    await rerunPlugin();
    await rerunPlugin();

    expect(registered).toBe(5);
    expect(mock.patches).toHaveLength(registered);
  });

  it("registers its patches again in a page it hasn't run in", async () => {
    const first = await importPlugin(configuredPlugin);
    const second = await importPlugin(configuredPlugin);

    expect(first.patches).toHaveLength(5);
    expect(second.patches).toHaveLength(5);
  });
});

/**
 * A page of just what the queue button's container hook looks at: one element it adds to, and the observers it sets up,
 * which are called straight away on every change, as the loop they can get into never ends. Stops one that does.
 */
function fakePage() {
  const observers = new Set<() => void>();
  let depth = 0;
  const changed = () => {
    if (++depth > 100) throw new Error("the containers keep moving each other");
    try {
      for (const observer of [...observers]) observer();
    } finally {
      depth--;
    }
  };

  class FakeElement {
    className = "";
    children: FakeElement[] = [];
    parent: FakeElement | null = null;
    classList = { contains: (name: string) => this.className.split(" ").includes(name) };
    get firstChild() {
      return this.children[0] ?? null;
    }
    get lastChild(): FakeElement | null {
      return this.children.at(-1) ?? null;
    }
    private detach() {
      this.parent?.children.splice(this.parent.children.indexOf(this), 1);
      this.parent = null;
    }
    prepend(child: FakeElement) {
      child.detach();
      child.parent = this;
      this.children.unshift(child);
      changed();
    }
    append(child: FakeElement) {
      child.detach();
      child.parent = this;
      this.children.push(child);
      changed();
    }
    remove() {
      this.detach();
      changed();
    }
  }

  const controls = new FakeElement();
  const stashsOwnButton = new FakeElement();
  stashsOwnButton.className = "stash-button";
  controls.append(stashsOwnButton);

  vi.stubGlobal("document", {
    querySelector: () => controls,
    createElement: () => new FakeElement(),
  });
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(private callback: () => void) {}
      observe() {
        observers.add(this.callback);
      }
      disconnect() {
        observers.delete(this.callback);
      }
    },
  );

  return { controls, stashsOwnButton };
}

describe("The scene page's queue button", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function renderQueueButton(mock: Awaited<ReturnType<typeof importPlugin>>) {
    const page = mock
      .patchFor("ScenePage")
      .implementation({ id: "1" }, undefined, () => "original") as MockReactElement;
    const [, button] = page.props.children as MockReactElement[];
    const QueueTvButton = button.type as () => unknown;
    mock.react.resetRenderState();
    mock.react.beginRender();
    QueueTvButton();
    mock.react.runEffects();
  }

  it("goes first in the queue's controls", async () => {
    const mock = await importPlugin(configuredPlugin);
    const { controls, stashsOwnButton } = fakePage();

    await renderQueueButton(mock);

    expect(controls.children).toHaveLength(2);
    expect(controls.firstChild?.className).toBe("stash-tv-queue-button");
    expect(controls.lastChild).toBe(stashsOwnButton);
  });

  // Two copies were what the plugin's script running twice left (see above). They each put their container first in the
  // controls whenever it wasn't, and moved each other's out of that place, forever.
  it("isn't moved in front of or behind by a second copy of itself", async () => {
    const mock = await importPlugin(configuredPlugin);
    const { controls } = fakePage();

    await renderQueueButton(mock);
    const [ours] = controls.children;
    await renderQueueButton(mock);

    expect(controls.children.filter((child) => child.className === "stash-tv-queue-button")).toEqual([ours]);
    expect(controls.firstChild).toBe(ours);
  });
});
