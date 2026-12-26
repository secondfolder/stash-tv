import React, { useEffect, useMemo } from "react";
import { useLatest } from "react-use";
import { useFeedback } from "../components/FeedbackOverlay";
import { pieGeometry, pieHit, type PieHit } from "../helpers/jump-menu-geometry";
import type { Point } from "../helpers/viewport-rotation";
import { useGlobalState } from "../store/globalState";
import { useJumpMenuState, type JumpPie } from "../store/jumpMenuState";
import { jumpFeedback, type Jumps } from "./useJumps";
import type { Seeking } from "./useSeeking";

export type JumpMenu = ReturnType<typeof useJumpMenu>;

/**
 * What the jump menu does on a slide, whatever it's worked with (a press on the video, or a gamepad's stick): pointing
 * at a skim rate skims at it, and letting go on a jump jumps, leaving the menu open to jump again. Drawn by `JumpMenu`.
 *
 * @see docs/video-player.md § "The jump menu"
 */
export function useJumpMenu(options: {
  mediaItemId: string,
  isCurrentVideo: boolean,
  slideRef: React.RefObject<HTMLElement | null>,
  jumps: Jumps,
  seeking: Seeking,
}) {
  const latest = useLatest(options);
  const { isCurrentVideo } = options;

  const menu = useMemo(() => {
    // Whether it's skimmed since it was opened (or pressed again): the video then plays at 1x while no rate's pointed at
    let skimmed = false;
    // Whether the feedback overlay's showing what letting go would do, which has to be taken away again
    let showingTarget = false;

    const getPie = (): JumpPie | null => {
      const { pie } = useJumpMenuState.getState();
      return pie?.mediaItemId === latest.current.mediaItemId ? pie : null;
    };
    const update = (changes: Partial<JumpPie>) => {
      const pie = getPie();
      if (pie) useJumpMenuState.setState({ pie: { ...pie, ...changes } });
    };

    function hideTarget() {
      if (showingTarget) useFeedback.getState().setFeedback(null, { fade: false });
      showingTarget = false;
    }

    /** A point on the page from the pie's middle */
    function fromCentre(pie: JumpPie, { x, y }: Point): Point {
      const slide = latest.current.slideRef.current?.getBoundingClientRect();
      return { x: x - (slide?.x ?? 0) - pie.centre.x, y: y - (slide?.y ?? 0) - pie.centre.y };
    }

    function hitAt(pie: JumpPie, pointer: Point): PieHit {
      return pieHit(pointer, pie.geometry, { jumps: pie.jumps.length, rates: pie.rates.length });
    }

    /** Point at part of the menu: skim at a rate, or show what letting go on a jump would do */
    function pointAtHit(hit: PieHit, pointer: Point) {
      const pie = getPie();
      if (!pie) return;
      update({ hit, pointer, resting: false });
      const { seeking, jumps } = latest.current;
      const sign = hit.direction === "forwards" ? 1 : -1;
      if (hit.zone === "outer" && hit.option) {
        skimmed = true;
        seeking.seek(sign * pie.rates[hit.option.index]);
      } else if (skimmed) {
        // Out past the rates pauses, and back in plays at normal speed
        seeking.seek(hit.zone === "beyond" ? 0 : 1);
      }
      if (hit.zone === "inner" && hit.option) {
        useFeedback.getState().setFeedback(
          jumps.describeTarget(pie.jumps[hit.option.index], hit.direction),
          { hold: true },
        );
        showingTarget = true;
      } else if (showingTarget) {
        hideTarget();
        seeking.showSpeed();
      }
    }

    function close({ endSeek = true } = {}) {
      if (!getPie()) return;
      useJumpMenuState.setState({ pie: null });
      hideTarget();
      if (skimmed && endSeek) latest.current.seeking.end();
      skimmed = false;
    }

    /** Leave the menu open with only the jumps, for another */
    function rest() {
      update({ resting: true, hasClose: true, hit: null });
      hideTarget();
      if (skimmed) latest.current.seeking.end();
      skimmed = false;
    }

    return {
      isOpen: () => getPie() !== null,
      isResting: () => getPie()?.resting ?? false,
      /** Open the menu around a point on the page (the slide's middle by default) */
      open(point?: Point) {
        const { slideRef, jumps, mediaItemId } = latest.current;
        const slide = slideRef.current?.getBoundingClientRect();
        const jumpOptions = jumps.options();
        if (!slide) return;
        skimmed = false;
        useJumpMenuState.setState({
          pie: {
            mediaItemId,
            centre: point ? { x: point.x - slide.x, y: point.y - slide.y } : { x: slide.width / 2, y: slide.height / 2 },
            jumps: jumpOptions,
            rates: jumps.rates(),
            geometry: pieGeometry(jumpOptions),
            resting: false,
            hasClose: false,
            pointer: { x: 0, y: 0 },
            hit: null,
          },
        });
      },
      pointAtHit,
      /** Point at whatever's at a point on the page */
      pointAt(point: Point) {
        const pie = getPie();
        if (!pie) return;
        const pointer = fromCentre(pie, point);
        pointAtHit(hitAt(pie, pointer), pointer);
      },
      /** What's at a point on the page */
      hitAt(point: Point): PieHit | null {
        const pie = getPie();
        return pie && hitAt(pie, fromCentre(pie, point));
      },
      /**
       * Highlight a jump while the menu's resting, without the rest of the menu coming back, or its close button if
       * pressing there would close it
       */
      highlight(point: Point, { canClose }: { canClose: boolean }) {
        const pie = getPie();
        if (!pie) return;
        const pointer = fromCentre(pie, point);
        const hit = hitAt(pie, pointer);
        update({ pointer, hit: hit.zone === "inner" || (canClose && hit.zone === "centre") ? hit : null });
      },
      /** Let go: jump if it's on a jump (leaving the menu open to jump again), otherwise close */
      release() {
        const pie = getPie();
        if (!pie) return;
        const option = pie.hit?.zone === "inner" ? pie.hit.option : null;
        if (!option) return close();
        const { jumps } = latest.current;
        const jump = pie.jumps[option.index];
        const { name } = jumps.target(jump, option.direction);
        rest();
        jumps.jump(jump, option.direction);
        useFeedback.getState().setFeedback(jumpFeedback(jump, option.direction, name));
      },
      rest,
      close,
    };
  }, []);

  // It belongs to the slide it was opened on, whose seek ends with it (see useSeeking)
  useEffect(() => {
    if (!isCurrentVideo) menu.close({ endSeek: false });
  }, [isCurrentVideo]);
  useEffect(() => () => menu.close({ endSeek: false }), []);

  // A thumbnail panel takes its place
  const thumbnailPanelOpen = useGlobalState((state) => state.thumbnailPanel !== null);
  useEffect(() => {
    if (thumbnailPanelOpen) menu.close();
  }, [thumbnailPanelOpen]);

  return menu;
}
