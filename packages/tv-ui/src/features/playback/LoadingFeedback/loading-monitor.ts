import type { VideoJsPlayer } from "video.js";
import TextUtils from "stash-ui/dist/src/utils/text";
import {
  getSelectedVideoSource,
  getVideoSources,
  isDirectStream,
  isStreamPicked,
  playSceneStreamFrom,
  switchSceneStream,
  type VideoSource,
} from "../ScenePlayer/video.js/source-selector-access";
import { usesSafarisPlayer } from "../../../shared/helpers/usesSafarisPlayer";
import { chunkSeconds, judgeChunks, onChunk, type Chunk } from "./chunk-timings";
import { judgeConnection, noteConnectionSpeed, watchForNetworkChanges } from "./connection-speed";
import { findFailureCause, type FailureCause } from "./failure-cause";
import { KeepingUp } from "./keeping-up";
import { getLighterStream, getStreamToKeepUp, shareOfTime } from "./lighter-stream";
import { getLoadingMessage, type LoadingMessage } from "./loading-message";
import { getLowerQuality, getStreamSize } from "./lower-quality";
import { median } from "./median";
import { getServerSpeed, noteServerSpeed } from "./server-speed";
import { isSlowSeek, nearby } from "./slow-seek";
import {
  getConversionReason,
  getOriginalBitrate,
  getStreamWork,
  isHeavyToConvert,
  type OriginalFile,
} from "./stream-work";

export type MonitoredVideo = {
  sceneId: string;
  file: OriginalFile | undefined;
  /** Where Stash sends the file as it is */
  directUrl: string | null;
  isPreview: boolean;
};

export type LoadingFeedbackState = { message: LoadingMessage; lowerQuality: string | null };

const checkEvery = 500;
/** A stop only counts once the video's played this long, so not as part of starting */
const settledAfter = 1000;
/** A video isn't said to have stopped for less than this */
const shortestStop = 600;
/** A seek of less than this, in seconds, isn't going anywhere */
const samePlace = 0.25;
const stopsCountedFor = 30_000;
const stopsUntilRepeated = 2;
const smoothAfter = 10_000;
/** Each message stays at least this long before another replaces it */
const shortestMessage = 2000;
/** With no new frame for this long since it started playing, there's no picture */
const noPictureAfter = 2000;
/** With less than this loaded, in seconds, a stopped video is waiting for more */
const littleBuffered = 1;
/** How much of an MP4 that it's converting Stash sends at once: as far as the next keyframe */
const framesPerBlock = 250;
/** Stash gives up on converting a chunk after 15 seconds */
const chunkTimeout = 14_000;

const monitors = new Set<LoadingMonitor>();

/**
 * Watches a slide's player for why it isn't playing.
 *
 * It's told by where the video is, rather than by the player's events: a video being loaded doesn't say it's waiting in
 * every browser, and Stash's player fires `pause` and `seeking` itself when it loads a stream from somewhere else.
 *
 * @see docs/video-player.md § "Loading feedback"
 */
export class LoadingMonitor {
  private current = false;
  private message: LoadingFeedbackState | null = null;
  private messageSince = 0;

  /** Where the video was when last checked, and when that was. Null if it's since been moved, or wasn't playing */
  private lastTime: number | null = null;
  private lastCheckedAt = 0;
  /** Where the player says the video is, which for a stream started part way through isn't where its `<video>` does */
  private position: number | null = null;
  private waitingSince: number | null = null;
  /** How many times more of the video has arrived during this wait */
  private arrivals = 0;
  /** Where the browser's slow to get to during this wait, in the video's own time */
  private slowSeekTo: number | null = null;
  /** Where it's going on from with a stream that should get there sooner, until it plays */
  private keepingPlace: { position: number; time: number; toKeepUp: boolean } | null = null;
  /** The label of the stream it was switched to as the original was slow to seek, rather than one the user picked */
  private switchedTo: string | null = null;
  private readonly keepingUp = new KeepingUp();
  /** How fast the stream's arriving, where 1 is as fast as it's meant to play, if that's too slow */
  private behindAt: number | null = null;
  private playingSince: number | null = null;
  /** How things were when it started playing, and whether there's been a new frame since */
  private started: { at: number; place: Place; frames: number; hasPicture: boolean } | null = null;
  /** Where it's played from without a picture */
  private noPictureFrom: Place | null = null;
  private stopCounted = false;
  private stops: number[] = [];
  private keepsStopping = false;
  private dismissed = false;

  /** When what's loading was last asked for afresh: chunks from before say nothing about it */
  private startedAt = performance.now();
  private chunks: Chunk[] = [];
  private chunkFailures = new Map<number, { count: number; timedOut: boolean }>();
  private loaded: { at: number; end: number }[] = [];

  private failure: FailureCause | null = null;
  private failureCheck = 0;
  private failureBeingFound = false;
  /** The label of the stream being loaded or played */
  private stream: string | undefined;
  /** The labels of streams that wouldn't play */
  private failedStreams = new Set<string>();
  /** The stream a lower quality was picked over, to go back to if that won't play */
  private higherQuality: VideoSource | null = null;

  private readonly interval: ReturnType<typeof setInterval>;
  private readonly stopListening: () => void;

  constructor(
    private readonly player: VideoJsPlayer,
    private readonly video: MonitoredVideo,
    private readonly onChange: (state: LoadingFeedbackState | null) => void,
  ) {
    monitors.add(this);
    watchForNetworkChanges();
    player.on("seeking", this.handleSeeking);
    player.on("loadstart", this.handleLoadStart);
    player.on("error", this.handleError);
    player.on("progress", this.handleProgress);
    this.stream = getSelectedVideoSource(player)?.fullStashLabel;
    this.interval = setInterval(this.check, checkEvery);
    const stopChunks = onChunk(this.handleChunk);
    this.stopListening = () => {
      stopChunks();
      clearInterval(this.interval);
      if (player.isDisposed()) return;
      player.off("seeking", this.handleSeeking);
      player.off("loadstart", this.handleLoadStart);
      player.off("error", this.handleError);
      player.off("progress", this.handleProgress);
    };
  }

  dispose() {
    monitors.delete(this);
    this.failureCheck++;
    this.stopListening();
  }

  setCurrent(current: boolean) {
    if (this.current === current) return;
    this.current = current;
    // The time it's been waited for is from when it's shown
    this.endWait();
    if (!current) {
      this.stops = [];
      this.keepsStopping = false;
    }
    this.check();
  }

  /* --------------------------------- Buttons -------------------------------- */

  dismiss() {
    this.dismissed = true;
    this.behindAt = null;
    this.noPictureFrom = null;
    this.keepsStopping = false;
    this.check();
  }

  playLowerQuality() {
    const lower = this.getLowerQuality();
    const playing = getSelectedVideoSource(this.player);
    if (!lower) return;
    this.higherQuality = playing;
    this.switchTo(lower);
  }

  playAnotherVersion() {
    const other = this.getAnotherVersion();
    if (other) this.switchTo(other);
  }

  /** Goes on from the same place in a stream that Stash converts, which the browser has nothing to look for in */
  keepPlace() {
    const lighter = this.getLighterStream();
    if (lighter) this.goOnWith(lighter.source, { toKeepUp: false });
  }

  private goOnWith(source: VideoSource, { toKeepUp, from }: { toKeepUp: boolean; from?: Place }) {
    const place = from ?? this.getPlace();
    if (!place) return;
    this.higherQuality = getSelectedVideoSource(this.player);
    const keepingPlace = { ...place, toKeepUp };
    this.switchTo(source, (source) => playSceneStreamFrom(this.player, source, keepingPlace.position));
    this.switchedTo = source.fullStashLabel;
    this.keepingPlace = keepingPlace;
    this.check();
  }

  private getPlace(): Place | null {
    const element = this.getVideoElement();
    return element && { position: this.player.currentTime(), time: element.currentTime };
  }

  /** Whether it's still playing what it was switched to, rather than something the user's picked since */
  private isInsteadOfOriginal() {
    return this.switchedTo !== null && this.switchedTo === getSelectedVideoSource(this.player)?.fullStashLabel;
  }

  private switchTo(source: VideoSource, change = (source: VideoSource) => switchSceneStream(this.player, source)) {
    this.stops = [];
    this.keepsStopping = false;
    this.failure = null;
    this.keepingPlace = null;
    this.switchedTo = null;
    this.stopWatching();
    this.lastTime = null;
    this.endWait();
    change(source);
    this.check();
  }

  private getLighterStream() {
    return this.video.isPreview
      ? null
      : getLighterStream(getVideoSources(this.player), this.failedStreams, this.video.file, getServerSpeed());
  }

  private getLowerQuality() {
    const playing = this.video.isPreview ? null : getSelectedVideoSource(this.player);
    return (
      playing &&
      (this.getStreamToKeepUp(playing) ??
        getLowerQuality(playing, getVideoSources(this.player), this.failedStreams, this.video.file))
    );
  }

  private getStreamToKeepUp(playing: VideoSource) {
    if (!this.behindAt) return null;
    return getStreamToKeepUp(playing, this.behindAt, getVideoSources(this.player), this.failedStreams, this.video.file);
  }

  /** The first stream in another format that hasn't failed. In the same one it would most likely fail as well */
  private getAnotherVersion() {
    if (this.video.isPreview) return null;
    const playing = getSelectedVideoSource(this.player);
    return (
      getVideoSources(this.player).find(
        ({ fullStashLabel, format }) => !this.failedStreams.has(fullStashLabel) && format !== playing?.format,
      ) ?? null
    );
  }

  /* -------------------------------- Listening ------------------------------- */

  /** What's loading now was only just asked for, whether by the user or the player, so what came before doesn't count */
  private startAfresh = () => {
    this.startedAt = performance.now();
    this.lastTime = null;
    this.endWait();
    this.keepingUp.startAfresh();
    this.playingSince = null;
    this.noPictureFrom = null;
    this.stopCounted = true;
    this.chunks = [];
    this.loaded = [];
  };

  private stopWatching() {
    this.keepingUp.startAfresh();
    this.behindAt = null;
    this.noPictureFrom = null;
  }

  private endWait() {
    this.waitingSince = null;
    this.arrivals = 0;
    this.slowSeekTo = null;
  }

  private handleProgress = () => {
    this.arrivals++;
  };

  private handleSeeking = () => {
    const position = this.player.currentTime();
    // Browsers and Stash's player seek to where the video already is as it starts, which changes nothing
    const moved = this.position === null || Math.abs(position - this.position) > samePlace;
    this.position = position;
    // Switching stream puts it back where it was
    if (!moved || (this.keepingPlace && Math.abs(position - this.keepingPlace.position) <= samePlace)) return;
    this.keepingPlace = null;
    this.startAfresh();
  };

  private handleLoadStart = () => {
    // The user's still waiting for the same video when the player tries another stream because one wouldn't play
    const { waitingSince } = this;
    this.startAfresh();
    this.waitingSince = waitingSince;
    // An HLS stream whose playlist fails says it's starting to load after that, which clears the player's error
    this.noteStream(getSelectedVideoSource(this.player)?.fullStashLabel);
  };

  private noteStream(stream: string | undefined) {
    if (stream === this.stream) return;
    this.stream = stream;
    this.stopWatching();
    this.chunkFailures.clear();
    this.clearFailure();
  }

  /**
   * The player tries a chunk that fails again for ever, without saying anything's wrong. So the video's failed once
   * it's run out of what it loaded before that, if the chunk's failed more than once.
   */
  private checkForFailedChunk(element: HTMLVideoElement) {
    if (this.failure || this.failureBeingFound || getBufferedEnd(element) - element.currentTime >= littleBuffered)
      return;
    const failed = [...this.chunkFailures.values()].find(({ count }) => count >= 2);
    if (failed) this.findFailure({ errorCode: null, chunksTimedOut: failed.timedOut });
  }

  private handleError = () => {
    const error = this.player.error();
    // Unloading a slide that isn't current clears its source, which is an error to the browser
    if (!error || this.player.loadingCanceled?.()) return;
    // Stash's source selector was told first, and has gone on to the next stream if it's going to
    const stream = getSelectedVideoSource(this.player)?.fullStashLabel;
    if (stream === this.stream) {
      this.findFailure({ errorCode: error.code });
      return;
    }
    if (this.stream) this.failedStreams.add(this.stream);
    // Noted now, as the next stream can fail before it says it's starting to load
    this.noteStream(stream);
  };

  private handleChunk = (chunk: Chunk) => {
    if (chunk.sceneId !== this.video.sceneId || chunk.requestedAt < this.startedAt) return;
    if (chunk.failed) {
      const count = (this.chunkFailures.get(chunk.index)?.count ?? 0) + 1;
      const timedOut = chunk.wait !== null && chunk.wait >= chunkTimeout;
      this.chunkFailures.set(chunk.index, { count, timedOut });
      return;
    }
    this.chunkFailures.delete(chunk.index);
    this.chunks = [...this.chunks.slice(-9), chunk];
    if (!chunk.bytes || chunk.download === null) return;
    const slow = chunk.download > chunkSeconds * 1000;
    if (slow && this.isAnotherLoading()) return;
    noteConnectionSpeed({
      // One that arrived all at once took less time than the browser measures
      bitsPerSecond: (chunk.bytes * 8 * 1000) / Math.max(chunk.download, 20),
      atLeast: !slow,
    });
  };

  /** Another slide's video loading shares the connection, so how slowly this one loads doesn't show how slow it is */
  private isAnotherLoading() {
    return [...monitors].some(
      (other) => other !== this && other.getVideoElement()?.networkState === HTMLMediaElement.NETWORK_LOADING,
    );
  }

  /** The `<video>`, or null while it's playing on a Chromecast */
  private getVideoElement(): HTMLVideoElement | null {
    if (this.player.isDisposed()) return null;
    const element = this.player.tech(true)?.el();
    return element instanceof HTMLVideoElement ? element : null;
  }

  /* -------------------------------- Checking -------------------------------- */

  private check = () => {
    const element = this.getVideoElement();
    if (!element) return this.show(null);
    const now = performance.now();

    const playing = this.current && !document.hidden && !this.player.paused() && !this.player.ended();
    if (!playing) {
      this.lastTime = null;
      this.endWait();
      this.keepingUp.startAfresh();
      this.playingSince = null;
      this.stopCounted = true;
      this.loaded = [];
      // One that's failed may be paused, but there's still something to say
      return this.show(this.current && this.failure ? this.getMessage(element, now) : null);
    }

    this.checkMovement(element, now);
    this.checkSpeed(element, now);
    if (this.checkForSlowSeek(element, now) || this.checkForNoPicture(element, now)) return;
    if (this.checkForFallingBehind(element, now)) return;
    this.show(this.getMessage(element, now));
  };

  /** @returns Whether it's gone on to another stream because of it */
  private checkForSlowSeek(element: HTMLVideoElement, now: number) {
    // It stays so for the rest of the wait, as everything can have loaded by the time it gets there
    if (this.slowSeekTo !== null || this.waitingSince === null || !this.isSeekingOriginal(element)) return false;
    if (!isSlowSeek(element, now - this.waitingSince, this.arrivals)) return false;
    this.slowSeekTo = element.currentTime;
    return this.leaveOriginal();
  }

  /**
   * Firefox can play on with the sound and no picture, if it's given up on finding somewhere to start decoding from.
   *
   * @returns Whether it's gone on to another stream because of it
   */
  private checkForNoPicture(element: HTMLVideoElement, now: number) {
    const source = getSelectedVideoSource(this.player);
    // Safari can go a long while without counting the frames it's showing
    if (usesSafarisPlayer() || this.video.isPreview || !source || !isDirectStream(source) || !element.videoWidth)
      return false;
    const frames = element.getVideoPlaybackQuality?.().totalVideoFrames;
    const place = this.getPlace();
    if (frames === undefined || !place || this.playingSince === null) return false;
    if (this.started?.at !== this.playingSince) {
      this.started = { at: this.playingSince, place, frames, hasPicture: false };
    }
    if (frames !== this.started.frames) {
      this.started.hasPicture = true;
      this.noPictureFrom = null;
    }
    const waited = now - this.started.at;
    if (this.started.hasPicture || this.noPictureFrom || this.dismissed || waited < noPictureAfter) return false;
    this.noPictureFrom = this.started.place;
    return this.leaveOriginal(this.noPictureFrom);
  }

  /** @returns Whether it's gone on with a converted stream, rather than that being left to the user */
  private leaveOriginal(from?: Place) {
    const lighter = this.getLighterStream();
    // Not if the user picked the original, or it's been gone back to because the other stream wouldn't play
    if (isStreamPicked(this.player) || !lighter?.isQuick) return false;
    this.goOnWith(lighter.source, { toKeepUp: false, from });
    return true;
  }

  /** @returns Whether it's gone on to another stream because of it */
  private checkForFallingBehind(element: HTMLVideoElement, now: number) {
    const { file, isPreview } = this.video;
    const playing = getSelectedVideoSource(this.player);
    if (isPreview || !file || !playing || getStreamWork(playing, file) !== "re-encode") return false;
    const rate = this.player.playbackRate();
    const verdict = this.keepingUp.check(
      { time: element.currentTime, loadedTo: getBufferedEnd(element), ahead: this.getPlayableAhead(element), rate },
      now,
    );
    if (!verdict) return false;
    this.behindAt = verdict.fallingBehind && !this.dismissed ? verdict.speed / rate : null;
    if (!verdict.fallingBehind) return false;
    const size = getStreamSize(playing, file);
    // It may have been the connection, or another video being converted
    const isServer = judgeConnection(this.getNeededSpeed(playing)) !== "slow" && !this.isAnotherLoading();
    if (isServer && size && verdict.speed) noteServerSpeed(verdict.speed * shareOfTime(file, size));
    // A quality the user picked is theirs to change
    const lower = this.isInsteadOfOriginal() ? this.getStreamToKeepUp(playing) : null;
    if (!lower) return false;
    this.goOnWith(lower, { toKeepUp: true });
    return true;
  }

  private isSeekingOriginal(element: HTMLVideoElement) {
    const source = getSelectedVideoSource(this.player);
    return element.seeking && !this.video.isPreview && !!source && isDirectStream(source);
  }

  /** Not if it's there already, or the start is that of a marker's clip, which would be as slow to get to */
  private canStartOver() {
    const knownSlow = this.slowSeekTo !== null || this.noPictureFrom !== null || this.isInsteadOfOriginal();
    return this.player.currentTime() > nearby && !(knownSlow && (this.player.startOffset?.() ?? 0) > nearby);
  }

  /**
   * How much is loaded past where the video is that it can play, in seconds. Stash sends an MP4 it converts in blocks,
   * and Firefox stops in the last of them until there's another, however much of it is left.
   */
  private getPlayableAhead(element: HTMLVideoElement) {
    const ahead = getBufferedEnd(element) - element.currentTime;
    if (getSelectedVideoSource(this.player)?.format !== "MP4") return ahead;
    return Math.max(ahead - framesPerBlock / (this.video.file?.frame_rate || 24), 0);
  }

  private checkMovement(element: HTMLVideoElement, now: number) {
    const time = element.currentTime;
    const wasChecked = this.lastTime !== null;
    const moved = wasChecked && time !== this.lastTime && !element.seeking;
    // It started or stopped moving sometime since it was last checked
    const changedAt = wasChecked ? this.lastCheckedAt : now;
    this.lastTime = time;
    this.lastCheckedAt = now;
    this.position = this.player.currentTime();
    if (moved) {
      this.endWait();
      this.keepingPlace = null;
      this.playingSince ??= changedAt;
      this.stopCounted = false;
      this.clearFailure();
      if (this.keepsStopping && now - this.playingSince >= smoothAfter) {
        this.keepsStopping = false;
        this.stops = [];
      }
      return;
    }
    this.waitingSince ??= changedAt;
    this.checkForFailedChunk(element);
    if (this.stopCounted || now - this.waitingSince < shortestStop) return;
    this.stopCounted = true;
    const wasSettled = this.playingSince !== null && this.waitingSince - this.playingSince >= settledAfter;
    this.playingSince = null;
    // With plenty loaded it isn't loading that stopped it
    if (!wasSettled || this.getPlayableAhead(element) >= littleBuffered) return;
    this.noteStoppedSpeed();
    this.stops = [...this.stops.filter((at) => now - at < stopsCountedFor), now];
    if (!this.dismissed && this.stops.length >= stopsUntilRepeated) this.keepsStopping = true;
  }

  /* ------------------------------ Speed ------------------------------ */

  /**
   * The bitrate of what the direct stream sends, or null if this isn't it. Stash may send a transcode it's made instead
   * of the original, whose bitrate we don't know.
   */
  private getDirectBitrate(element: HTMLVideoElement) {
    const { file, isPreview } = this.video;
    const source = getSelectedVideoSource(this.player);
    if (isPreview || !file || !source || !isDirectStream(source) || !element.videoWidth) return null;
    const isOriginal =
      Math.max(element.videoWidth, element.videoHeight) === Math.max(file.width, file.height) &&
      Math.min(element.videoWidth, element.videoHeight) === Math.min(file.width, file.height);
    return isOriginal ? getOriginalBitrate(file) : null;
  }

  private checkSpeed(element: HTMLVideoElement, now: number) {
    const end = getBufferedEnd(element);
    this.loaded = [...this.loaded.filter(({ at }) => now - at <= 5000), { at: now, end }];
    const speed = this.getLoadedSpeed(element, 2000);
    if (speed) noteConnectionSpeed({ bitsPerSecond: speed, atLeast: true });
  }

  /** It ran out, so it was loading as fast as it could */
  private noteStoppedSpeed() {
    const element = this.getVideoElement();
    if (!element || this.isAnotherLoading()) return;
    const speed = this.getLoadedSpeed(element, 3000);
    if (speed !== null) noteConnectionSpeed({ bitsPerSecond: speed, atLeast: false });
  }

  /** How fast the original's been loading, in bits a second, or null if that isn't known over at least this long */
  private getLoadedSpeed(element: HTMLVideoElement, over: number) {
    const bitrate = this.getDirectBitrate(element);
    const first = this.loaded.at(0);
    const last = this.loaded.at(-1);
    if (!bitrate || !first || !last || last.at - first.at < over) return null;
    return (Math.max(last.end - first.end, 0) * bitrate * 1000) / (last.at - first.at);
  }

  /** The speed needed to play the stream, in bits a second */
  private getNeededSpeed(source: VideoSource | null) {
    const rate = this.player.playbackRate();
    const sizes = this.chunks.flatMap(({ bytes }) => bytes ?? []);
    if (sizes.length) return (median(sizes) * 8 * rate) / chunkSeconds;
    const bitrate = getOriginalBitrate(this.video.file);
    if (!bitrate || !source) return null;
    // We don't know how big a converted video is. It can be bigger than the original, if that's in a better format
    return bitrate * rate * (isDirectStream(source) ? 1 : 2);
  }

  /* --------------------------------- Failure -------------------------------- */

  private clearFailure() {
    this.failureCheck++;
    this.failureBeingFound = false;
    this.failure = null;
  }

  private async findFailure({ errorCode, chunksTimedOut }: { errorCode: number | null; chunksTimedOut?: boolean }) {
    const source = getSelectedVideoSource(this.player);
    if (source) this.failedStreams.add(source.fullStashLabel);
    if (this.higherQuality) {
      const { higherQuality } = this;
      this.higherQuality = null;
      this.switchTo(higherQuality);
      return;
    }
    const check = ++this.failureCheck;
    this.failureBeingFound = true;
    const cause = await findFailureCause({
      errorCode,
      chunksTimedOut,
      directUrl: this.video.directUrl,
      manifestUrl: source?.src && ["HLS", "DASH"].includes(source.format ?? "") ? source.src : null,
      picked: isStreamPicked(this.player),
      isPreview: this.video.isPreview,
    });
    if (check !== this.failureCheck) return;
    this.failureBeingFound = false;
    this.failure = cause;
    this.check();
  }

  /* --------------------------------- Message -------------------------------- */

  private getMessage(element: HTMLVideoElement, now: number): LoadingFeedbackState | null {
    const { file, isPreview } = this.video;
    const source = getSelectedVideoSource(this.player);
    const direct = getVideoSources(this.player).find(isDirectStream);
    const directFailed = !direct || direct.errored || this.failedStreams.has(direct.fullStashLabel);
    const work = isPreview || !source ? "none" : getStreamWork(source, file);
    const lower = this.getLowerQuality();
    const message = getLoadingMessage({
      waited: this.waitingSince === null ? 0 : now - this.waitingSince,
      keepsStopping: this.keepsStopping,
      fallingBehind: this.behindAt !== null,
      bufferedAhead: this.getPlayableAhead(element),
      seeking: this.isSeekingOriginal(element),
      slowSeekTo: this.slowSeekTo === null ? null : TextUtils.secondsToTimestamp(this.slowSeekTo),
      noPictureFrom: this.noPictureFrom && TextUtils.secondsToTimestamp(this.noPictureFrom.time),
      keepingPlace:
        this.keepingPlace && !this.keepingPlace.toKeepUp ? TextUtils.secondsToTimestamp(this.keepingPlace.time) : null,
      loweringToKeepUp: !!this.keepingPlace?.toKeepUp,
      insteadOfOriginal: this.isInsteadOfOriginal(),
      work,
      chunks: judgeChunks(this.chunks, this.player.playbackRate()),
      connection: isPreview ? "unknown" : judgeConnection(this.getNeededSpeed(source)),
      conversionReason: work !== "none" && directFailed ? getConversionReason(file) : null,
      heavyToConvert: isHeavyToConvert(file),
      hasLowerQuality: !!lower,
      hasAnotherVersion: !!this.getAnotherVersion(),
      canKeepPlace: (this.slowSeekTo !== null || this.noPictureFrom !== null) && !!this.getLighterStream(),
      canStartOver: this.canStartOver(),
      failure: this.failure,
      offline: !navigator.onLine,
    });
    return message && { message, lowerQuality: lower?.resolutionNumericalName ?? null };
  }

  private show(state: LoadingFeedbackState | null) {
    if (JSON.stringify(state) === JSON.stringify(this.message)) return;
    const now = performance.now();
    const isNewText = state?.message.text !== this.message?.message.text;
    // Once it's playing again there's nothing to say, but one message changing straight into another can't be read
    if (state && this.message && isNewText && now - this.messageSince < shortestMessage) return;
    if (isNewText) this.messageSince = now;
    this.message = state;
    this.onChange(state);
  }
}

/** Where a video is, as the player has it and in the video's own time */
type Place = { position: number; time: number };

/** How far the video's loaded from where it is, in the video's own time */
function getBufferedEnd(element: HTMLVideoElement) {
  const { buffered, currentTime } = element;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.1 && buffered.end(i) >= currentTime) return buffered.end(i);
  }
  return currentTime;
}
