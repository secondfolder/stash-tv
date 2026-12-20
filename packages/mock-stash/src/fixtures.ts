import { closeSync, openSync, readSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDefaultFixtureRecords, type MediaFileFacts } from "./fixture-records";
import type { Fixtures } from "./types";

export { MEDIA_SPECS, mediaFileFor, type MediaSpec } from "./fixture-records";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MEDIA_DIR = path.resolve(here, "media");

function fileSize(name: string): number {
  try {
    return statSync(path.join(MEDIA_DIR, name)).size;
  } catch {
    return 100_000;
  }
}

/**
 * The file's oshash, as Stash computes it: its size plus every 64-bit little-endian word of its first and last 64KiB,
 * wrapping at 64 bits, as 16 hex digits. Stash names a scene's sprite and thumbnails VTT by it.
 */
export function oshash(name: string): string {
  try {
    return oshashOfFile(path.join(MEDIA_DIR, name));
  } catch {
    return `oshash-${name}`;
  }
}

/** `oshash()` of a file anywhere, by its path (the website's media build uses it for its clips) */
export function oshashOfFile(file: string): string {
  const chunkSize = 64 * 1024;
  const size = statSync(file).size;
  const descriptor = openSync(file, "r");
  try {
    let hash = BigInt(size);
    for (const offset of [0, Math.max(0, size - chunkSize)]) {
      const buffer = Buffer.alloc(chunkSize);
      readSync(descriptor, buffer, 0, chunkSize, offset);
      for (let i = 0; i < chunkSize; i += 8) hash = BigInt.asUintN(64, hash + buffer.readBigUInt64LE(i));
    }
    return hash.toString(16).padStart(16, "0");
  } finally {
    closeSync(descriptor);
  }
}

/** A media fixture's facts, read from its file in `MEDIA_DIR` */
export function mediaFileFacts(name: string): MediaFileFacts {
  return { size: fileSize(name), oshash: oshash(name) };
}

/** The default fixture set (see `createDefaultFixtureRecords()`), with its media files' facts read from them */
export function createDefaultFixtures(): Fixtures {
  return createDefaultFixtureRecords(mediaFileFacts);
}
