import { clamp } from "../../shared/helpers";
import type { JumpDirection } from "../../shared/helpers/jump-options";
import { jumpList, signedRate, skimList } from "./shortcut-seeking";
import type { JumpListDemo } from "../../base/gestureDemos";
import { optionCount, useJumpListState, type JumpList } from "../../shared/state/jumpListState";
import { jumpWithFeedback, type Jumps } from "./useJumps";
import type { Seeking } from "./useSeeking";

/**
 * The guide's way to show the jump and skim lists. The list it has open is only the guide's until anything else changes
 * it.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export function createJumpListDemo(
  getSlide: () => { mediaItemId: string; jumps: Jumps; seeking: Seeking },
): JumpListDemo {
  let shown: JumpList | null = null;
  // Whether it's the guide that's seeking, rather than the user
  let skimming = false;
  const stopSkimming = () => {
    if (skimming) getSlide().seeking.end();
    skimming = false;
  };
  const show = (list: JumpList | null) => {
    shown = list;
    useJumpListState.setState({ list });
  };
  const getShown = () => (shown && useJumpListState.getState().list === shown ? shown : null);
  return {
    open(kind) {
      const { mediaItemId, jumps } = getSlide();
      const options = { mediaItemId, heldDirection: null, leftOpen: false, keptOpen: false };
      const list = kind === "skim" ? skimList(jumps, options) : jumpList(jumps, options);
      if (list) show(list);
      return list !== null;
    },
    choose(step) {
      const list = getShown();
      if (list) show({ ...list, selected: clamp(0, list.selected + step, optionCount(list) - 1) });
    },
    use(heldDirection: JumpDirection | null, { still } = { still: false }) {
      stopSkimming();
      const list = getShown();
      if (!list) return;
      show({ ...list, heldDirection });
      if (!heldDirection || still) return;
      const { jumps, seeking } = getSlide();
      if (list.kind === "jump") {
        jumpWithFeedback(jumps, list.jumps[list.selected], heldDirection);
      } else {
        skimming = true;
        seeking.seek(signedRate(list.rates[list.selected], heldDirection));
      }
    },
    close() {
      stopSkimming();
      if (getShown()) show(null);
    },
  };
}
