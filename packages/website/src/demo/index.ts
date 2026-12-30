import { startBrowserMockStash } from "mock-stash/src/browser";
import { demoFixtures } from "../../media-library/fixtures";
import { installMockStashShims } from "./shims";
import { savedStore } from "./saved-store";

/**
 * The demo's entry: starts mock-stash in the page, with the visitor's saved data if they have any, sends the app's
 * requests to Stash to it, then starts the app, built from the same source as the plugin.
 *
 * @see docs/website.md § "How the demo works"
 */

const fixtures = demoFixtures();
const saved = savedStore(fixtures);

const mock = startBrowserMockStash({
  fixtures,
  store: saved.load(),
  baseUrl: location.origin,
  onOperation: ({ document, operationName }) => {
    const operation = document.definitions.find(
      (definition) =>
        definition.kind === "OperationDefinition" && (!operationName || definition.name?.value === operationName),
    );
    // Runs before the mutation: saving soon catches what it changes
    if (operation?.kind === "OperationDefinition" && operation.operation === "mutation") saved.saveSoon(mock.store);
  },
});

installMockStashShims(mock);

await import("tv-ui/src/index.tsx");
