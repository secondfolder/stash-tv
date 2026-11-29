import { useEffect, useMemo, useState } from "react";
import "./useOverflowIndicators.css";
import { useResizeObserver } from "./useResizeObserver";

type ScrollClasses = "top-overflowing" | "bottom-overflowing" | "indicators-on-overflow" | "overflowing";

export default function useOverflowIndicators(stackElmRef: React.MutableRefObject<HTMLElement | null>) {
  const [isOverflowingTop, setIsOverflowingTop] = useState<boolean>(false);
  const [isOverflowingBottom, setIsOverflowingBottom] = useState<boolean>(false);
  const stackScrollClasses = useMemo<ScrollClasses[]>(() => {
    const classes: ScrollClasses[] = ["indicators-on-overflow"];
    if (isOverflowingTop) classes.push("top-overflowing");
    if (isOverflowingBottom) classes.push("bottom-overflowing");
    // if (isOverflowingTop || isOverflowingBottom) classes.push("overflowing");
    return classes;
  }, [isOverflowingTop, isOverflowingBottom]);

  function handleStackScroll(event: Event) {
    const target = event.currentTarget;
    if (!target || !(target instanceof HTMLElement)) return;
    updateStackScrollClasses(target);
  }

  useEffect(() => {
    if (!stackElmRef.current) return;
    stackElmRef.current.addEventListener("scroll", handleStackScroll);
    return () => {
      stackElmRef.current?.removeEventListener("scroll", handleStackScroll);
    };
  }, [stackElmRef.current]);

  useResizeObserver(() => stackElmRef.current, () => {
    if (stackElmRef.current) updateStackScrollClasses(stackElmRef.current);
  }, { deps: [stackElmRef.current] });

  function updateStackScrollClasses(element: HTMLElement) {
    const style = getComputedStyle(element);
    const overflow = element.scrollHeight - element.clientHeight;
    const scrolled = Math.abs(element.scrollTop);
    const scrolledFromTop = style.flexDirection?.includes('reverse') ? overflow - scrolled : scrolled;
    // Only its padding being scrolled out of view hides nothing. When buttons shrink to fit a short stack (e.g. in forced
    // landscape) they can overflow it by a few pixels of its padding, which would otherwise show the fades.
    const hiddenTop = scrolledFromTop - parseFloat(style.paddingTop);
    const hiddenBottom = overflow - scrolledFromTop - parseFloat(style.paddingBottom);
    // Allow a pixel for rounding
    setIsOverflowingTop(hiddenTop > 1);
    setIsOverflowingBottom(hiddenBottom > 1);
  }

  return stackScrollClasses
}
