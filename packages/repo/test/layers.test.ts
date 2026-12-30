import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";

/**
 * What tv-ui's folders may import from each other, where Biome's `noRestrictedImports` can't say it: it doesn't know a
 * type's import from any other, or which way round two features go.
 *
 * @see docs/architecture.md § "What may import what"
 */

const src = path.resolve(__dirname, "../../tv-ui/src");

type Import = { from: string; to: string; onlyTypes: boolean };

const importPattern =
  /\b(?:import|export)\s+(type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["'](\.[^"']+)["']|\bimport\(\s*["'](\.[^"']+)["']\s*\)/g;

/** Every import of one of tv-ui's files by another, as paths from `src` */
const imports: Import[] = fs
  .readdirSync(src, { recursive: true, encoding: "utf-8" })
  .map((file) => file.split(path.sep).join("/"))
  .filter((file) => /\.tsx?$/.test(file))
  .flatMap((file) =>
    [...fs.readFileSync(path.join(src, file), "utf-8").matchAll(importPattern)].map((match) => ({
      from: file,
      to: path.posix.join(path.posix.dirname(file), match[2] ?? match[3]),
      onlyTypes: !!match[1],
    })),
  );

const featureOf = (file: string) => /^features\/([^/]+)/.exec(file)?.[1];

describe("what tv-ui's folders import", () => {
  it("finds the imports there are to check", () => {
    expect(imports.length).toBeGreaterThan(1000);
    expect(new Set(imports.map(({ to }) => featureOf(to))).size).toBeGreaterThan(5);
  });

  it("takes only types from features into the config", () => {
    const wrong = imports.filter(
      ({ from, to, onlyTypes }) => from.startsWith("config/") && featureOf(to) && !onlyTypes,
    );
    expect(wrong).toEqual([]);
  });

  it("has no features that import each other, directly or through others", () => {
    const uses = new Map<string, Set<string>>();
    for (const { from, to } of imports) {
      const [user, used] = [featureOf(from), featureOf(to)];
      if (!user || !used || user === used) continue;
      uses.set(user, (uses.get(user) ?? new Set()).add(used));
    }
    // Take away features that use none of those left, until there are none, or only ones going round in a circle
    const left = new Set([...uses.keys()]);
    for (let before = -1; before !== left.size; ) {
      before = left.size;
      for (const feature of left) {
        if (![...uses.get(feature)!].some((used) => left.has(used))) left.delete(feature);
      }
    }
    const circular = imports
      .filter(
        ({ from, to }) => featureOf(from) !== featureOf(to) && left.has(featureOf(from)!) && left.has(featureOf(to)!),
      )
      .map(({ from, to }) => `${from} imports ${to}`);
    expect(circular).toEqual([]);
  });
});
