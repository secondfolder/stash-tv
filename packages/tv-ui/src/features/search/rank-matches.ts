import uFuzzy from "@leeoniya/ufuzzy";

/**
 * Ranking what a search found, of every kind together, by how well each matches what's typed. Stash decides what
 * matches: this only puts what it returned in order. uFuzzy works out how each word typed matches (a whole word, the
 * start of one or inside one), and the points below turn that into a score.
 *
 * @see docs/search.md § "Ranking"
 */

/** What's ranked by: what's known of a result, whatever kind it is */
export type RankedFields = {
  name: string;
  aliases?: string[];
  sceneCount?: number;
  favorite?: boolean;
  kind: "channel" | "filter" | "performer" | "tag" | "studio" | "scene";
  /** Whether the name is a file's, as the scene has no title */
  isFileName?: boolean;
};

export type RankedMatch<Item> = {
  item: Item;
  score: number;
  /** The alias it was ranked by, if one matches better than its name does */
  alias?: string;
  /** Whether what's typed is in its name or an alias. If not, Stash matched something else (e.g. a scene's details) */
  matchesName: boolean;
};

export const POINTS = {
  // For each word typed, averaged over them
  wholeWord: 80,
  wordStart: 65,
  insideWord: 40,
  /** The match starts the name. Less for a whole word: a whole last name goes just ahead of the start of a first name */
  firstWordStart: 10,
  firstWordWhole: 6,
  /** For each word not matching a whole one, once a space says the last word is finished */
  unfinishedWord: -12,

  // For the match as a whole
  exactName: 20,
  exactAlias: 6,
  /** For how much of the name was typed: all of it, or less in proportion */
  coverage: 6,
  alias: -9,

  // For what it is, small enough only to decide between similar matches
  scene: -8,
  fileName: -4,
  channel: 3,
  favorite: 2,
  /** For having many scenes: at most this, reached at `MANY_SCENES` */
  popularity: 4,
};

const MANY_SCENES = 500;

/** How many words typed are looked for in any order. With more, they must be in the order typed */
const MAX_WORDS_IN_ANY_ORDER = 5;

// Every alphabet's letters, not only the Latin ones uFuzzy matches by default
const fuzzy = new uFuzzy({
  unicode: true,
  interSplit: "[^\\p{L}\\d]+",
  intraSplit: "\\p{Ll}\\p{Lu}",
  intraBound: "\\p{L}\\d|\\d\\p{L}|\\p{Ll}\\p{Lu}",
  intraChars: "[\\p{L}\\d]",
  intraContr: "'\\p{L}{1,2}\\b",
});

/** Without accents or apostrophes, which don't matter to a match */
const normalize = (text: string) => uFuzzy.latinize(text).replace(/['’]/g, "");

/** The words in a text, in lower case. One in the middle of a word with a capital counts (e.g. "NightOwl" is two) */
function getWords(text: string) {
  return normalize(text)
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean);
}

/**
 * The words typed, as Stash's search reads them (its `ParseSearchString`): every one must match, except that either of
 * those beside an `or` (or `|`) can, and those starting with `-` leave things out, which Stash has already done. Each
 * list is one way to match: "red or blue hair" is "red hair" or "blue hair".
 */
function getAlternatives(query: string): string[][] {
  const typed = query.trim().split(/\s+/);
  // An `or` with nothing on one side is a word like any other
  const isOr = (index: number) => index > 0 && index < typed.length - 1 && /^(or|\|)$/i.test(typed[index]);
  let alternatives: string[][] = [[]];
  for (let index = 0; index < typed.length; index++) {
    const choices = [typed[index]];
    while (isOr(index + 1)) {
      choices.push(typed[index + 2]);
      index += 2;
    }
    if (choices.length === 1 && /^-./.test(choices[0])) continue;
    alternatives = alternatives.flatMap((words) => choices.map((choice) => [...words, ...getWords(choice)]));
  }
  return alternatives.filter((words) => words.length > 0);
}

/** Points for what a result is, whatever was typed */
function scoreFields({ kind, isFileName, sceneCount = 0, favorite }: RankedFields) {
  return (
    (kind === "scene" ? POINTS.scene : 0) +
    (isFileName ? POINTS.fileName : 0) +
    (kind === "channel" ? POINTS.channel : 0) +
    (favorite ? POINTS.favorite : 0) +
    // On a logarithmic scale, as 10 scenes rather than 1 says more than 210 rather than 201
    POINTS.popularity * Math.min(1, Math.log1p(sceneCount) / Math.log1p(MANY_SCENES))
  );
}

/** The results, the best matches for what's typed first. None are left out: those whose name doesn't match go last */
export function rankMatches<Item>(
  query: string,
  items: Item[],
  getFields: (item: Item) => RankedFields,
): RankedMatch<Item>[] {
  const lastWordFinished = /\s$/.test(query);
  const candidates = items.map((item) => ({ item, fields: getFields(item) }));
  const texts = candidates.flatMap((candidate) => [
    { candidate, text: candidate.fields.name, isAlias: false },
    ...(candidate.fields.aliases ?? []).map((text) => ({ candidate, text, isAlias: true })),
  ]);
  const haystack = texts.map(({ text }) => normalize(text));
  const best = new Map<Item, RankedMatch<Item>>();

  for (const words of getAlternatives(query)) {
    // The last argument is how many matches uFuzzy still describes: all of them
    const [, info] = fuzzy.search(haystack, words.join(" "), MAX_WORDS_IN_ANY_ORDER, Infinity);
    // Empty, whatever its type says, if no text turns out to match (e.g. "beach beach", with only one in each)
    const matchedTexts: uFuzzy.HaystackIdxs | undefined = info?.idx;
    if (!info || !matchedTexts) continue;
    matchedTexts.forEach((textIndex, matchIndex) => {
      const {
        candidate: { item, fields },
        text,
        isAlias,
      } = texts[textIndex];
      const wholeWords = info.terms[matchIndex];
      const wordStarts = Math.max(0, Math.min(words.length, info.interLft2[matchIndex]) - wholeWords);
      const insideWords = words.length - wholeWords - wordStarts;
      const startsName = info.start[matchIndex] === 0 && insideWords < words.length;
      const allWhole = wholeWords === words.length;
      const textWords = getWords(text);
      const isExact = textWords.join("") === words.join("");

      const score =
        (wholeWords * POINTS.wholeWord +
          wordStarts * POINTS.wordStart +
          insideWords * POINTS.insideWord +
          (startsName ? (allWhole ? POINTS.firstWordWhole : POINTS.firstWordStart) : 0) +
          (lastWordFinished && !allWhole ? POINTS.unfinishedWord : 0)) /
          words.length +
        (isExact ? (isAlias ? POINTS.exactAlias : POINTS.exactName) : 0) +
        POINTS.coverage * Math.min(1, words.join(" ").length / textWords.join(" ").length) +
        (isAlias ? POINTS.alias : 0) +
        scoreFields(fields);

      const previous = best.get(item);
      if (!previous || score > previous.score) {
        best.set(item, { item, score, alias: isAlias ? text : undefined, matchesName: true });
      }
    });
  }

  return (
    items
      .map((item) => best.get(item) ?? { item, score: 0, matchesName: false })
      // Ties stay in the order given
      .sort((a, b) => b.score - a.score)
  );
}

/**
 * Where each word typed is in a text, to show in bold, preferring a whole word, then the start of one, then inside one.
 * In order, none overlapping.
 */
export function findTypedWords(text: string, query: string): { start: number; end: number }[] {
  const lowerText = text.toLowerCase();
  // Lower case can be longer (e.g. "İ"), leaving nothing to line the positions up with
  if (lowerText.length !== text.length) return [];
  const isLetter = (character: string | undefined) => !!character && /[\p{L}\d]/u.test(character);
  const ranges: { start: number; end: number }[] = [];
  for (const typed of query.toLowerCase().split(/\s+/)) {
    const word = typed.replace(/^"|"$/g, "");
    if (!word || word.startsWith("-")) continue;
    let bestRange: { start: number; end: number; quality: number } | undefined;
    for (let start = lowerText.indexOf(word); start !== -1; start = lowerText.indexOf(word, start + 1)) {
      const end = start + word.length;
      if (ranges.some((range) => start < range.end && end > range.start)) continue;
      const quality = isLetter(lowerText[start - 1]) ? 0 : isLetter(lowerText[end]) ? 1 : 2;
      if (!bestRange || quality > bestRange.quality) bestRange = { start, end, quality };
    }
    if (bestRange) ranges.push({ start: bestRange.start, end: bestRange.end });
  }
  return ranges.sort((a, b) => a.start - b.start);
}
