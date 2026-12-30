/**
 * Builds the demo library's media from `media-library/sources.json`: downloads each film (once, cached), checks its
 * sha256, then cuts each clip from it and makes what Stash would have for it: the video, a screenshot, a preview, a
 * sprite and its thumbnails VTT. Writes the clips' facts (size, oshash, duration…) to `media-facts.json`, which the
 * demo's fixtures are built from.
 *
 * A clip is rebuilt only when it (or its film, or this script's `BUILD_VERSION`) changes. CI caches the output.
 *
 * Usage: `yarn website:media [--download-only]`
 *
 * @see docs/website.md § "The demo library"
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { oshashOfFile } from "mock-stash/src/fixtures";
import {
  MEDIA_BUILD_DIR,
  MEDIA_FACTS_FILE,
  MEDIA_LIBRARY_DIR,
  MEDIA_PUBLIC_DIR,
  SOURCES_CACHE_DIR,
} from "../media-library/paths";
import type { Clip, MediaFacts, MediaFactsFile, Sources } from "../media-library/types";

/** Bump to rebuild every clip after changing how they're made */
const BUILD_VERSION = 2;
/** The most a clip's shorter side is: 720p */
const MAX_SHORT_SIDE = 720;
/** Cloudflare's limit for one file of a Worker's static assets */
const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Stash's sprite: up to 81 thumbnails, 9 across, 160px wide */
const SPRITE_COLUMNS = 9;
const SPRITE_MAX_THUMBS = 81;
const SPRITE_THUMB_WIDTH = 160;
/** Stash's preview: 12 short pieces of the video, one after another */
const PREVIEW_PIECES = 12;
const PREVIEW_PIECE_SECONDS = 0.75;
/** A generic client name (no personal details), as Wikimedia asks automated clients for one */
const USER_AGENT = "stash-tv-website-media-build/1.0";

/** What each clip was built from, and its facts: outside the site's files */
const STAMPS_DIR = path.join(MEDIA_BUILD_DIR, "stamps");

const sources = JSON.parse(readFileSync(path.join(MEDIA_LIBRARY_DIR, "sources.json"), "utf-8")) as Sources;
const downloadOnly = process.argv.includes("--download-only");

function run(command: string, args: string[]): string {
  const result = spawnSync(command, args, { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new Error(`Couldn't run ${command} (is it installed?): ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed:\n${result.stderr}`);
  return result.stdout;
}

const ffmpeg = (args: string[]) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

/** Downloads a file, resuming where a dropped connection left off (long downloads from Wikimedia sometimes drop) */
async function download(url: string, destination: string) {
  const partial = `${destination}.part`;
  for (let attempt = 1; ; attempt++) {
    const have = existsSync(partial) ? statSync(partial).size : 0;
    try {
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT, ...(have ? { range: `bytes=${have}-` } : {}) },
      });
      if (response.status === 416) break;
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      const file = await open(partial, response.status === 206 ? "a" : "w");
      try {
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) await file.write(chunk);
      } finally {
        await file.close();
      }
      break;
    } catch (error) {
      if (attempt >= 6) throw new Error(`Couldn't download ${url}: ${error}`);
      console.warn(`  download interrupted (${error}), retrying`);
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
  renameSync(partial, destination);
}

const ensuredSources = new Map<string, Promise<string>>();

/** The film's downloaded file, downloading it first if need be, and checking it once per run */
function ensureSource(name: string): Promise<string> {
  let ensured = ensuredSources.get(name);
  if (!ensured) {
    ensured = downloadAndCheckSource(name);
    ensuredSources.set(name, ensured);
  }
  return ensured;
}

async function downloadAndCheckSource(name: string): Promise<string> {
  const source = sources.sources[name];
  if (!source) throw new Error(`sources.json has no source "${name}"`);
  mkdirSync(SOURCES_CACHE_DIR, { recursive: true });
  const file = path.join(SOURCES_CACHE_DIR, `${name}${path.extname(new URL(source.url).pathname)}`);
  if (!existsSync(file)) {
    console.log(`Downloading ${source.title}…`);
    await download(source.url, file);
  }
  const sha256 = await sha256Of(file);
  if (!source.sha256) {
    console.warn(`  ${name} has no sha256 in sources.json: its download's is ${sha256}`);
  } else if (sha256 !== source.sha256) {
    rmSync(file);
    throw new Error(
      `${name}'s download has sha256 ${sha256}, not sources.json's ${source.sha256}. It's been deleted: ` +
        "if Wikimedia has re-made the file, check it and update sources.json.",
    );
  }
  return file;
}

interface Probe {
  format: { duration: string; size: string; bit_rate: string };
  streams: { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string }[];
}

function probe(file: string): Probe {
  return JSON.parse(run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file])) as Probe;
}

/**
 * The video filter framing a clip: cropped to its shape, then scaled down to at most 720p, keeping its size even
 * (H.264 needs it)
 */
function framing(clip: Clip, source: { width: number; height: number }): string {
  const x = clip.cropX ?? 0.5;
  const cropWidth = { landscape: source.width, portrait: (source.height * 9) / 16, square: source.height }[clip.shape];
  const scale = Math.min(1, MAX_SHORT_SIDE / Math.min(cropWidth, source.height));
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const filters = [];
  if (clip.shape !== "landscape") {
    filters.push(`crop=${Math.floor(cropWidth)}:${source.height}:${Math.round((source.width - cropWidth) * x)}:0`);
  }
  filters.push(`scale=${even(cropWidth * scale)}:${even(source.height * scale)}`, "setsar=1");
  return filters.join(",");
}

const vttTime = (seconds: number) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23);

async function buildClip(clip: Clip, stamp: string): Promise<MediaFacts> {
  const sourceFile = await ensureSource(clip.source);
  const dir = path.join(MEDIA_PUBLIC_DIR, "media", "scenes", clip.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  console.log(`Building ${clip.id} (${clip.source}, ${clip.start}s for ${clip.duration}s, ${clip.shape})…`);

  const sourceVideo = probe(sourceFile).streams.find((s) => s.codec_type === "video")!;
  const stream = path.join(dir, "stream.mp4");
  ffmpeg([
    "-ss",
    String(clip.start),
    "-i",
    sourceFile,
    "-t",
    String(clip.duration),
    "-vf",
    framing(clip, { width: sourceVideo.width!, height: sourceVideo.height! }),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "24",
    "-maxrate",
    "3M",
    "-bufsize",
    "6M",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    // A keyframe every 2 seconds, so seeking is quick
    "-g",
    "48",
    "-keyint_min",
    "48",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    "-map_metadata",
    "-1",
    stream,
  ]);
  if (statSync(stream).size > MAX_FILE_BYTES) {
    throw new Error(`${clip.id}'s video is over Cloudflare's 25 MiB limit for a file: shorten it`);
  }

  const info = probe(stream);
  const video = info.streams.find((s) => s.codec_type === "video")!;
  const audio = info.streams.find((s) => s.codec_type === "audio");
  const duration = Number(info.format.duration);
  const [rateNumerator, rateDenominator] = (video.r_frame_rate ?? "24/1").split("/").map(Number);
  const frameRate = Math.round((rateNumerator / rateDenominator) * 100) / 100;
  const width = video.width!;
  const height = video.height!;
  const oshash = oshashOfFile(stream);

  ffmpeg([
    "-ss",
    String(duration * 0.3),
    "-i",
    stream,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    path.join(dir, "screenshot.jpg"),
  ]);

  const step = duration / PREVIEW_PIECES;
  ffmpeg([
    "-i",
    stream,
    "-an",
    "-vf",
    `select='lt(mod(t\\,${step.toFixed(3)})\\,${PREVIEW_PIECE_SECONDS})',setpts=N/FRAME_RATE/TB,scale=-2:240`,
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "28",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    path.join(dir, "preview.mp4"),
  ]);

  // The sprite and its VTT are named by the file's oshash, as Stash's are
  const thumbs = Math.min(SPRITE_MAX_THUMBS, Math.max(1, Math.floor(duration)));
  const interval = duration / thumbs;
  const thumbHeight = Math.round((SPRITE_THUMB_WIDTH * height) / width / 2) * 2;
  const rows = Math.ceil(thumbs / SPRITE_COLUMNS);
  const spritesDir = path.join(MEDIA_PUBLIC_DIR, "media", "sprites");
  mkdirSync(spritesDir, { recursive: true });
  ffmpeg([
    "-i",
    stream,
    "-vf",
    `fps=1/${interval.toFixed(4)},scale=${SPRITE_THUMB_WIDTH}:${thumbHeight},tile=${SPRITE_COLUMNS}x${rows}`,
    "-frames:v",
    "1",
    "-q:v",
    "4",
    path.join(spritesDir, `${oshash}_sprite.jpg`),
  ]);
  const cues = Array.from({ length: thumbs }, (_, i) => {
    const x = (i % SPRITE_COLUMNS) * SPRITE_THUMB_WIDTH;
    const y = Math.floor(i / SPRITE_COLUMNS) * thumbHeight;
    return (
      `${vttTime(i * interval)} --> ${vttTime(Math.min((i + 1) * interval, duration))}\n` +
      `${oshash}_sprite.jpg#xywh=${x},${y},${SPRITE_THUMB_WIDTH},${thumbHeight}`
    );
  });
  writeFileSync(path.join(spritesDir, `${oshash}_thumbs.vtt`), `WEBVTT\n\n${cues.join("\n\n")}\n`);

  const facts: MediaFacts = {
    size: statSync(stream).size,
    oshash,
    duration: Math.round(duration * 100) / 100,
    width,
    height,
    frameRate,
    bitRate: Number(info.format.bit_rate),
    videoCodec: video.codec_name,
    audioCodec: audio?.codec_name ?? "",
  };
  mkdirSync(STAMPS_DIR, { recursive: true });
  writeFileSync(path.join(STAMPS_DIR, `${clip.id}.json`), JSON.stringify({ stamp, facts }, null, 2));
  return facts;
}

function stampOf(clip: Clip): string {
  return createHash("sha256")
    .update(JSON.stringify({ BUILD_VERSION, clip, sha256: sources.sources[clip.source]?.sha256 }))
    .digest("hex");
}

async function main() {
  if (downloadOnly) {
    for (const name of Object.keys(sources.sources)) await ensureSource(name);
    return;
  }

  const facts: MediaFactsFile = {};
  for (const clip of sources.clips) {
    const stamp = stampOf(clip);
    const built = path.join(STAMPS_DIR, `${clip.id}.json`);
    const previous = existsSync(built)
      ? (JSON.parse(readFileSync(built, "utf-8")) as { stamp: string; facts: MediaFacts })
      : undefined;
    facts[clip.id] = previous?.stamp === stamp ? previous.facts : await buildClip(clip, stamp);
  }

  // Clips no longer in sources.json, and their sprites
  const scenesDir = path.join(MEDIA_PUBLIC_DIR, "media", "scenes");
  for (const id of existsSync(scenesDir) ? readdirSync(scenesDir) : []) {
    if (!facts[id]) rmSync(path.join(scenesDir, id), { recursive: true });
  }
  const spritesDir = path.join(MEDIA_PUBLIC_DIR, "media", "sprites");
  const oshashes = new Set(Object.values(facts).map((fact) => fact.oshash));
  for (const file of existsSync(spritesDir) ? readdirSync(spritesDir) : []) {
    if (!oshashes.has(file.split("_")[0])) rmSync(path.join(spritesDir, file));
  }

  // Stash's stand-in images for a tag, performer or studio without one of its own
  const defaultsDir = path.join(MEDIA_PUBLIC_DIR, "media", "defaults");
  mkdirSync(defaultsDir, { recursive: true });
  for (const file of readdirSync(path.join(MEDIA_LIBRARY_DIR, "defaults"))) {
    copyFileSync(path.join(MEDIA_LIBRARY_DIR, "defaults", file), path.join(defaultsDir, file));
  }

  mkdirSync(MEDIA_BUILD_DIR, { recursive: true });
  writeFileSync(MEDIA_FACTS_FILE, `${JSON.stringify(facts, null, 2)}\n`);
  console.log(`Media for ${sources.clips.length} clips is in ${path.relative(process.cwd(), MEDIA_BUILD_DIR)}`);
}

await main();
