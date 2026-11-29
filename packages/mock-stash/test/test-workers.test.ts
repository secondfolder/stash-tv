import { describe, expect, it } from "vitest";
import { e2eWorkers, testCoreCount, vitestWorkers } from "../src/test-workers";

/** @see docs/testing.md § "Parallelism" */
describe("test workers", () => {
  it("counts at least one core", () => {
    expect(testCoreCount()).toBeGreaterThanOrEqual(1);
  });

  it("gives Vitest four workers for every five cores", () => {
    expect(vitestWorkers(9)).toBe(7);
    expect(vitestWorkers(8)).toBe(6);
    expect(vitestWorkers(4)).toBe(3);
  });

  it("gives the E2E tests a worker for about every three cores", () => {
    expect(e2eWorkers(9)).toBe(3);
    expect(e2eWorkers(8)).toBe(3);
    expect(e2eWorkers(16)).toBe(5);
    expect(e2eWorkers(4)).toBe(1);
  });

  it("always gives at least one worker", () => {
    expect(vitestWorkers(1)).toBe(1);
    expect(e2eWorkers(1)).toBe(1);
  });
});
