import os from "node:os";
import { execFileSync } from "node:child_process";

/**
 * How many workers the test suites run in parallel, worked out from the machine's cores so a run uses most of the
 * machine but never all of it: a saturated machine makes the timing-sensitive tests fail for reasons unrelated to the
 * code. Passing a count yourself (`--maxWorkers=<n>` to Vitest, `E2E_WORKERS=<n>` to the E2E tests) still wins.
 *
 * Kept free of the server's code: test configs import it.
 *
 * @see docs/testing.md § "Parallelism"
 */

/** How much an efficiency core counts for against a performance core: they're far slower */
const EFFICIENCY_CORE_WEIGHT = 0.5;

/**
 * How many cores the machine has for running tests. On Apple silicon the efficiency cores count for half a performance
 * core each, as they're far slower and a test given one runs late (8 performance + 2 efficiency cores count as 9, 6 + 4
 * as 8). Everywhere else (Linux, Intel Macs) every core Node can use counts in full.
 */
export function testCoreCount(): number {
  if (process.platform === "darwin") {
    // Apple silicon's performance and efficiency cores. Intel Macs have no such keys, and fall through.
    const performance = sysctlNumber("hw.perflevel0.physicalcpu");
    const efficiency = sysctlNumber("hw.perflevel1.physicalcpu") ?? 0;
    if (performance) return performance + efficiency * EFFICIENCY_CORE_WEIGHT;
  }
  return os.availableParallelism();
}

function sysctlNumber(name: string): number | null {
  try {
    const value = Number(execFileSync("sysctl", ["-n", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Vitest's workers: four for every five cores, which leaves the rest of the machine room to breathe */
export function vitestWorkers(cores = testCoreCount()): number {
  return Math.max(1, Math.floor(cores * 0.8));
}

/**
 * Playwright's E2E workers: each runs a Chromium decoding video, and they share the dev server and mock-stash, so a
 * worker takes about three cores' worth of room. Both 9 and 8 cores get 3 workers.
 */
export function e2eWorkers(cores = testCoreCount()): number {
  return Math.max(1, Math.round(cores / 3));
}
