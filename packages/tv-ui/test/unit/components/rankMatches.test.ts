/**
 * Ranking what a search found, of every kind together, by how well each matches what's typed.
 *
 * @see docs/search.md § "Ranking"
 */

import { describe, expect, it } from "vitest";
import { findTypedWords, rankMatches, type RankedFields } from "../../../src/components/SearchPalette/rank-matches";

const performer = (name: string, sceneCount: number, aliases: string[] = [], favorite = false): RankedFields => ({
  kind: "performer",
  name,
  sceneCount,
  aliases,
  favorite,
});
const tag = (name: string, sceneCount: number, aliases: string[] = []): RankedFields => ({
  kind: "tag",
  name,
  sceneCount,
  aliases,
});
const studio = (name: string, sceneCount: number): RankedFields => ({ kind: "studio", name, sceneCount });
const scene = (name: string): RankedFields => ({ kind: "scene", name });

const library: RankedFields[] = [
  performer("Blue Harper", 212, ["Harper Blue"], true),
  performer("Jules Blu", 34),
  performer("Bluebell Reyes", 61),
  performer("Sable Blunt", 18),
  performer("Alex Reyes", 140, ["Lex Reyes"]),
  performer("Alexa Stone", 97),
  performer("Emma Stone-Leigh", 45),
  performer("Emma Stone", 120),
  performer("Zoë Marlow", 75),
  performer("Nova Lake", 52, ["Blu Nova"]),
  performer("Miles O'Brien", 21),
  performer("NightOwlNina", 9),
  performer("Ren Ito", 13, ["伊藤蓮"]),
  performer("Tara Wells", 10, [], true),
  performer("Tara West", 10),
  tag("Outdoor", 480),
  tag("Beach", 204, ["Seaside"]),
  tag("Sunset", 88, ["Golden Hour"]),
  tag("Kitchen", 59),
  tag("Workout", 41),
  tag("Close-up", 266),
  tag("Black & White", 29, ["B&W"]),
  tag("Night", 150),
  tag("Out of Focus", 7),
  tag("4K", 390),
  tag("Red Hair", 190),
  tag("Red Room", 3),
  studio("Sunset Pictures", 71),
  studio("Stonehouse", 19),
  studio("Provence Films", 12),
  scene("Sunset at the Beach"),
  scene("Beach Day with Jules Blu"),
  scene("A Night by the Lake"),
  scene("Beach Volleyball"),
  { kind: "scene", name: "jules_blu_rooftop_1080p.mp4", isFileName: true },
  { kind: "channel", name: "Favourites, shuffled" },
  { kind: "channel", name: "Sunset & beach" },
  { kind: "filter", name: "Unwatched" },
];

/** The names matching what's typed, the best first */
function rank(query: string) {
  return rankMatches(query, library, (fields) => fields)
    .filter(({ matchesName }) => matchesName)
    .map(({ item }) => item.name);
}

describe("rankMatches", () => {
  it.each([
    ["sunset", "Sunset", "an exact name goes ahead of longer ones, whatever their kind"],
    ["4k", "4K", "a very short exact name"],
    ["seaside", "Beach", "an exact alias"],
    ["stone emma", "Emma Stone", "words match in any order"],
    ["emma s", "Emma Stone", "the last word can be unfinished"],
    ["al re", "Alex Reyes", "every word can be unfinished"],
    ["emma stone", "Emma Stone", "the closer to the whole name typed, the higher"],
    ["zoe", "Zoë Marlow", "accents don't matter"],
    ["zoë", "Zoë Marlow", "nor do they when typed"],
    ["o'brien", "Miles O'Brien", "apostrophes don't matter"],
    ["close up", "Close-up", "a hyphen is the same as a space"],
    ["b&w", "Black & White", "symbols"],
    ["nina", "NightOwlNina", "a word starting with a capital in the middle of another"],
    ["伊藤", "Ren Ito", "alphabets other than the Latin one"],
    ["stoneh", "Stonehouse", "a close match of one kind goes ahead of a poor match of another"],
    ["rooftop", "jules_blu_rooftop_1080p.mp4", "a word in a file's name"],
    ["favourites", "Favourites, shuffled", "a channel"],
    ["volley", "Beach Volleyball", "the start of a later word"],
    ['"red hair"', "Red Hair", "quotes"],
  ])("puts the best match for %j first: %s (%s)", (query, first) => {
    expect(rank(query)[0]).toBe(first);
  });

  it.each([
    [
      "blu",
      "Jules Blu",
      "Blue Harper",
      "a whole last name goes ahead of the start of a first name, even a popular favourite's",
    ],
    ["alex", "Alex Reyes", "Alexa Stone", "a whole word goes ahead of a longer one starting with it"],
    ["out", "Outdoor", "Workout", "the start of a word goes ahead of the middle of one"],
    ["out", "Out of Focus", "Outdoor", "a better match goes ahead of something with far more scenes"],
    ["blu", "Jules Blu", "Nova Lake", "a name goes ahead of an alias"],
    ["jules blu", "Jules Blu", "Beach Day with Jules Blu", "a person goes ahead of the scenes naming them"],
    ["red", "Red Hair", "Red Room", "for the same match, the one with more scenes goes first"],
    ["tara we", "Tara Wells", "Tara West", "for the same match, a favourite goes first"],
  ])("for %j, puts %s above %s: %s", (query, above, below) => {
    const names = rank(query);
    expect(names).toEqual(expect.arrayContaining([above, below]));
    expect(names.indexOf(above)).toBeLessThan(names.indexOf(below));
  });

  it("takes a space after a word to mean it's finished", () => {
    // Its last word is "Blu", while "Bluebell" only starts with it
    const isTitleFirst = (query: string) =>
      rank(query).indexOf("Beach Day with Jules Blu") < rank(query).indexOf("Bluebell Reyes");

    expect(isTitleFirst("blu")).toBe(false);
    expect(isTitleFirst("blu ")).toBe(true);
  });

  it("gives the alias that matched, only when the name doesn't match as well", () => {
    const aliasOf = (query: string, name: string) =>
      rankMatches(query, library, (fields) => fields).find(({ item }) => item.name === name)?.alias;

    expect(aliasOf("golden", "Sunset")).toBe("Golden Hour");
    expect(aliasOf("blue", "Blue Harper")).toBeUndefined();
  });

  it("matches either side of an or, as Stash does", () => {
    expect(rank("kitchen or workout").sort()).toEqual(["Kitchen", "Workout"]);
    // Only the words beside it: red or black, and hair
    expect(rank("red or black hair")).toEqual(["Red Hair"]);
    // With nothing after it, it's a word like any other
    expect(rank("kitchen or")).toEqual([]);
  });

  it("ignores words left out with a minus, which Stash has already left out", () => {
    expect(rank("alexa -harper")).toEqual(["Alexa Stone"]);
  });

  it("finds nothing for a word typed more times than a name has it", () => {
    expect(rank("beach beach")).toEqual([]);
  });

  it("keeps what Stash matched by something else, last", () => {
    const ranked = rankMatches(
      "sunset",
      [scene("Matched by its details"), scene("Sunset at the Beach")],
      (fields) => fields,
    );

    expect(ranked.map(({ item, matchesName }) => [item.name, matchesName])).toEqual([
      ["Sunset at the Beach", true],
      ["Matched by its details", false],
    ]);
  });
});

describe("findTypedWords", () => {
  /** The text, with what's found in brackets */
  function mark(text: string, query: string) {
    return findTypedWords(text, query).reduceRight(
      (marked, { start, end }) => `${marked.slice(0, start)}[${marked.slice(start, end)}]${marked.slice(end)}`,
      text,
    );
  }

  it.each([
    ["Emma Stone", "stone em", "[Em]ma [Stone]"],
    ["The Blueprint of Blu", "blu", "The Blueprint of [Blu]"],
    ["Workout, Outdoors", "out", "Workout, [Out]doors"],
    ["Workout", "out", "Work[out]"],
    ["Black & White", '"black" -white', "[Black] & White"],
    ["Beach", "sunset", "Beach"],
  ])("in %j, finds the words of %j, preferring whole words, then the start of one", (text, query, marked) => {
    expect(mark(text, query)).toBe(marked);
  });
});
