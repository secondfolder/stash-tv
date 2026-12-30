import { useEffect } from "react";
import { useLatest } from "react-use";
import { onStick } from "../../helpers/shortcut-actions/input";
import { stickSkim, type StickSkim } from "./stick-skim";
import { useGlobalState } from "../../base/globalState";
import { useJumpListState } from "../../shared/state/jumpListState";
import { isWholeStickPushed } from "../../hooks/whole-stick";
import type { Jumps } from "./useJumps";
import type { Seeking } from "./useSeeking";

/**
 * Skims through the current slide's video with a gamepad's stick, one that's used as a whole for playback rates: which
 * side it's pushed to is which way, and its angle how fast. Only the feedback overlay shows it.
 *
 * @see docs/gamepad.md § "Playback rates with a stick"
 */
export function useStickSkimming({
  enabled,
  jumps,
  seeking,
}: {
  /** Whether it's the current slide's, and what the stick's for */
  enabled: boolean;
  jumps: Jumps;
  seeking: Seeking;
}) {
  const latest = useLatest({ jumps, seeking });

  useEffect(() => {
    if (!enabled) return;
    let skim: StickSkim | null = null;
    // Whether it has to be let go of before it does anything, as it's still pushed from the slide before
    let waitingForCentre = isWholeStickPushed();

    return onStick(({ x, y }) => {
      const { jumps, seeking } = latest.current;
      if (waitingForCentre || (skim && !seeking.isSeeking())) {
        // (Or something else has ended it while it's pushed)
        skim = null;
        waitingForCentre = x !== 0 || y !== 0;
        return;
      }
      if (!skim) {
        // Something else is seeking, or being chosen from
        const { list, holdList } = useJumpListState.getState();
        const listInUse = list && !((list.leftOpen || list.keptOpen) && !list.heldDirection);
        if (seeking.isSeeking() || listInUse || holdList?.kind === "speeds" || useGlobalState.getState().thumbnailPanel)
          return;
      }
      const rates = jumps.rates();
      const next = stickSkim(skim, { x, y }, rates.length);
      // It takes over from the jump list left open by another stick
      if (next && !skim && !useJumpListState.getState().list?.keptOpen) useJumpListState.setState({ list: null });
      if (next) seeking.seek(next.direction === "forwards" ? rates[next.index] : -rates[next.index]);
      else if (skim) seeking.end();
      skim = next;
    });
  }, [enabled]);
}
