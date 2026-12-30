import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../helpers/reduced-motion";

/**
 * A number from 0 to 1 easing to `on ? 1 : 0` over `duration` ms (for all of the way: less for part of it), easing
 * out, for a change of shape drawn in JavaScript (an SVG path, say), which CSS can't transition. Straight there with
 * reduced motion.
 */
export function useEasedValue(on: boolean, duration: number) {
  const [amount, setAmount] = useState(on ? 1 : 0);
  const amountRef = useRef(amount);
  amountRef.current = amount;
  useEffect(() => {
    const target = on ? 1 : 0;
    const from = amountRef.current;
    if (from === target) return;
    if (prefersReducedMotion()) {
      setAmount(target);
      return;
    }
    const start = performance.now();
    const length = duration * Math.abs(target - from);
    let frame: number;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / length);
      setAmount(from + (target - from) * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [on, duration]);
  return amount;
}
