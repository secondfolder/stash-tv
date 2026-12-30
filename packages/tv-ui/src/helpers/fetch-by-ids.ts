/**
 * Fetching scenes or markers by id, for a list of them (see `ItemListSource`), when some may have been deleted from
 * Stash since they were listed. Given `ids`, Stash's `findScenes` and `findSceneMarkers` return exactly those, in the
 * order given, but fail outright if one doesn't exist ("scene with id 5 not found", "scene marker with id 5 not
 * found"). So each one missing is left out and the rest fetched again, until they're all found.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */
export async function fetchByIdsSkippingMissing<Item extends { id: string }>(
  ids: readonly string[],
  fetch: (ids: string[]) => Promise<Item[]>,
): Promise<{ found: Map<string, Item>; missing: Set<string> }> {
  const missing = new Set<string>();
  let remaining = [...ids];
  // Each failure leaves one out, so it's done after as many tries as there are ids
  for (let attempt = 0; attempt <= ids.length; attempt++) {
    if (remaining.length === 0) return { found: new Map(), missing };
    try {
      const items = await fetch(remaining);
      return { found: new Map(items.map((item) => [String(item.id), item])), missing };
    } catch (error) {
      const missingId = missingIdIn(error);
      if (missingId === undefined || !remaining.includes(missingId)) throw error;
      missing.add(missingId);
      remaining = remaining.filter((id) => id !== missingId);
    }
  }
  throw new Error("Couldn't fetch the list's items");
}

/** The id Stash said it couldn't find, if that's why it failed */
export function missingIdIn(error: unknown): string | undefined {
  const messages: string[] = [];
  if (error && typeof error === "object") {
    const { graphQLErrors, message } = error as { graphQLErrors?: { message?: string }[]; message?: string };
    for (const graphQLError of graphQLErrors ?? []) if (graphQLError.message) messages.push(graphQLError.message);
    if (message) messages.push(message);
  }
  for (const message of messages) {
    const match = /\bwith id (\S+) not found\b/.exec(message);
    if (match) return match[1];
  }
  return undefined;
}
