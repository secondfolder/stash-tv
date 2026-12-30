import { useMemo, useRef, useState } from "react";
import { useLatest } from "react-use";
import { type OverviewDemo, useOfferGestureDemo } from "../../../store/gestureDemos";

type OverviewDemoActions = {
  /** The middle of the handle, on the page */
  handle: ReturnType<OverviewDemo["handle"]>;
  firstColumn: ReturnType<OverviewDemo["firstColumn"]>;
  startPull: () => void;
  /** Pulls the panel `distance` px out from the screen's edge */
  pull: (distance: number) => void;
  /** Leaves it at the nearest column, or with `cancelled` as it was */
  endPull: (cancelled: boolean) => void;
};

/**
 * Offers the guide a way to show how the overview's pulled out, with no pointer. Returns whether it's being pulled out
 * that way now.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export function useOverviewDemo({ available }: { available: boolean }, actions: OverviewDemoActions) {
  const latest = useLatest(actions);
  const pullingRef = useRef(false);
  const [pulling, setPulling] = useState(false);
  const demo = useMemo((): OverviewDemo => {
    const end = (cancelled: boolean) => {
      if (!pullingRef.current) return;
      pullingRef.current = false;
      setPulling(false);
      latest.current.endPull(cancelled);
    };
    return {
      handle: () => latest.current.handle,
      firstColumn: () => latest.current.firstColumn,
      pull(distance) {
        if (!pullingRef.current) {
          pullingRef.current = true;
          setPulling(true);
          latest.current.startPull();
        }
        latest.current.pull(distance);
      },
      letGo: () => end(false),
      cancel: () => end(true),
    };
  }, []);
  useOfferGestureDemo("overview", available ? demo : null);
  return pulling;
}
