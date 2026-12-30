import { useCallback, useEffect, useRef, useState } from "react";
import { type GestureDemos, useGestureDemos } from "../../base/gestureDemos";
import { useGlobalState } from "../../base/globalState";
import { useJumpListState } from "../../shared/state/jumpListState";
import { onGamepadUse } from "../input/shortcut-actions/input";
import type { Point } from "../../base/viewport-rotation";
import type { Demonstration, Stage } from "./demonstrations";
import type { GuideNote } from "./guide-screens";
import { prefersReducedMotion } from "../../shared/helpers/reduced-motion";

/** Before the first one, for the note to be read, and between them */
const START_DELAY = 900;
const GAP = 1100;

/** Thrown out of a demonstration that's been stopped */
class Stopped extends Error {}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

type StageOptions = {
  finger: HTMLElement;
  page: Stage["page"];
  isStopped: () => boolean;
  reducedMotion: boolean;
  /** Whether what's shown with reduced motion stays, with no other demonstration to get to */
  staysAtRest: boolean;
};

function createStage({ finger, page, isStopped, reducedMotion, staysAtRest }: StageOptions): Stage {
  let at: Point = { x: 0, y: 0 };
  const place = (to: Point) => {
    at = to;
    finger.style.left = `${to.x}px`;
    finger.style.top = `${to.y}px`;
  };
  const check = () => {
    if (isStopped()) throw new Stopped();
  };
  const wait = async (duration: number) => {
    await new Promise((resolve) => setTimeout(resolve, duration));
    check();
  };
  return {
    page,
    reducedMotion,
    wait,
    async appear(to) {
      place(to);
      finger.classList.add("shown");
      await wait(350);
    },
    async press() {
      finger.classList.add("pressed");
      await wait(200);
    },
    async lift() {
      finger.classList.remove("pressed", "shown");
      await wait(250);
    },
    async moveTo(to, duration, onMove) {
      const from = at;
      const start = performance.now();
      let progress = reducedMotion ? 1 : 0;
      do {
        if (!reducedMotion) {
          const now = await new Promise<number>(requestAnimationFrame);
          check();
          progress = Math.min(1, Math.max(0, now - start) / duration);
        }
        const eased = easeInOut(progress);
        place({ x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased });
        onMove?.(at);
      } while (progress < 1);
    },
    async rest(duration) {
      if (!reducedMotion) return wait(duration);
      do await wait(5000);
      while (staysAtRest);
    },
  };
}

/** Whether the user has something of what's demonstrated open themselves */
const isInUse = () => {
  const { holdList, list } = useJumpListState.getState();
  return useGlobalState.getState().thumbnailPanel !== null || holdList !== null || list !== null;
};

/**
 * Shows the notes' gestures with the app's own UI, over and over (or until one's "done"), until the user does anything
 * themselves: then it's left to them, and `stopped` until it's asked for again. Not started at all where `autoplay` is
 * false, or they already have what it'd show open.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export function useDemonstrations({
  notes,
  autoplay,
  fingerRef,
  page,
  onDone,
}: {
  notes: readonly GuideNote[];
  autoplay: boolean;
  fingerRef: React.RefObject<HTMLElement>;
  page: Stage["page"];
  /** Called with the note of one that's finished, having opened what it's about */
  onDone?: (note: GuideNote) => void;
}) {
  const [stopped, setStopped] = useState(false);
  const [current, setCurrent] = useState<GuideNote | null>(null);
  // Asked for again, by how many times, for the notes it was asked for on
  const [replay, setReplay] = useState<{ notes: readonly GuideNote[]; count: number }>();
  const isReplay = replay?.notes === notes;
  /** Whether what's going on in the app is a demonstration, rather than the user */
  const runningRef = useRef(false);
  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // biome-ignore lint/correctness/useExhaustiveDependencies: being asked for again starts them again
  useEffect(() => {
    setStopped(false);
    // Each only once, if several notes are about the same one
    const demos = notes.filter(
      (note, i): note is GuideNote & { demonstration: Demonstration } =>
        !!note.demonstration && notes.findIndex(({ demonstration }) => demonstration === note.demonstration) === i,
    );
    const finger = fingerRef.current;
    if (!demos.length || !finger) return;
    if (isReplay) {
      useGestureDemos.getState().holdList?.close();
      useGestureDemos.getState().timeline?.hide();
      // One the user's kept open
      useJumpListState.setState({ list: null });
    } else if (!autoplayRef.current || isInUse()) {
      setStopped(true);
      return;
    }

    let ended = false;
    let playing: GestureDemos | null = null;
    /** Puts the app back as it was, or with `handOver` leaves what's open in it for the user */
    const clear = (handOver = false) => {
      finger.classList.remove("shown", "pressed");
      setCurrent(null);
      if (!playing) return;
      const { video, holdList, jumpList, timeline, overview } = playing;
      playing = null;
      if (!(handOver && holdList?.isResting())) holdList?.close();
      jumpList?.close();
      // Once they're no longer moving it
      video?.end();
      timeline?.end({ leaveOpen: handOver });
      overview?.cancel();
    };
    const end = (handOver = false) => {
      ended = true;
      clear(handOver);
      runningRef.current = false;
    };

    const play = async () => {
      runningRef.current = true;
      await new Promise((resolve) => setTimeout(resolve, START_DELAY));
      for (let i = 0; !ended; i = (i + 1) % demos.length) {
        const app = useGestureDemos.getState();
        playing = app;
        if (demos.length > 1) setCurrent(demos[i]);
        const stage = createStage({
          finger,
          page,
          // The slide showing it may have gone, or its frames only just loaded
          isStopped: () => ended || useGestureDemos.getState() !== app,
          reducedMotion: prefersReducedMotion(),
          staysAtRest: demos.length === 1,
        });
        try {
          if ((await demos[i].demonstration(stage, app)) === "done") {
            end();
            onDoneRef.current?.(demos[i]);
            return;
          }
        } catch (error) {
          if (!(error instanceof Stopped)) throw error;
        } finally {
          if (!ended) clear();
        }
        await new Promise((resolve) => setTimeout(resolve, GAP));
      }
    };
    void play();

    // Before the app hears of it, so it's as it was for whatever's being done
    const stopForUser = (handOver = false) => {
      if (ended) return;
      end(handOver);
      setStopped(true);
    };
    const onInput = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const inGuide = event.target.closest(".GuideOverlay") !== null;
      // Shortcuts work with the focus on the guide's buttons too, so there only the keys for using those aren't for the app
      if (
        event instanceof KeyboardEvent
          ? ["Tab", "Escape", ...(inGuide ? ["Enter", " "] : [])].includes(event.key)
          : inGuide
      )
        return;
      // Pressing what it's opened, they've taken it up. The progress bar's under the frames, but starts something new
      stopForUser(event.type === "pointerdown" && !event.target.closest(".vjs-control-bar"));
    };
    const stopListeningToGamepad = onGamepadUse(() => stopForUser());
    const events = ["pointerdown", "keydown", "wheel"] as const;
    events.forEach((type) => window.addEventListener(type, onInput, { capture: true, passive: true }));
    return () => {
      events.forEach((type) => window.removeEventListener(type, onInput, { capture: true }));
      stopListeningToGamepad();
      if (!ended) end();
    };
  }, [notes, page, fingerRef, replay]);

  return {
    /** The note whose gesture is being shown, if there's more than one that's shown in turn */
    current,
    stopped,
    runningRef,
    showAgain: useCallback(() => setReplay((previous) => ({ notes, count: (previous?.count ?? 0) + 1 })), [notes]),
  };
}
