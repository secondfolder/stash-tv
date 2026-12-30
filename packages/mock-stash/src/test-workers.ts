import os from "node:os";
import { execFileSync } from "node:child_process";

/**
 * How many workers the test suites run in parallel, worked out from the machine's free cores so a run uses most of
 * what's free but never all of it: a saturated machine makes the timing-sensitive tests fail for reasons unrelated to the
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
    const value = Number(
      execFileSync("sysctl", ["-n", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(),
    );
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * How much of the machine's CPU time is in use right now, from 0 to 1, sampled over `ms`. What's used off macOS.
 */
export function busyFraction(ms = 250): number {
  const before = os.cpus();
  // A synchronous sleep, as the test configs that call this are synchronous
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const after = os.cpus();
  let busy = 0;
  let total = 0;
  after.forEach((cpu, i) => {
    const previous = before[i];
    if (!previous) return;
    const times = Object.keys(cpu.times) as (keyof typeof cpu.times)[];
    const elapsed = times.reduce((sum, key) => sum + cpu.times[key] - previous.times[key], 0);
    total += elapsed;
    busy += elapsed - (cpu.times.idle - previous.times.idle);
  });
  return total > 0 ? Math.min(1, Math.max(0, busy / total)) : 0;
}

export type ProcessCpu = {
  /** The cores' worth of CPU it's using right now (macOS's `%cpu` / 100, which follows it within a second or two) */
  now: number;
  /** The CPU time it has used in all, in seconds */
  cpuTime: number;
  /** How long it has been running, in seconds */
  age: number;
};

/** How long counts as "sustained": what's kept the CPU busy for about this long counts in full */
const SUSTAINED_SECONDS = 60;

/**
 * The cores' worth of CPU kept busy by these processes over about the last minute, estimated from what each is using
 * now, what it has used on average over its life and how long it has been running, so it needs no waiting:
 * - A process counts for the smaller of its use now and its lifetime average, so one that's long been idle and has only
 *   just got busy counts for little.
 * - A process younger than a minute counts for only the share of the minute it has been running, so a brief spike from
 *   a new process counts for little.
 * - A process that has exited isn't listed, so a test run that's just finished doesn't count at all.
 *
 * ⚠️ A build made of many short-lived processes (a compiler per file) is undercounted, each process being young.
 *
 * macOS has nothing better: its load average counts runnable threads of every priority rather than CPU time, and
 * reads far higher than the CPU use (about 6 cores' worth on 10 cores 77% idle), and all it keeps of CPU time is a
 * total since boot, which needs two readings some time apart.
 */
export function sustainedCpuUse(processes: ProcessCpu[]): number {
  return processes.reduce((sum, { now, cpuTime, age }) => {
    if (age <= 0) return sum;
    const lifetimeAverage = cpuTime / age;
    return sum + Math.min(now, lifetimeAverage) * Math.min(1, age / SUSTAINED_SECONDS);
  }, 0);
}

/** Every process's CPU use, from `ps` (macOS's: elsewhere `%cpu` means something else) */
function macosProcesses(): ProcessCpu[] {
  const output = execFileSync("ps", ["-Ao", "%cpu=,cputime=,etime="], { encoding: "utf8" });
  return output
    .trim()
    .split("\n")
    .flatMap((line) => {
      const [cpu, cpuTime, age] = line.trim().split(/\s+/);
      if (!cpu || !cpuTime || !age) return [];
      return [{ now: Number(cpu) / 100, cpuTime: psSeconds(cpuTime), age: psSeconds(age) }];
    });
}

/** A `ps` duration (`[[dd-]hh:]mm:ss[.ss]`) in seconds */
export function psSeconds(duration: string): number {
  const [days, time] = duration.includes("-") ? duration.split("-") : ["0", duration];
  return Number(days) * 86400 + time.split(":").reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

/**
 * How much of the machine is kept busy by something else, from 0 to 1. On macOS, an estimate of the last minute (see
 * `sustainedCpuUse()`), which a brief spike or a test run that's just finished barely moves. Elsewhere, how busy it is
 * right now: Linux's `ps` gives only a lifetime average.
 */
export function sustainedBusyFraction(): number {
  if (process.platform === "darwin") {
    try {
      return Math.min(1, sustainedCpuUse(macosProcesses()) / os.availableParallelism());
    } catch {
      // Fall back to a sample
    }
  }
  return busyFraction();
}

/** The cores free for running tests: the machine's cores (see `testCoreCount()`) less the share kept busy */
export function freeTestCores(): number {
  return testCoreCount() * (1 - sustainedBusyFraction());
}

/** Vitest's workers: four for every five free cores, which leaves the rest of the machine room to breathe */
export function vitestWorkers(cores = freeTestCores()): number {
  return Math.max(1, Math.round(cores * 0.8));
}

/**
 * Playwright's E2E workers: each runs a Chromium decoding video, and they share the dev server and mock-stash, so a
 * worker takes about three cores' worth of room. Both 9 and 8 free cores get 3 workers.
 */
export function e2eWorkers(cores = freeTestCores()): number {
  return Math.max(1, Math.round(cores / 3));
}
