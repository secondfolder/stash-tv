import { useCallback, useRef } from "react";

/**
 * A function that's the same one on every render but always runs the latest render's `callback`, so an effect can call
 * it without running again whenever something it reads changes: what React 19.2's `useEffectEvent()` is for. Biome knows
 * it's stable (see `biome.json`), so it isn't needed as a dependency. Not for calling while rendering.
 *
 * @see docs/state-and-config.md § "Effects and their dependencies"
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(callback);
  latest.current = callback;
  return useCallback((...args: Args) => latest.current(...args), []);
}
