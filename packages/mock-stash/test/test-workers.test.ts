import { describe, expect, it } from "vitest";
import {
  busyFraction,
  e2eWorkers,
  psSeconds,
  sustainedBusyFraction,
  sustainedCpuUse,
  testCoreCount,
  vitestWorkers,
} from "../src/test-workers";

/** @see docs/testing.md § "Parallelism" */
describe("test workers", () => {
  it("counts at least one core", () => {
    expect(testCoreCount()).toBeGreaterThanOrEqual(1);
  });

  it("measures how busy the machine is as a fraction", () => {
    const busy = busyFraction(50);
    expect(busy).toBeGreaterThanOrEqual(0);
    expect(busy).toBeLessThanOrEqual(1);
  });

  it("measures how busy the machine is kept as a fraction", () => {
    const busy = sustainedBusyFraction();
    expect(busy).toBeGreaterThanOrEqual(0);
    expect(busy).toBeLessThanOrEqual(1);
  });

  describe("estimating the CPU kept busy over the last minute", () => {
    it("counts a process that's been busy for a while in full", () => {
      expect(sustainedCpuUse([{ now: 1, cpuTime: 90, age: 100 }])).toBeCloseTo(0.9);
    });

    it("counts little for a long-idle process that's only just got busy", () => {
      expect(sustainedCpuUse([{ now: 1, cpuTime: 36, age: 3600 }])).toBeCloseTo(0.01);
    });

    it("counts a process younger than a minute for the share of it that it's been running", () => {
      expect(sustainedCpuUse([{ now: 1, cpuTime: 2, age: 2 }])).toBeCloseTo(2 / 60);
    });

    it("adds up the processes", () => {
      expect(
        sustainedCpuUse([
          { now: 1, cpuTime: 100, age: 100 },
          { now: 0.5, cpuTime: 50, age: 100 },
        ]),
      ).toBeCloseTo(1.5);
    });
  });

  it("reads ps durations", () => {
    expect(psSeconds("0:01.50")).toBe(1.5);
    expect(psSeconds("01:02:03")).toBe(3723);
    expect(psSeconds("2-00:00:10")).toBe(172810);
  });

  it("gives Vitest four workers for every five free cores", () => {
    expect(vitestWorkers(9)).toBe(7);
    expect(vitestWorkers(8)).toBe(6);
    expect(vitestWorkers(4)).toBe(3);
  });

  it("gives the E2E tests a worker for about every three free cores", () => {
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
