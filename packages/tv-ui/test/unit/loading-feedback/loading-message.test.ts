import { describe, expect, it } from "vitest";
import {
  getLoadingMessage,
  type LoadingSituation,
} from "../../../src/features/playback/LoadingFeedback/loading-message";
import type { FailureCause } from "../../../src/features/playback/LoadingFeedback/failure-cause";

/** @see docs/video-player.md § "Loading messages" */

const situation = (changes: Partial<LoadingSituation> = {}): LoadingSituation => ({
  waited: 0,
  keepsStopping: false,
  fallingBehind: false,
  bufferedAhead: 0,
  seeking: false,
  slowSeekTo: null,
  noPictureFrom: null,
  keepingPlace: null,
  loweringToKeepUp: false,
  insteadOfOriginal: false,
  work: "none",
  chunks: "unknown",
  connection: "unknown",
  conversionReason: null,
  heavyToConvert: false,
  hasLowerQuality: true,
  hasAnotherVersion: true,
  canKeepPlace: true,
  canStartOver: false,
  failure: null,
  offline: false,
  ...changes,
});
const messageFor = (changes: Partial<LoadingSituation>) => getLoadingMessage(situation(changes));

describe("While waiting", () => {
  it("says nothing for the first 3 seconds, or while the video plays", () => {
    expect(messageFor({ waited: 2999, work: "re-encode", connection: "slow" })).toBeNull();
    expect(messageFor({ waited: 0 })).toBeNull();
  });

  it.each<[string, Partial<LoadingSituation>, string]>([
    ["nothing known", {}, "This video is still loading…"],
    ["nothing known of the connection, though it's converted", { work: "re-encode" }, "This video is still loading…"],
    ["an original, on a fast connection", { connection: "fast-enough" }, "This video is still loading…"],
    [
      "re-encoded, on a fast connection",
      { work: "re-encode", connection: "fast-enough" },
      "Stash is probably still converting this video",
    ],
    [
      "re-encoded, with chunks slow to start",
      { work: "re-encode", chunks: "server" },
      "Stash is probably still converting this video",
    ],
    [
      "repackaged, on a fast connection",
      { work: "repackage", connection: "fast-enough" },
      "Stash is probably still preparing this video",
    ],
    ["a slow connection", { connection: "slow" }, "Your connection to Stash seems slow"],
    [
      "a slow connection, and re-encoded",
      { work: "re-encode", connection: "slow" },
      "Your connection to Stash seems slow",
    ],
    ["both slow", { work: "re-encode", chunks: "both" }, "Your connection to Stash seems slow"],
  ])("with %s", (_, changes, text) => {
    expect(messageFor({ waited: 3000, ...changes })?.text).toBe(text);
  });

  it("offers buttons after 5 seconds", () => {
    expect(messageFor({ waited: 4999, work: "re-encode" })?.buttons).toEqual([]);
    expect(messageFor({ waited: 5000, work: "re-encode" })?.buttons).toEqual(["skip", "lower-quality"]);
  });

  it("offers a lower quality only if there's one and it may help", () => {
    expect(messageFor({ waited: 5000 })?.buttons).toEqual(["skip"]);
    expect(messageFor({ waited: 5000, connection: "slow" })?.buttons).toEqual(["skip", "lower-quality"]);
    expect(messageFor({ waited: 5000, work: "repackage", connection: "fast-enough" })?.buttons).toEqual(["skip"]);
    expect(messageFor({ waited: 5000, work: "re-encode", hasLowerQuality: false })?.buttons).toEqual(["skip"]);
  });

  it("adds that it's taking a while after 10 seconds", () => {
    expect(messageFor({ waited: 9999 })?.detail).toBeUndefined();
    expect(messageFor({ waited: 10_000 })?.detail).toBe("This is taking a while");
  });

  it("gives the reason for converting only when that's what it says it's doing", () => {
    const conversionReason = "WMV videos usually need converting to play in a browser";
    const converting = { waited: 3000, work: "re-encode", conversionReason } as const;
    expect(messageFor({ ...converting, connection: "fast-enough" })?.detail).toBe(conversionReason);
    expect(messageFor(converting)?.detail).toBeUndefined();
    expect(messageFor({ ...converting, connection: "slow" })?.detail).toBeUndefined();
  });

  it("blames the device when plenty is loaded", () => {
    expect(messageFor({ waited: 3000, bufferedAhead: 5 })?.text).toBe(
      "Your device seems to be struggling to play this video",
    );
  });
});

describe("When it keeps stopping", () => {
  it.each<[string, Partial<LoadingSituation>, string]>([
    [
      "chunks slow to start",
      { work: "re-encode", chunks: "server" },
      "Stash doesn't seem able to convert this video fast enough",
    ],
    ["chunks slow to arrive", { chunks: "connection" }, "This video is arriving too slowly for this quality"],
    ["a slow connection", { connection: "slow" }, "This video is arriving too slowly for this quality"],
    ["both", { work: "re-encode", chunks: "both" }, "This video is loading too slowly to play smoothly"],
    ["nothing known", { work: "re-encode" }, "This video is loading too slowly to play smoothly"],
    // A fast connection doesn't show that converting is what's slow
    [
      "only a fast connection known",
      { work: "re-encode", connection: "fast-enough" },
      "This video is loading too slowly to play smoothly",
    ],
  ])("with %s", (_, changes, text) => {
    // Shown while it plays as well, so its buttons can be used
    expect(messageFor({ keepsStopping: true, waited: 0, ...changes })).toMatchObject({ text, dismissible: true });
  });

  it("offers skipping first for an original that's most of the work to decode", () => {
    const converting = { keepsStopping: true, work: "re-encode" } as const;
    expect(messageFor(converting)?.buttons).toEqual(["lower-quality", "skip"]);
    expect(messageFor({ ...converting, heavyToConvert: true })?.buttons).toEqual(["skip", "lower-quality"]);
  });
});

describe("When it fails", () => {
  it.each<[FailureCause, string, string[]]>([
    ["missing-file", "Stash can't find this video's file", ["skip"]],
    ["conversion-timed-out", "Stash took too long to convert this video", ["try-again", "lower-quality", "skip"]],
    ["conversion-failed", "Stash couldn't convert this video", ["try-again", "skip"]],
    [
      "no-cache-folder",
      "Stash can't convert this video to this format because its cache folder isn't set",
      ["another-version", "skip"],
    ],
    ["not-converting", "Stash isn't able to convert videos at the moment", ["try-again", "skip"]],
    ["refused", "Stash refused to send this video", ["reload-page"]],
    ["unreachable", "Can't reach Stash", ["try-again"]],
    ["stopped-loading", "This video stopped loading", ["try-again", "skip"]],
    ["picked-stream", "This version of the video wouldn't play", ["another-version", "skip"]],
    ["unplayable", "This video wouldn't play", ["try-again", "skip"]],
    ["preview", "This preview wouldn't play", ["skip"]],
  ])("%s", (failure, text, buttons) => {
    // Whatever else is known
    expect(messageFor({ failure, keepsStopping: true, waited: 20_000 })).toMatchObject({ text, buttons });
  });

  it("says the user may be offline only when the browser does", () => {
    expect(messageFor({ failure: "unreachable" })?.detail).toBeUndefined();
    expect(messageFor({ failure: "unreachable", offline: true })?.detail).toBe("You may be offline");
  });
});

/** @see docs/video-player.md § "Videos that are slow to seek" */
describe("Getting to part of a video", () => {
  it("says it's the browser that's slow, whatever's loaded, and what can be done", () => {
    const slow = { waited: 4000, seeking: true, slowSeekTo: "9:00", bufferedAhead: 60, canStartOver: true };
    expect(messageFor(slow)).toEqual({
      text: "Your browser is slow to get to 9:00 in this video",
      buttons: ["keep-place", "from-start", "skip"],
    });
    expect(messageFor({ ...slow, canKeepPlace: false, canStartOver: false })?.buttons).toEqual(["skip"]);
  });

  it("says nothing until it's known whether that's what's slow, and never blames the device", () => {
    expect(messageFor({ waited: 3999, seeking: true, bufferedAhead: 60 })).toBeNull();
    expect(messageFor({ waited: 4000, seeking: true, bufferedAhead: 60 })?.text).toBe("This video is still loading…");
  });

  it("says why the quality's lower straight away, and offers the start if that's slow too", () => {
    const switched = { work: "re-encode", keepingPlace: "9:00", canStartOver: true } as const;
    expect(messageFor({ ...switched, waited: 0 })).toEqual({
      text: "Lowering the quality to get to 9:00 sooner",
      buttons: [],
    });
    expect(messageFor({ ...switched, waited: 11_999 })?.buttons).toEqual(["skip"]);
    expect(messageFor({ ...switched, waited: 12_000 })?.buttons).toEqual(["from-start", "skip"]);
  });

  it("offers the start after 12 seconds of any other wait, unless that's where it is", () => {
    expect(messageFor({ waited: 11_999, canStartOver: true })?.buttons).toEqual(["skip"]);
    expect(messageFor({ waited: 12_000, canStartOver: true })?.buttons).toEqual(["skip", "from-start"]);
    expect(messageFor({ waited: 12_000 })?.buttons).toEqual(["skip"]);
  });
});

/** @see docs/video-player.md § "Videos that fall behind" */
describe("Falling behind", () => {
  const behind = { fallingBehind: true, work: "re-encode" } as const;
  const stash = "Stash doesn't seem able to convert this video fast enough";

  it("blames Stash only if the connection's known to be fast enough", () => {
    expect(messageFor(behind)?.text).toBe("This video is loading too slowly to play smoothly");
    expect(messageFor({ ...behind, connection: "fast-enough" })?.text).toBe(stash);
    expect(messageFor({ ...behind, connection: "fast-enough", chunks: "neither" })?.text).not.toBe(stash);
    expect(messageFor({ ...behind, connection: "slow" })?.text).not.toBe(stash);
  });

  it("offers the original from its start if that's what it was switched from", () => {
    const switched = { ...behind, insteadOfOriginal: true, canStartOver: true, hasLowerQuality: false };
    expect(messageFor(switched)?.buttons).toEqual(["from-start", "skip"]);
    expect(messageFor({ ...switched, canStartOver: false })?.buttons).toEqual(["skip"]);
  });

  it("says why the quality's lower", () => {
    expect(messageFor({ work: "re-encode", loweringToKeepUp: true })?.text).toBe(
      "Lowering the quality to play this video smoothly",
    );
  });
});
