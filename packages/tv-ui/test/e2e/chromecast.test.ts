import type { Page } from "@playwright/test";
import { setTvConfig } from "./helpers/stash";
import { bootFeed } from "./helpers/gestures";
import { expect, test } from "./helpers/test";
import { box, currentIndex, currentSlide, slideAt } from "./helpers/feed";
import { allMarkersChannel } from "../helpers/all-media";

/**
 * E2E: a Chromecast follows the feed, and is controlled from it. With a stand-in for Google's Cast API, whose TV only
 * keeps time, so this covers what the app asks of a Chromecast but not how a real one behaves.
 *
 * @see docs/video-player.md § "Chromecast following the feed"
 */

type Tv = {
  loads: { src: string; currentTime: number }[];
  src: string | null;
  paused: boolean;
  time: number;
  disconnect: () => void;
};
type TvWindow = Window & { tv: Tv };

/** Add the stand-in Cast API to the page before the app loads, and keep out the real one Stash's ScenePlayer loads */
async function addChromecast(page: Page) {
  await page.route("**/cast_sender.js*", (route) => route.abort());
  await page.addInitScript(() => {
    type Listener = (event: object) => void;
    const listenable = () => {
      const listeners: [string, Listener][] = [];
      return {
        addEventListener: (type: string, listener: Listener) => {
          listeners.push([type, listener]);
        },
        removeEventListener: (type: string, listener: Listener) => {
          const index = listeners.findIndex((entry) => entry[0] === type && entry[1] === listener);
          if (index >= 0) listeners.splice(index, 1);
        },
        emit: (type: string, event: object = {}) =>
          [...listeners].forEach(([of, listener]) => of === type && listener(event)),
      };
    };
    const remote = {
      isPaused: false,
      isMuted: false,
      canPause: true,
      canSeek: true,
      playerState: null as string | null,
      currentTime: 0,
      duration: 0,
      volumeLevel: 1,
    };
    const controller = listenable();
    const context = listenable();
    let connected = false;
    const setPaused = (paused: boolean) => {
      remote.isPaused = paused;
      remote.playerState = paused ? "PAUSED" : "PLAYING";
      controller.emit("playerState");
    };
    const tv = {
      loads: [] as Tv["loads"],
      src: null as string | null,
      get paused() {
        return remote.isPaused;
      },
      get time() {
        return remote.currentTime;
      },
      disconnect: () => {
        connected = false;
        context.emit("session", { sessionState: "SESSION_ENDED" });
      },
    };
    const session = {
      endSession: () => tv.disconnect(),
      getMediaSession: () => ({ addUpdateListener: () => {}, idleReason: null, playbackRate: 1 }),
      loadMedia: async (request: { media: { src: string }; currentTime: number; autoplay: boolean }) => {
        tv.loads.push({ src: request.media.src, currentTime: request.currentTime });
        await new Promise((resolve) => setTimeout(resolve, 100)); // As it takes a real one a moment
        tv.src = request.media.src;
        Object.assign(remote, { currentTime: request.currentTime, duration: 1000 });
        setPaused(!request.autoplay);
      },
    };
    setInterval(() => {
      if (!connected || remote.playerState !== "PLAYING") return;
      remote.currentTime += 0.1;
      controller.emit("time");
    }, 100);
    const framework = {
      CastContext: {
        getInstance: () => ({
          ...context,
          setOptions: () => {},
          getCastState: () => (connected ? "CONNECTED" : "NOT_CONNECTED"),
          getCurrentSession: () => (connected ? session : null),
          requestSession: async () => {
            connected = true;
          },
        }),
      },
      CastContextEventType: { SESSION_STATE_CHANGED: "session", CAST_STATE_CHANGED: "cast" },
      SessionState: { SESSION_ENDED: "SESSION_ENDED" },
      CastState: { NOT_CONNECTED: "NOT_CONNECTED", CONNECTING: "CONNECTING", CONNECTED: "CONNECTED" },
      RemotePlayer: function () {
        return remote;
      },
      RemotePlayerController: function () {
        return {
          ...controller,
          muteOrUnmute: () => {
            remote.isMuted = !remote.isMuted;
          },
          setVolumeLevel: () => {},
          seek: () => controller.emit("time"),
          playOrPause: () => setPaused(!remote.isPaused),
        };
      },
      RemotePlayerEventType: { PLAYER_STATE_CHANGED: "playerState", CURRENT_TIME_CHANGED: "time" },
    };
    const media = {
      MediaInfo: function (this: object, src: string) {
        Object.assign(this, { src });
      },
      LoadRequest: function (this: object, info: object) {
        Object.assign(this, { media: info });
      },
      GenericMediaMetadata: function () {},
      MetadataType: {},
      StreamType: {},
      IdleReason: { FINISHED: "FINISHED" },
      PlayerState: { PLAYING: "PLAYING", PAUSED: "PAUSED", IDLE: "IDLE", BUFFERING: "BUFFERING" },
    };
    const chrome = (window as unknown as { chrome?: object }).chrome ?? {};
    Object.assign(window, {
      tv,
      cast: { framework },
      chrome: Object.assign(chrome, { cast: { AutoJoinPolicy: {}, media } }),
    });
  });
}

const tv = (page: Page) =>
  page.evaluate(() => {
    const { loads, src, paused, time } = (window as unknown as TvWindow).tv;
    return { loads, src, paused, time };
  });

const castButtonStack = { actionButtonStackConfig: [{ id: "1", type: "button", buttonType: "cast", pinned: false }] };

async function connect(page: Page) {
  await currentSlide(page).getByRole("button", { name: "Cast to a device" }).click();
  await expect(currentSlide(page).locator(".vjs-tech-chromecast")).toBeVisible();
  await expect.poll(async () => (await tv(page)).src).not.toBeNull();
}

/** Move to the next or previous slide. (`changeSlideWithKeyboard` waits for it to play in the browser.) */
async function changeSlide(page: Page, direction: "next" | "previous") {
  const index = (await currentIndex(page)) + (direction === "next" ? 1 : -1);
  await page.keyboard.press(direction === "next" ? "ArrowDown" : "ArrowUp");
  await expect(slideAt(page, index)).toHaveAttribute("data-current-video", "true");
}

test.beforeEach(async ({ page }) => addChromecast(page));
test.afterEach(async ({ request }) => setTvConfig(request, null));

test("a Chromecast plays only the current video, following the feed", async ({ page, request }) => {
  await bootFeed(page, request, castButtonStack);
  await connect(page);
  const first = (await tv(page)).src;
  await page.waitForTimeout(500); // Long enough for a slide loaded ahead to take the Chromecast
  expect((await tv(page)).loads).toHaveLength(1);

  await changeSlide(page, "next");
  await expect.poll(async () => (await tv(page)).src).not.toBe(first);
  const second = (await tv(page)).src;
  await expect.poll(async () => (await tv(page)).paused).toBe(false);
  // The slide left is back to playing in the browser
  await expect(slideAt(page, 0).locator("video")).toHaveCount(1);
  await expect(slideAt(page, 1).locator(".vjs-tech-chromecast")).toBeVisible();

  await changeSlide(page, "previous");
  await expect.poll(async () => (await tv(page)).src).toBe(first);
  expect(second).not.toBe(first);
  await page.waitForTimeout(500);
  expect((await tv(page)).loads).toHaveLength(3);
  expect((await tv(page)).paused).toBe(false);
});

test("tapping the video pauses and plays the Chromecast", async ({ page, request }) => {
  await bootFeed(page, request, castButtonStack);
  await connect(page);
  await expect.poll(async () => (await tv(page)).paused).toBe(false);

  const { x, y, width, height } = await box(currentSlide(page));
  const tapVideo = () => page.mouse.click(x + width / 2, y + height / 2);
  await tapVideo();
  await expect.poll(async () => (await tv(page)).paused).toBe(true);
  await tapVideo();
  await expect.poll(async () => (await tv(page)).paused).toBe(false);
});

test("toggling looping while casting works", async ({ page, request }) => {
  await bootFeed(page, request, { ...castButtonStack, looping: false });
  await connect(page);
  await page.keyboard.press("l");
  await page.waitForTimeout(300);
  await expect(currentSlide(page).locator(".vjs-tech-chromecast")).toBeVisible();
  expect((await tv(page)).loads).toHaveLength(1);
});

test("a marker plays from the start of its clip on the Chromecast", async ({ page, request }) => {
  await bootFeed(page, request, {
    ...castButtonStack,
    channels: [allMarkersChannel],
    lastViewedChannelId: "all-markers",
  });
  await connect(page);
  await changeSlide(page, "next");
  await expect.poll(async () => (await tv(page)).loads.length).toBe(2);
  const clipStart = await currentSlide(page)
    .locator(".video-js")
    .first()
    .evaluate((element) => (element as unknown as { player: { startOffset(): number } }).player.startOffset());
  expect(clipStart).toBeGreaterThan(0);
  expect((await tv(page)).loads[1].currentTime).toBeCloseTo(clipStart, 0);
});

test("the video plays on in the browser once the Chromecast disconnects", async ({ page, request }) => {
  await bootFeed(page, request, castButtonStack);
  await connect(page);
  await changeSlide(page, "next");
  await expect(currentSlide(page).locator(".vjs-tech-chromecast")).toBeVisible();
  await expect.poll(async () => (await tv(page)).loads.length).toBe(2);

  await page.evaluate(() => (window as unknown as TvWindow).tv.disconnect());
  await expect
    .poll(() =>
      currentSlide(page)
        .locator("video")
        .first()
        .evaluate((video: HTMLVideoElement) => video.paused),
    )
    .toBe(false);
  await expect(currentSlide(page).getByRole("button", { name: "Cast to a device" })).toBeVisible();
  await expect(slideAt(page, 0).locator("video")).toHaveCount(1);
});
