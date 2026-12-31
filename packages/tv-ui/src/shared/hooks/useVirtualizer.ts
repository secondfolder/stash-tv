import {
  observeElementOffset,
  observeWindowOffset,
  useVirtualizer as useTanStackVirtualizer,
  useWindowVirtualizer as useTanStackWindowVirtualizer,
  type Virtualizer,
} from "@tanstack/react-virtual";

type OffsetObserver<TScroll extends Element | Window, TItem extends Element> = (
  instance: Virtualizer<TScroll, TItem>,
  callback: (offset: number, isScrolling: boolean) => void,
) => void | (() => void);

/**
 * Has an observer of the scroll position report nothing once it's stopped. TanStack Virtual's report again 150ms after
 * they start and after each scroll, with a timer they don't cancel. If the component has unmounted by then, the
 * virtualizer may measure its items again (`estimateSize`), and tells the component it's changed.
 */
function silentOnceStopped<TScroll extends Element | Window, TItem extends Element>(
  observe: OffsetObserver<TScroll, TItem>,
): OffsetObserver<TScroll, TItem> {
  return (instance, callback) => {
    let stopped = false;
    const stop = observe(instance, (offset, isScrolling) => {
      if (!stopped) callback(offset, isScrolling);
    });
    return () => {
      stopped = true;
      stop?.();
    };
  };
}

/** TanStack Virtual's `useVirtualizer()`, doing nothing more once it's unmounted. Use this rather than theirs. */
export function useVirtualizer<TScroll extends Element, TItem extends Element>(
  options: Parameters<typeof useTanStackVirtualizer<TScroll, TItem>>[0],
) {
  return useTanStackVirtualizer<TScroll, TItem>({
    observeElementOffset: silentOnceStopped(observeElementOffset),
    ...options,
  });
}

/** TanStack Virtual's `useWindowVirtualizer()`, doing nothing more once it's unmounted. Use this rather than theirs. */
export function useWindowVirtualizer<TItem extends Element>(
  options: Parameters<typeof useTanStackWindowVirtualizer<TItem>>[0],
) {
  return useTanStackWindowVirtualizer<TItem>({
    observeElementOffset: silentOnceStopped(observeWindowOffset),
    ...options,
  });
}
