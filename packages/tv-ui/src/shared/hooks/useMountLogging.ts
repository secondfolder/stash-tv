import { useEffect } from "react";
import { useLatest } from "react-use";
import { useTvConfig } from "../../config/tvConfig";

const mountCounts = new Map<string, number>();

/** Log a component mounting (and how many times it has) and unmounting, with render debugging on */
export function useMountLogging(name: string) {
  const latestName = useLatest(name);
  useEffect(() => {
    const isOn = () => useTvConfig.getState().showDebuggingInfo.includes("render-debugging");
    const name = latestName.current;
    if (isOn()) {
      const timesMounted = mountCounts.get(name) ?? 0;
      console.log(`🔜 ${name} mounting${timesMounted ? ` (count: ${timesMounted})` : ""}`);
      mountCounts.set(name, timesMounted + 1);
    }
    return () => {
      if (isOn()) console.log(`🔚 ${name} unmounting`);
    };
  }, []);
}
