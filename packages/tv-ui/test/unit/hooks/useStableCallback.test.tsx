import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useStableCallback } from "../../../src/shared/hooks/useStableCallback";

/** @see docs/state-and-config.md § "Effects and their dependencies" */
it("stays the same function while running the latest render's callback", () => {
  const { result, rerender } = renderHook(
    ({ name }) => useStableCallback((greeting: string) => `${greeting} ${name}`),
    {
      initialProps: { name: "first" },
    },
  );
  const original = result.current;
  expect(original("hello")).toBe("hello first");
  rerender({ name: "second" });
  expect(result.current).toBe(original);
  expect(original("hello")).toBe("hello second");
});
