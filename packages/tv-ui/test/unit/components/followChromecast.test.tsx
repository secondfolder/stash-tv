import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import videojs, { type VideoJsPlayer } from "video.js";
import { useCastDevices } from "../../../src/features/playback/useCastMethods";
import { WithPlayer } from "../support/render";
import { useFollowChromecast } from "../../../src/features/playback/useFollowChromecast";

/**
 * A Chromecast follows the current slide's video: the real Chromecast plugin and Video.js players, with a stand-in for
 * Google's Cast API recording what the TV's asked to do.
 *
 * @see docs/video-player.md § "Chromecast following the feed"
 */

type Load = { src: string; currentTime: number; autoplay: boolean };

/** Google's Cast API, as far as the plugin uses it, with one Chromecast to connect to */
function createCastApi() {
  const contextListeners = new Map<string, Set<(event: object) => void>>();
  const loads: Load[] = [];
  const commands: string[] = [];
  const endSession = vi.fn();
  let connected = false;
  // Whether loads finish straight away, or wait for `finishLoads()`
  const waitingLoads: (() => void)[] = [];
  const options = { holdLoads: false };
  const remote = {
    isPaused: true,
    isMuted: false,
    canPause: true,
    canSeek: true,
    playerState: null as string | null,
    currentTime: 0,
    duration: 100,
    volumeLevel: 1,
  };

  const emit = (type: string, event: object) => contextListeners.get(type)?.forEach((listener) => listener(event));
  const session = {
    endSession,
    getMediaSession: () => ({ addUpdateListener: () => {}, idleReason: null }),
    loadMedia: (request: { media: { src: string }; currentTime: number; autoplay: boolean }) =>
      new Promise<void>((resolve) => {
        loads.push({ src: request.media.src, currentTime: request.currentTime, autoplay: request.autoplay });
        const finish = () => {
          Object.assign(remote, {
            currentTime: request.currentTime,
            isPaused: !request.autoplay,
            playerState: request.autoplay ? "PLAYING" : "PAUSED",
          });
          resolve();
        };
        if (options.holdLoads) waitingLoads.push(finish);
        else finish();
      }),
  };
  const context = {
    setOptions: () => {},
    getCastState: () => (connected ? "CONNECTED" : "NOT_CONNECTED"),
    getCurrentSession: () => (connected ? session : null),
    requestSession: async () => {
      connected = true;
    },
    addEventListener: (type: string, listener: (event: object) => void) => {
      contextListeners.set(type, (contextListeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener: (type: string, listener: (event: object) => void) =>
      contextListeners.get(type)?.delete(listener),
  };
  class RemotePlayerController {
    addEventListener() {}
    removeEventListener() {}
    muteOrUnmute() {}
    setVolumeLevel() {}
    seek() {
      commands.push(`seek ${remote.currentTime}`);
    }
    playOrPause() {
      remote.isPaused = !remote.isPaused;
      commands.push(remote.isPaused ? "pause" : "play");
    }
  }
  const framework = {
    CastContext: { getInstance: () => context },
    CastContextEventType: { SESSION_STATE_CHANGED: "session", CAST_STATE_CHANGED: "cast" },
    SessionState: { SESSION_ENDED: "SESSION_ENDED" },
    CastState: { NOT_CONNECTED: "NOT_CONNECTED", CONNECTING: "CONNECTING", CONNECTED: "CONNECTED" },
    RemotePlayer: function () {
      return remote;
    },
    RemotePlayerController,
    RemotePlayerEventType: {},
  };
  const chromeCast = {
    AutoJoinPolicy: { ORIGIN_SCOPED: "origin" },
    media: {
      MediaInfo: class {
        constructor(
          public src: string,
          public type: string,
        ) {}
      },
      GenericMediaMetadata: class {},
      MetadataType: {},
      StreamType: {},
      IdleReason: { FINISHED: "FINISHED" },
      LoadRequest: class {
        constructor(public media: object) {}
      },
    },
  };
  vi.stubGlobal("cast", { framework });
  vi.stubGlobal("chrome", { cast: chromeCast });
  return {
    loads,
    commands,
    endSession,
    remote,
    options,
    finishLoads: () => waitingLoads.splice(0).forEach((finish) => finish()),
    disconnect: () => {
      connected = false;
      emit("session", { sessionState: "SESSION_ENDED" });
    },
  };
}

let castApi: ReturnType<typeof createCastApi>;
let players: VideoJsPlayer[];
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));

function createPlayer(name: string) {
  const element = document.body.appendChild(document.createElement("video-js"));
  // As ScenePlayer has it
  const player = videojs(element, {
    techOrder: ["html5"],
    plugins: { chromecast: { addButtonToControlBar: false } },
  } as object);
  player.src({ src: `http://stash/${name}`, type: "video/mp4" });
  players.push(player);
  return player;
}

type SlideProps = { player: VideoJsPlayer; isCurrent: boolean; autoplay?: boolean; defaultStart?: number };

const Slide = (props: SlideProps) => (
  <WithPlayer player={props.player}>
    <SlideContents {...props} />
  </WithPlayer>
);

/** The hook as MediaSlide uses it, with the pausing and playing it does after */
function SlideContents({ player, isCurrent, autoplay = true, defaultStart = 0 }: SlideProps) {
  useFollowChromecast({
    isCurrentVideo: isCurrent,
    autoplay: autoplay && isCurrent,
    defaultStart,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it becomes, or stops being, the current slide
  React.useEffect(() => {
    if (!isCurrent) player.pause();
    else if (autoplay) void player.play();
  }, [isCurrent]);
  return null;
}

function Feed({
  slides,
  current,
}: {
  slides: Omit<React.ComponentProps<typeof Slide>, "isCurrent">[];
  current: number;
}) {
  return (
    <>
      {slides.map((slide, index) => (
        <Slide key={index} {...slide} isCurrent={index === current} />
      ))}
    </>
  );
}

const videoOf = (player: VideoJsPlayer) => player.el().querySelector("video");
const lastLoad = () => castApi.loads.at(-1);

async function connectFrom(player: VideoJsPlayer) {
  await act(async () => {
    player.trigger("chromecastRequested");
  });
  await settle();
}

beforeEach(async () => {
  castApi = createCastApi();
  players = [];
  useCastDevices.setState(useCastDevices.getInitialState(), true);
  // The tests' set-up replaces the plugin with a stand-in
  const { default: chromecast } = await vi.importActual<{ default: (videoJs: typeof videojs) => void }>(
    "@silvermine/videojs-chromecast",
  );
  chromecast(videojs);
});

afterEach(() => {
  cleanup();
  for (const player of players) if (!player.isDisposed()) player.dispose();
  vi.unstubAllGlobals();
});

describe("Chromecast", () => {
  it("only plays the current slide's video, not those that load while it's connected", async () => {
    const slides = [{ player: createPlayer("a") }];
    const { rerender } = render(<Feed slides={slides} current={0} />);
    await settle();
    await connectFrom(slides[0].player);
    expect(castApi.loads.map((load) => load.src)).toEqual(["http://stash/a"]);

    // A slide mounted ahead
    slides.push({ player: createPlayer("b") });
    rerender(<Feed slides={[...slides]} current={0} />);
    await settle();
    expect(castApi.loads).toHaveLength(1);
    expect(videoOf(slides[1].player)).not.toBeNull();
  });

  it.each([
    ["next", 0, 1],
    ["previous", 1, 0],
  ])("moves to the %s slide's video, without pausing it", async (_, from, to) => {
    const slides = [{ player: createPlayer("0") }, { player: createPlayer("1") }];
    const { rerender } = render(<Feed slides={slides} current={from} />);
    await settle();
    await connectFrom(slides[from].player);
    castApi.commands.length = 0;

    rerender(<Feed slides={slides} current={to} />);
    await settle();

    expect(castApi.loads).toHaveLength(2);
    expect(lastLoad()).toMatchObject({ src: `http://stash/${to}`, autoplay: true });
    expect(castApi.commands).not.toContain("pause");
    expect(castApi.remote.isPaused).toBe(false);
    // The one before is back in the browser, where it had got to
    expect(videoOf(slides[to].player)).toBeNull();
    expect(videoOf(slides[from].player)).not.toBeNull();
  });

  it("starts a video where it had got to, or where it's meant to start", async () => {
    const slides = [{ player: createPlayer("a") }, { player: createPlayer("b"), defaultStart: 42 }];
    const { rerender } = render(<Feed slides={slides} current={0} />);
    await settle();
    videoOf(slides[0].player)!.currentTime = 12;
    await connectFrom(slides[0].player);
    expect(lastLoad()).toMatchObject({ src: "http://stash/a", currentTime: 12 });

    rerender(<Feed slides={slides} current={1} />);
    await settle();
    expect(lastLoad()).toMatchObject({ src: "http://stash/b", currentTime: 42 });
    expect(videoOf(slides[0].player)!.currentTime).toBe(12);
  });

  it("loads a video paused when it doesn't autoplay", async () => {
    const slides = [{ player: createPlayer("a") }, { player: createPlayer("b"), autoplay: false }];
    const { rerender } = render(<Feed slides={slides} current={0} />);
    await settle();
    await connectFrom(slides[0].player);

    rerender(<Feed slides={slides} current={1} />);
    await settle();
    expect(lastLoad()).toMatchObject({ src: "http://stash/b", autoplay: false });
  });

  it("ends on the current slide when scrolled past others before they've loaded", async () => {
    const slides = ["a", "b", "c"].map((name) => ({ player: createPlayer(name) }));
    const { rerender } = render(<Feed slides={slides} current={0} />);
    await settle();
    await connectFrom(slides[0].player);
    const onError = vi.fn();
    slides[1].player.on("error", onError);

    castApi.options.holdLoads = true;
    rerender(<Feed slides={slides} current={1} />);
    rerender(<Feed slides={slides} current={2} />);
    castApi.finishLoads();
    await settle();

    expect(lastLoad()?.src).toBe("http://stash/c");
    expect(videoOf(slides[1].player)).not.toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("stays connected after moving on from a video that ended", async () => {
    const slides = [{ player: createPlayer("a") }, { player: createPlayer("b") }];
    const { rerender } = render(<Feed slides={slides} current={0} />);
    await settle();
    await connectFrom(slides[0].player);
    vi.useFakeTimers();
    try {
      // What the plugin does as a video ends: ends the session 10s later
      (slides[0].player.tech(true) as unknown as { _closeSessionOnTimeout: () => void })._closeSessionOnTimeout();
      rerender(<Feed slides={slides} current={1} />);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(castApi.endSession).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("only reloads the video that was on it when it disconnects", async () => {
    const slides = [{ player: createPlayer("a") }, { player: createPlayer("b") }];
    render(<Feed slides={slides} current={0} />);
    await settle();
    await connectFrom(slides[0].player);
    const otherVideo = videoOf(slides[1].player)!;
    const reloadOther = vi.spyOn(slides[1].player, "src");

    act(() => castApi.disconnect());
    await settle();

    expect(videoOf(slides[0].player)).not.toBeNull();
    expect(reloadOther).not.toHaveBeenCalled();
    expect(videoOf(slides[1].player)).toBe(otherVideo);
    expect(useCastDevices.getState().chromecastConnected).toBe(false);

    // And can be connected to again, from another slide
    await connectFrom(slides[1].player);
    expect(lastLoad()?.src).toBe("http://stash/b");
  });

  it("plays on in the browser when it disconnects before the video has started on it", async () => {
    const slides = [{ player: createPlayer("a") }, { player: createPlayer("b") }];
    const { rerender } = render(<Feed slides={slides} current={0} />);
    await settle();
    await connectFrom(slides[0].player);
    castApi.options.holdLoads = true;
    rerender(<Feed slides={slides} current={1} />);
    const play = vi.spyOn(slides[1].player, "play");

    act(() => castApi.disconnect());
    expect(play).toHaveBeenCalled();
    expect(videoOf(slides[1].player)).not.toBeNull();
  });
});
