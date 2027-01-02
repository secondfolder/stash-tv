import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoJsPlayer } from "video.js";
import {
  LoadingMonitor,
  type LoadingFeedbackState,
  type MonitoredVideo,
} from "../../../src/features/playback/LoadingFeedback/loading-monitor";
import { forgetServerSpeed } from "../../../src/features/playback/LoadingFeedback/server-speed";
import { forgetConnectionSpeed } from "../../../src/features/playback/LoadingFeedback/connection-speed";

/**
 * What a player does, as seen by what watches it for why its video isn't playing.
 *
 * @see docs/video-player.md § "Loading feedback"
 */

const wmv: NonNullable<MonitoredVideo["file"]> = {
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

function setup({
  labels = ["HLS", "HLS HD (720p)"],
  isPreview = false,
  file = wmv,
  clipStart = undefined as number | undefined,
} = {}) {
  const element = document.createElement("video");
  const state = {
    time: 0,
    loadedTo: 0,
    paused: false,
    error: null as { code: number } | null,
    seeking: false,
    networkState: 2,
    /** Frames decoded, or undefined for one every tenth of a second it plays */
    frames: undefined as number | undefined,
  };
  Object.defineProperties(element, {
    currentTime: { get: () => state.time },
    seeking: { get: () => state.seeking },
    networkState: { get: () => state.networkState },
    videoWidth: { get: () => 1920 },
    getVideoPlaybackQuality: {
      value: () => ({ totalVideoFrames: state.frames ?? Math.round(state.time * 10) }),
    },
    buffered: { get: () => ({ length: 1, start: () => 0, end: () => state.loadedTo }) },
  });

  const items = labels.map((label) => ({
    source: { src: `http://stash/scene/1/${label}`, label, offset: label.startsWith("MP4") },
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
  const menu: {
    items: Item[];
    selectedSource: Item["source"] | undefined;
    focus: () => void;
    setSelectedSource: (source: Item["source"]) => void;
  } = {
    items,
    selectedSource: items[0]?.source,
    focus: () => {},
    setSelectedSource: (source) => {
      menu.selectedSource = source;
    },
  };
  const plugin = { menu, manuallySelected: false, selectedIndex: 0, sources: items.map(({ source }) => source) };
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
    currentTime: (to?: number) => {
      if (to !== undefined) playedFrom = to;
      return state.time - (clipStart ?? 0);
    },
    startOffset: () => clipStart,
    one: (event: string, listener: () => void) => {
      const once = () => {
        listeners.get(event)?.delete(once);
        listener();
      };
      player.on(event, once);
    },
    // As the browser does, it says so a moment later
    src: () => setTimeout(() => fire("loadstart")),
    play: () => {},
    playbackRate: () => 1,
    currentSource: () => menu.selectedSource,
    sourceSelector: () => plugin,
    mediaItem: { id: "scene:1", entityType: "scene", entity: { files: [file] } },
  } as unknown as VideoJsPlayer;

  let playedFrom: number | null = null;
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
    /** Creeps on as fast as it arrives, where 1 is as fast as it should play */
    creep: async (seconds: number, speed: number) => {
      for (let i = 0; i < seconds * 10; i++) {
        state.time += speed / 10;
        state.loadedTo = state.time + 0.1;
        await vi.advanceTimersByTimeAsync(100);
      }
    },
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
    buttons: () => shown?.message.buttons,
    playedFrom: () => playedFrom,
    stream: () => menu.selectedSource?.label,
  };
}

const monitors: LoadingMonitor[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  forgetConnectionSpeed();
  forgetServerSpeed();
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

/** @see docs/video-player.md § "Videos that are slow to seek" */
describe("Getting to part of a video", () => {
  const hevc = { ...wmv, path: "/videos/clip.mp4", video_codec: "hevc" };
  const labels = ["Direct stream", "MP4", "MP4 HD (720p)", "HLS HD (720p)"];
  const slow = "Your browser is slow to get to 9:00 in this video";
  const lowering = "Lowering the quality to get to 9:00 sooner";

  /** Sends it somewhere that it has everything for and still doesn't get to */
  const getStuck = async (video: ReturnType<typeof setup>, seconds = 4.5) => {
    Object.assign(video.state, { seeking: true, networkState: 1, loadedTo: 600 });
    video.seek(540);
    await video.wait(seconds);
  };

  it("goes on with a converted stream from the same place, if that should be quick", async () => {
    const video = setup({ labels, file: hevc });
    await getStuck(video, 3.5);
    expect(video.stream()).toBe("Direct stream");
    await video.wait(1.1);
    expect(video.stream()).toBe("MP4");
    expect(video.playedFrom()).toBe(540);
    expect(video.message()).toBe(lowering);
    video.state.seeking = false;
    await video.play(1);
    expect(video.message()).toBeNull();
  });

  it("asks first if that may be slow", async () => {
    const video = setup({ labels, file: { ...hevc, width: 3840, height: 2160 } });
    await getStuck(video);
    expect(video.stream()).toBe("Direct stream");
    expect(video.message()).toBe(slow);
    expect(video.buttons()).toEqual(["keep-place", "from-start", "skip"]);
    video.monitor.keepPlace();
    expect(video.stream()).toBe("MP4 HD (720p)");
    await video.wait(0.1);
    expect(video.playedFrom()).toBe(540);
  });

  it("goes back if that won't play, and then asks", async () => {
    const video = setup({ labels, file: hevc });
    await getStuck(video, 4.6);
    await video.fail(4);
    expect(video.stream()).toBe("Direct stream");
    await video.wait(6);
    expect(video.stream()).toBe("Direct stream");
    expect(video.message()).toBe(slow);
  });

  it("doesn't offer the start of a marker's clip, which would be as slow to get to", async () => {
    const video = setup({ labels, file: { ...hevc, video_codec: "av1" }, clipStart: 500 });
    await getStuck(video);
    expect(video.buttons()).toEqual(["keep-place", "skip"]);
  });

  it("isn't said of a converted stream, a preview, or a video that gets there", async () => {
    for (const options of [{ labels: ["MP4", "HLS"] }, { labels, isPreview: true }]) {
      const video = setup({ file: hevc, ...options });
      await getStuck(video, 8);
      expect(video.message()).not.toBe(slow);
      expect(video.stream()).toBe(options.labels[0]);
    }
    const video = setup({ labels, file: hevc });
    await getStuck(video, 3);
    video.state.seeking = false;
    await video.play(3);
    expect(video.stream()).toBe("Direct stream");
    expect(video.message()).toBeNull();
  });
});

/** @see docs/video-player.md § "Videos that are slow to seek" */
describe("Playing without a picture", () => {
  const mkv = { ...wmv, path: "/videos/clip.mkv", video_codec: "hevc" };
  const labels = ["Direct stream", "MP4", "HLS"];
  const noPicture = /^Your browser isn't showing a picture from 9:0[01] in this video$/;

  /** Has it get to a place at once, and play on with no new frames */
  const playBlank = async (options: Parameters<typeof setup>[0] = {}, seconds = 3) => {
    const video = setup({ labels, file: mkv, ...options });
    await video.play(2);
    video.state.frames = 20;
    video.seek(540);
    await video.play(seconds);
    return video;
  };

  it("goes on with a converted stream from where the picture was lost", async () => {
    const video = await playBlank({}, 1.5);
    expect(video.stream()).toBe("Direct stream");
    for (let i = 0; i < 15 && video.stream() !== "MP4"; i++) await video.play(0.1);
    expect(video.stream()).toBe("MP4");
    expect(video.message()).toMatch(/^Lowering the quality to get to 9:0[01] sooner$/);
    await video.play(1);
    expect(video.playedFrom()).toBeGreaterThanOrEqual(540);
    expect(video.playedFrom()).toBeLessThan(541.5);
  });

  it("asks first if that may be slow, until there's a picture or it's dismissed", async () => {
    const file = { ...mkv, video_codec: "av1" };
    const video = await playBlank({ file });
    expect(video.stream()).toBe("Direct stream");
    expect(video.message()).toMatch(noPicture);
    expect(video.buttons()).toEqual(["keep-place", "from-start", "skip"]);
    video.state.frames = undefined;
    await video.play(1);
    expect(video.message()).toBeNull();

    const dismissed = await playBlank({ file });
    dismissed.monitor.dismiss();
    await dismissed.play(5);
    expect(dismissed.message()).toBeNull();
  });

  it("isn't said of a picture that freezes later, a converted stream, a preview, or Safari", async () => {
    const frozen = setup({ labels, file: mkv });
    await frozen.play(5);
    frozen.state.frames = 50;
    await frozen.play(5);
    expect(frozen.stream()).toBe("Direct stream");
    for (const options of [{ labels: ["MP4", "HLS"] }, { isPreview: true }]) {
      const video = await playBlank(options);
      expect(video.stream()).toBe((options.labels ?? labels)[0]);
      expect(video.message()).toBeNull();
    }
    // It may not count frames until long after it's shown them
    vi.stubGlobal("WebKitPlaybackTargetAvailabilityEvent", class {});
    expect((await playBlank()).stream()).toBe("Direct stream");
  });
});

/** @see docs/video-player.md § "Videos that fall behind" */
describe("Falling behind", () => {
  const hevc = { ...wmv, path: "/videos/clip.mp4", video_codec: "hevc" };
  const labels = ["Direct stream", "MP4", "MP4 HD (720p)", "MP4 Standard (480p)", "MP4 Low (240p)"];
  const lowering = "Lowering the quality to play this video smoothly";

  /** Has it switched to a converted stream as the original's slow to seek */
  const switchOver = async (options: Parameters<typeof setup>[0] = {}) => {
    const video = setup({ labels, file: hevc, ...options });
    Object.assign(video.state, { seeking: true, networkState: 1, loadedTo: 600 });
    video.seek(540);
    await video.wait(4.5);
    expect(video.stream()).toBe("MP4");
    video.state.seeking = false;
    return video;
  };

  it("goes on with a quality that should keep up, if it chose the one that doesn't", async () => {
    const video = await switchOver();
    await video.creep(11, 0.6);
    expect(video.stream()).toBe("MP4");
    for (let i = 0; i < 30 && video.stream() === "MP4"; i++) await video.creep(0.1, 0.6);
    expect(video.stream()).toBe("MP4 Standard (480p)");
    expect(video.message()).toBe(lowering);
    await video.play(20);
    expect(video.stream()).toBe("MP4 Standard (480p)");
    expect(video.message()).toBeNull();
  });

  it("offers the original from its start if nothing would keep up", async () => {
    const video = await switchOver();
    await video.creep(14, 0.2);
    expect(video.stream()).toBe("MP4");
    expect(video.message()).toBe(stopping);
    expect(video.buttons()).toContain("from-start");
  });

  it("only offers a lower quality in place of one the user has", async () => {
    const video = setup({ labels: labels.slice(1), file: hevc });
    await video.creep(14, 0.6);
    expect(video.stream()).toBe("MP4");
    expect(video.message()).toBe(stopping);
    expect(video.lowerQuality()).toBe("480p");
    video.monitor.dismiss();
    await video.creep(14, 0.6);
    expect(video.message()).toBeNull();
  });

  // Firefox stops in the last block of an MP4 that Stash has sent until the next comes
  it("doesn't blame the device when what's loaded can't be played yet", async () => {
    const video = setup({ labels: labels.slice(1), file: hevc });
    await video.play(3);
    video.state.loadedTo = video.state.time + 8;
    await video.wait(4);
    expect(video.message()).toBe(loading);
    video.state.loadedTo = video.state.time + 20;
    await video.wait(4);
    expect(video.message()).toBe("Your device seems to be struggling to play this video");
  });

  it("isn't said of a video that keeps up, or of the original", async () => {
    const video = setup({ labels: labels.slice(1), file: hevc });
    await video.play(30);
    expect(video.message()).toBeNull();
    const original = setup({ labels, file: hevc });
    await original.creep(14, 0.6);
    expect(original.message()).toBeNull();
  });

  it("starts the next video with what the server's been seen to manage", async () => {
    const video = await switchOver();
    await video.creep(14, 0.6);
    video.monitor.dispose();
    const next = setup({ labels, file: hevc });
    Object.assign(next.state, { seeking: true, networkState: 1, loadedTo: 600 });
    next.seek(540);
    await next.wait(4.5);
    expect(next.stream()).toBe("MP4 Standard (480p)");
  });
});
