import { useEffect } from "react";
import { useLatest } from "react-use";
import { onCloseMenu, onStick } from "../helpers/shortcut-actions/input";
import { pointAt, stickOpenAt, stickPie, type PieHit, type StickPieState } from "../helpers/jump-menu-geometry";
import { STICK_IDS, STICKS } from "../helpers/gamepad/controls";
import { useGamepadState } from "../store/gamepadState";
import { useGlobalState } from "../store/globalState";
import { useJumpMenuState } from "../store/jumpMenuState";
import { type JumpMenu } from "./useJumpMenu";

/** How long the jump menu stays open after a jump made with a stick, for another, in ms */
const restTime = 2000;

/**
 * Works the current slide's jump menu with a gamepad's stick, one that's used as a whole for it: pushing it opens the
 * menu in the middle of the slide, and letting go jumps.
 *
 * @see docs/gamepad.md § "The jump menu on a stick"
 */
export function useStickJumpMenu({ isCurrentVideo, jumpMenu }: { isCurrentVideo: boolean, jumpMenu: JumpMenu }) {
  const latest = useLatest(jumpMenu);

  useEffect(() => {
    if (!isCurrentVideo) return;
    let state: StickPieState | null = null;
    // Whether it has to be let go of before it does anything, as it's still pushed from the slide before (only a stick
    // used as a whole is ever pushed every way at once)
    const { pressedControls } = useGamepadState.getState();
    let waitingForCentre = STICK_IDS.some((stickId) => STICKS[stickId].directions.every((control) => pressedControls.has(control)));
    let restTimer: ReturnType<typeof setTimeout> | undefined;

    const stopStick = onStick("jump-menu", ({ x, y }) => {
      const menu = latest.current;
      if (waitingForCentre || (state && !menu.isOpen())) {
        // (Or the menu's been closed while it's pushed)
        state = null;
        waitingForCentre = x !== 0 || y !== 0;
        return;
      }
      if (!state && Math.hypot(x, y) < stickOpenAt) return;
      // Something else is using the menu, or it's covered
      if (!state && ((menu.isOpen() && !menu.isResting()) || useJumpMenuState.getState().holdList || useGlobalState.getState().thumbnailPanel)) return;

      if (!menu.isOpen()) menu.open();
      const pie = useJumpMenuState.getState().pie;
      if (!pie) return;
      const next = stickPie(state, { x, y }, { jumps: pie.jumps.length, rates: pie.rates.length }, performance.now());
      state = next.state;

      if (next.hit) {
        clearTimeout(restTimer);
        pointAtHit(next.hit, Math.atan2(y, x));
      } else {
        if (next.chosen) {
          // It's passed over others since, on its way back to the middle
          const { direction, index } = next.chosen;
          const angle = ((index + 0.5) * Math.PI) / pie.jumps.length - Math.PI / 2;
          pointAtHit({ zone: "inner", direction, option: next.chosen }, direction === "forwards" ? angle : Math.PI - angle);
        }
        menu.release();
        clearTimeout(restTimer);
        restTimer = setTimeout(() => {
          if (latest.current.isResting()) latest.current.close();
        }, restTime);
      }

      /** Point at part of the menu, with the light where a finger pointing there would be */
      function pointAtHit(hit: PieHit, angle: number) {
        const ring = hit.zone === "outer" ? pie!.geometry.outerRing : pie!.geometry.innerRing;
        menu.pointAtHit(hit, pointAt(ring.labels, (angle * 180) / Math.PI));
      }
    });
    const stopClose = onCloseMenu(() => latest.current.close());

    return () => {
      stopStick();
      stopClose();
      clearTimeout(restTimer);
    };
  }, [isCurrentVideo]);
}
