import React, { useEffect, useMemo } from "react";
import { useLatest } from "react-use";
import { useFeedback } from "../components/FeedbackOverlay";
import { holdListLayout, optionsThatFit, pressHit, slideHit, tapHit, type HoldListHit } from "../helpers/hold-list-geometry";
import type { JumpDirection } from "../helpers/jump-options";
import { onCloseMenu } from "../helpers/shortcut-actions/input";
import type { Point } from "../helpers/viewport-rotation";
import { useJumpMenuState, type HoldList } from "../store/jumpMenuState";
import { useMenuClosing, type HoldMenu } from "./hold-menu";
import { jumpFeedback, type Jumps } from "./useJumps";
import type { Seeking } from "./useSeeking";
import type { HoldListDemo } from "../store/gestureDemos";

/**
 * What the list opened by holding the video does. While it's held it's a list of speeds, from 1x where it was held:
 * sliding along it chooses one, and to either side plays or rewinds at it until let go of. The other way from the speeds
 * are two skip buttons: letting go on one changes it to a list of jumps that way, left open to tap, and tapping the
 * other then turns them round, as does swiping a jump the other way. Drawn by `HoldList`.
 *
 * @see docs/video-player.md § "The hold list"
 */
export function useHoldList(options: {
  mediaItemId: string,
  isCurrentVideo: boolean,
  slideRef: React.RefObject<HTMLElement | null>,
  jumps: Jumps,
  seeking: Seeking,
}): HoldMenu & { demo: HoldListDemo } {
  const latest = useLatest(options);
  const { isCurrentVideo } = options;

  const menu = useMemo(() => {
    // Whether it's skimmed since it was opened: the video then plays at 1x while it isn't pointed to a side
    let skimmed = false;
    // Where the list left open's being pressed, on the slide
    let pressedAt: Point | null = null;
    // Whether the feedback overlay's showing what letting go would do, which has to be taken away again
    let showingTarget = false;
    // Whether it's the guide showing how it's used, so the video stays where it is
    let isDemo = false;

    const getList = (): HoldList | null => {
      const { holdList } = useJumpMenuState.getState();
      return holdList?.mediaItemId === latest.current.mediaItemId ? holdList : null;
    };
    const setHit = (hit: HoldListHit | null) => {
      const holdList = getList();
      if (holdList) useJumpMenuState.setState({ holdList: { ...holdList, hit } });
    };

    /** A point on the page from the slide's top left */
    function onSlide({ x, y }: Point): Point {
      const slide = latest.current.slideRef.current?.getBoundingClientRect();
      return { x: x - (slide?.x ?? 0), y: y - (slide?.y ?? 0) };
    }

    /**
     * The jump or skip button at a point on the page (or that a press which has got there is on), if any: what a press
     * uses, rather than closing the list
     */
    function optionAt(list: HoldList, at: Point) {
      const hit = pressedAt ? pressHit(list.layout, pressedAt, onSlide(at), list.hit) : tapHit(list.layout, onSlide(at));
      return hit?.on === "close" ? null : hit;
    }

    /** The option at a point, unless it's a jump that goes nowhere that way (to a marker, with none), which isn't shown */
    function availableAt(list: HoldList, at: Point) {
      const hit = optionAt(list, at);
      if (hit?.on !== "row" || list.kind !== "jumps") return hit;
      return latest.current.jumps.hasTarget(list.jumps[hit.index], hit.direction ?? list.direction) ? hit : null;
    }

    function hideTarget() {
      if (showingTarget) useFeedback.getState().setFeedback(null, { fade: false });
      showingTarget = false;
    }

    function endSkim() {
      if (skimmed) latest.current.seeking.end();
      skimmed = false;
    }

    function close({ endSeek = true } = {}) {
      pressedAt = null;
      if (!getList()) return;
      useJumpMenuState.setState({ holdList: null });
      hideTarget();
      if (endSeek) endSkim();
      skimmed = false;
    }

    function rest() {
      pressedAt = null;
      setHit(null);
      hideTarget();
    }

    /** Change the list of speeds to one of jumps that way, the smallest where the video was held */
    function showJumps(direction: JumpDirection) {
      const list = getList();
      const slide = latest.current.slideRef.current?.getBoundingClientRect();
      if (!list || !slide) return;
      endSkim();
      const { mediaItemId, layout } = list;
      const jumps = optionsThatFit(latest.current.jumps.options().reverse(), layout.first, slide, layout.goes);
      useJumpMenuState.setState({
        holdList: {
          mediaItemId,
          kind: "jumps",
          jumps,
          direction,
          layout: holdListLayout(layout.first, slide, jumps.length, layout),
          hit: null,
        },
      });
    }

    const holdMenu: HoldMenu = {
      isResting: () => getList()?.kind === "jumps",
      open(at) {
        isDemo = false;
        const { slideRef, jumps, mediaItemId } = latest.current;
        const slide = slideRef.current?.getBoundingClientRect();
        if (!slide) return;
        skimmed = false;
        const point = onSlide(at);
        const rates = optionsThatFit([...jumps.rates(), 1].reverse(), point, slide);
        useJumpMenuState.setState({
          holdList: { mediaItemId, kind: "speeds", rates, layout: holdListLayout(point, slide, rates.length), hit: null },
        });
      },
      pointAt(at) {
        const list = getList();
        if (!list) return;
        const { seeking, jumps } = latest.current;
        if (list.kind === "jumps") {
          const hit = availableAt(list, at);
          setHit(hit);
          if (hit?.on === "row") {
            useFeedback.getState().setFeedback(jumps.describeTarget(list.jumps[hit.index], hit.direction ?? list.direction), { hold: true });
            showingTarget = true;
          } else {
            hideTarget();
          }
          return;
        }
        const hit = slideHit(list.layout, onSlide(at), list.hit);
        setHit(hit);
        if (isDemo) return;
        if (hit.on === "row" && hit.direction) {
          skimmed = true;
          const rate = list.rates[hit.index];
          // The list already says it's on 1x
          seeking.seek(hit.direction === "forwards" ? rate : -rate, { silent: rate === 1 });
        } else if (skimmed) {
          seeking.seek(1, { silent: true });
        }
      },
      whatsAt(at) {
        const list = getList();
        // (Pressing the gap left by a jump that isn't shown does nothing, rather than closing the list: it may have only
        // just gone)
        const hit = list && optionAt(list, at);
        if (!hit) return null;
        // Swiped to a side
        return hit.on === "row" && hit.direction ? "more" : "option";
      },
      press(at) {
        const list = getList();
        if (!list) return;
        setHit(availableAt(list, at));
        pressedAt = onSlide(at);
      },
      highlight(at, { canClose }) {
        const list = getList();
        if (!list) return;
        setHit(canClose ? tapHit(list.layout, onSlide(at)) : availableAt(list, at));
      },
      release() {
        const list = getList();
        if (!list) return;
        const { hit } = list;
        if (list.kind === "speeds") {
          if (hit?.on === "skip") showJumps(hit.direction);
          else close();
          return;
        }
        // Either way it's left open, for another jump
        rest();
        if (!hit || hit.on === "close") return;
        // A skip button or a swipe turns the jumps round
        const direction = hit.direction ?? list.direction;
        useJumpMenuState.setState({ holdList: { ...list, direction, hit: null } });
        if (hit.on !== "row") return;
        const { jumps } = latest.current;
        const jump = list.jumps[hit.index];
        const { name } = jumps.target(jump, direction);
        jumps.jump(jump, direction);
        useFeedback.getState().setFeedback(jumpFeedback(jump, direction, name));
      },
      rest,
      close,
    };
    const demo: HoldListDemo = {
      open(at) {
        holdMenu.open(at);
        isDemo = true;
      },
      pointAt: holdMenu.pointAt,
      release: holdMenu.release,
      isResting: holdMenu.isResting,
      close: () => close(),
    };
    return { ...holdMenu, demo };
  }, []);

  useMenuClosing(menu, isCurrentVideo);
  // Escape, or B on a gamepad, closes it, as it does the jump menu
  useEffect(() => isCurrentVideo ? onCloseMenu(() => menu.close()) : undefined, [isCurrentVideo]);

  return menu;
}
