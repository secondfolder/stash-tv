import { useLayoutEffect, useRef, useState } from "react";

/**
 * What `read` returns, read again every frame, as anything in the app can move, open or go away. Read before the first
 * paint, and again before the next when `deps` change. It has to be something JSON can compare.
 */
export function useWatched<Value>(read: () => Value, initial: Value, deps: React.DependencyList): Value {
  const [value, setValue] = useState(initial);
  const readRef = useRef(read);
  readRef.current = read;
  useLayoutEffect(() => {
    let request: number;
    const update = () => {
      request = requestAnimationFrame(update);
      const next = readRef.current();
      setValue((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
    };
    update();
    return () => cancelAnimationFrame(request);
    // biome-ignore lint/correctness/useExhaustiveDependencies: what `read` uses is the caller's to say
  }, deps);
  return value;
}
