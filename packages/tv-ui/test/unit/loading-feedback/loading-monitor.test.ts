import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoJsPlayer } from "video.js";
import {
  LoadingMonitor,
  type LoadingFeedbackState,
  type MonitoredVideo,
} from "../../../src/features/playback/LoadingFeedback/loading-monitor";
import { forgetConnectionSpeed } from "../../../src/features/playback/LoadingFeedback/connection-speed";

/**
 * What a player does, as seen by what watches it for why its video isn't playing.
 *
 * @see docs/video-player.md § "Loading feedback"
 */

const file: MonitoredVideo["file"] = {
  path: "/videos/clip.wmv",
  size: 10_000_000,
  duration: 100,
  video_codec: "wmv3",
  audio_codec: "wmav2",
  width: 1920,
  height: 1080,
  frame_rate: 30,
  bit_rate: 5_000_000,
};

const stopping = "This video is loading too slowly to play smoothly";
const loading = "This video is still loading…";

function setup({ labels = ["HLS", "HLS HD (720p)"], isPreview = false } = {}) {
  const element = document.createElement("video");
  const state = { time: 0, loadedTo: 0, paused: false, error: null as { code: number } | null };
  Object.defineProperties(element, {
    currentTime: { get: () => state.time },
    seeking: { get: () => false },
    buffered: { get: () => ({ length: 1, start: () => 0, end: () => state.loadedTo }) },
  });

  const items = labels.map((label) => ({
    source: { src: `http://stash/scene/1/${label}`, label },
    el: () => button(label),
  }));
  const button = (label: string) => {
    const element = document.createElement("li");
    element.addEventListener("click", () => {
      plugin.manuallySelected = true;
      menu.selectedSource = items.find(({ source }) => source.label === label)?.source;
      fire("loadstart");
    });
    return element;
  };
  type Item = (typeof items)[number];
  const menu: { items: Item[]; selectedSource: Item["source"] | undefined; focus: () => void } = {
    items,
    selectedSource: items[0]?.source,
    focus: () => {},
  };
  const plugin = { menu, manuallySelected: false };
  const listeners = new Map<string, Set<() => void>>();
  const fire = (event: string) => {
    for (const listener of listeners.get(event) ?? []) listener();
  };
  const player = {
    on: (event: string, listener: () => void) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    off: (event: string, listener: () => void) => listeners.get(event)?.delete(listener),
    isDisposed: () => false,
    tech: () => ({ el: () => element }),
    paused: () => state.paused,
    ended: () => false,
    error: () => state.error,
    currentTime: () => state.time,
    playbackRate: () => 1,
    currentSource: () => menu.selectedSource,
    sourceSelector: () => plugin,
    mediaItem: { id: "scene:1", entityType: "scene", entity: { files: [file] } },
  } as unknown as VideoJsPlayer;

  let shown: LoadingFeedbackState | null = null;
  const monitor = new LoadingMonitor(
    player,
    { sceneId: "1", file, directUrl: "http://stash/scene/1/stream", isPreview },
    (state) => {
      shown = state;
    },
  );
  monitor.setCurrent(true);
  monitors.push(monitor);

  const pass = async (seconds: number, playing: boolean) => {
    for (let i = 0; i < seconds * 10; i++) {
      if (playing) state.time += 0.1;
      state.loadedTo = Math.max(state.loadedTo, state.time);
      await vi.advanceTimersByTimeAsync(100);
    }
  };
  return {
    state,
    monitor,
    fire,
    play: (seconds: number) => pass(seconds, true),
    wait: (seconds: number) => pass(seconds, false),
    seek: (to: number) => {
      state.time = to;
      fire("seeking");
    },
    /** The stream won't play, and Stash's source selector goes on to the next one before the monitor's told */
    failOver: async () => {
      state.error = { code: 4 };
      menu.selectedSource = items[items.findIndex(({ source }) => source === menu.selectedSource) + 1]?.source;
      fire("error");
      await vi.advanceTimersByTimeAsync(0);
    },
    fail: async (code: number) => {
      state.error = { code };
      fire("error");
      await vi.advanceTimersByTimeAsync(0);
    },
    message: () => shown?.message.text ?? null,
    lowerQuality: () => shown?.lowerQuality,
    stream: () => menu.selectedSource?.label,
  };
}

const monitors: LoadingMonitor[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  forgetConnectionSpeed();
  vi.stubGlobal("fetch", async () => new Response("x", { status: 206 }));
});
afterEach(() => {
  for (const monitor of monitors.splice(0)) monitor.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Waiting", () => {
  it("is said after 3 seconds, until the video plays", async () => {
    const video = setup();
    await video.wait(2.5);
    expect(video.message()).toBeNull();
    await video.wait(1.5);
    expect(video.message()).toBe(loading);
    await video.play(1);
    expect(video.message()).toBeNull();
  });

  it("isn't said of a video that's paused, or isn't the current one", async () => {
    const video = setup();
    video.state.paused = true;
    await video.wait(10);
    expect(video.message()).toBeNull();
    video.state.paused = false;
    video.monitor.setCurrent(false);
    await video.wait(10);
    expect(video.message()).toBeNull();
  });

  it("starts again when the video's moved, but not by a seek to where it is or another stream being tried", async () => {
    const video = setup();
    await video.wait(2);
    video.seek(0);
    video.fire("loadstart");
    await video.wait(2);
    expect(video.message()).toBe(loading);
    video.seek(30);
    await video.wait(2);
    expect(video.message()).toBeNull();
  });
});

describe("Stopping", () => {
  const stop = async (video: ReturnType<typeof setup>) => {
    await video.play(3);
    await video.wait(1.5);
  };

  it("is said after the second time in 30 seconds, until it's played smoothly for 10", async () => {
    const video = setup();
    await stop(video);
    expect(video.message()).toBeNull();
    await stop(video);
    expect(video.message()).toBe(stopping);
    await video.play(9);
    expect(video.message()).toBe(stopping);
    await video.play(2);
    expect(video.message()).toBeNull();
  });

  it("isn't said when the stops are far apart", async () => {
    const video = setup();
    await stop(video);
    await video.play(30);
    await stop(video);
    expect(video.message()).toBeNull();
  });

  it("doesn't count waiting after the video's been moved, as by seeking or a loop going round", async () => {
    const video = setup();
    for (let i = 0; i < 4; i++) {
      await video.play(3);
      video.seek(i % 2 ? 0 : 50);
      await video.wait(1.5);
    }
    expect(video.message()).toBeNull();
  });

  it("isn't said again once it's been dismissed", async () => {
    const video = setup();
    await stop(video);
    await stop(video);
    video.monitor.dismiss();
    expect(video.message()).toBeNull();
    await stop(video);
    await stop(video);
    expect(video.message()).toBeNull();
  });
});

describe("Failing", () => {
  it("is said when there's no other stream left to try", async () => {
    const video = setup();
    await video.fail(4);
    expect(video.message()).toBe("This video wouldn't play");
  });

  it("is said when the last stream fails before it says it's starting to load", async () => {
    const video = setup({ labels: ["WEBM", "HLS"] });
    await video.failOver();
    await video.fail(2);
    video.fire("loadstart");
    await video.wait(3);
    expect(video.message()).toBe("This video stopped loading");
  });

  it("is still said when an HLS stream says it's starting to load after failing", async () => {
    const video = setup();
    await video.fail(2);
    video.state.error = null;
    video.fire("loadstart");
    await video.wait(1);
    expect(video.message()).toBe("This video stopped loading");
  });

  it("is said of a preview without blaming the video, or offering a lower quality", async () => {
    const video = setup({ labels: ["Direct stream", "HLS HD (720p)"], isPreview: true });
    await video.fail(4);
    expect(video.message()).toBe("This preview wouldn't play");
    expect(video.lowerQuality()).toBeNull();
  });
});

describe("Playing a lower quality", () => {
  it("offers the next size down, and goes back if that won't play", async () => {
    const video = setup();
    await video.wait(6);
    expect(video.lowerQuality()).toBe("720p");
    video.monitor.playLowerQuality();
    expect(video.stream()).toBe("HLS HD (720p)");
    await video.fail(4);
    expect(video.stream()).toBe("HLS");
    // Not offered again, having failed
    await video.wait(6);
    expect(video.lowerQuality()).toBeNull();
  });
});
