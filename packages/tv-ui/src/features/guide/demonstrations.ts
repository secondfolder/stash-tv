import type { GestureDemos, HoldListDemo, TimelineDemo, VideoDemo } from "../../base/gestureDemos";
import { useJumpListState } from "../../shared/state/jumpListState";
import { rowY } from "../../shared/helpers/hold-list-geometry";
import type { Point } from "../../base/viewport-rotation";
import { currentSlide, findShownElement } from "./guide-targets";

/** What a demonstration's done with: a fingertip, drawn over the app, and time passing. All in the app's coordinates */
export type Stage = {
  /** Shows the fingertip, above the screen */
  appear(at: Point): Promise<void>;
  press(): Promise<void>;
  lift(): Promise<void>;
  /** Moves the fingertip in a straight line, calling `onMove` with where it is as it goes */
  moveTo(to: Point, duration: number, onMove?: (at: Point) => void): Promise<void>;
  wait(duration: number): Promise<void>;
  /** Gives what's now shown time to be looked at. With reduced motion it's what's left showing */
  rest(duration: number): Promise<void>;
  page: { width: number; height: number };
  reducedMotion: boolean;
};

/**
 * Shows a gesture with the app's own UI. Returns without doing anything if the app can't show it right now. It's shown
 * over and over, unless it returns "done": then what it's opened is left open, for the user.
 */
export type Demonstration = (stage: Stage, app: GestureDemos) => Promise<void | "done">;

/** How far to a side of where it's held the finger leans: past the icon there, so it can be seen */
const LEAN = 62;

/**
 * Has the video put back as it is now once the demonstration's over, so it can really be played and jumped through.
 * Returns whether it has to be left still instead: if it hasn't loaded, or with reduced motion, as what the
 * demonstration ends on is left showing, and the video would go on to its end.
 */
const mustStayStill = (stage: Stage, video: VideoDemo | null) => stage.reducedMotion || !video?.begin();

/** After letting go, for where that's left the video to be seen before it's put back */
const RESULT_SHOWN = 900;

/**
 * Where on the video holding it is suggested, as fractions of its size: low enough for the list, which goes up from
 * there, to have room, and for a thumb to reach
 */
export const PLACE_TO_HOLD = [0.5, 0.75] as const;

/** Presses the video and waits for the list. Returns where things on it are */
async function holdVideo(stage: Stage, list: HoldListDemo, still: boolean) {
  const slide = document.querySelector(currentSlide)?.getBoundingClientRect();
  if (!slide) return null;
  const held = { x: slide.x + slide.width * PLACE_TO_HOLD[0], y: slide.y + slide.height * PLACE_TO_HOLD[1] };
  await stage.appear(held);
  await stage.press();
  await stage.wait(300);
  list.open(held, { still });
  await stage.wait(600);
  const open = useJumpListState.getState().holdList;
  if (!open) return null;
  const { layout } = open;
  return {
    /** To a side of a speed, by its row from where it's held */
    speed: (row: number, side: -1 | 1) => ({
      x: held.x + side * LEAN * layout.scale,
      y: slide.y + rowY(layout, Math.min(row, layout.rowCount - 1)),
    }),
  };
}

/** Holds the video for the list of speeds, slides along it and to either side, and lets go */
export const holdAndSlide: Demonstration = async (stage, { holdList, video }) => {
  const places = holdList && (await holdVideo(stage, holdList, mustStayStill(stage, video)));
  if (!places) return;
  // Long enough for what's on it at first to be seen: the jump buttons go once it's off 1x
  await stage.wait(1300);
  await stage.moveTo(places.speed(0, 1), 500, holdList.pointAt);
  await stage.wait(600);
  await stage.moveTo(places.speed(2, 1), 900, holdList.pointAt);
  await stage.wait(1200);
  await stage.moveTo(places.speed(2, -1), 600, holdList.pointAt);
  await stage.rest(1700);
  holdList.release();
  await stage.lift();
  await stage.wait(RESULT_SHOWN);
};

/** Holds the keys for one of the lists, chooses from it, uses what's chosen, and lets go */
const showJumpList =
  (kind: "jump" | "skim"): Demonstration =>
  async (stage, { jumpList, video }) => {
    if (!jumpList) return;
    const still = mustStayStill(stage, video);
    // Whichever way there's room
    const direction = (video?.position() ?? 0) < 0.6 ? "forwards" : "backwards";
    if (!jumpList.open(kind)) return;
    await stage.wait(1400);
    for (let i = 0; i < 2; i++) {
      // Up, unless there's nothing above: a short video has little to choose from
      jumpList.choose((useJumpListState.getState().list?.selected ?? 0) > 0 ? -1 : 1);
      await stage.wait(950);
    }
    jumpList.use(direction, { still });
    // A jump's a tap, and skimming lasts as long as the key's held
    await stage.rest(kind === "jump" ? 500 : 1500);
    jumpList.use(null);
    await stage.wait(900);
    jumpList.close();
    await stage.wait(RESULT_SHOWN);
  };

export const holdJumpKey = showJumpList("jump");
export const holdSkimKeys = showJumpList("skim");

/** Where a finger would be on the progress bar with the video at `position` */
function onProgressBar(position: number): Point | null {
  const bar = document.querySelector(`${currentSlide} .vjs-progress-holder`)?.getBoundingClientRect();
  return bar ? { x: bar.x + bar.width * position, y: bar.y + bar.height / 2 } : null;
}

export const dragToScrub: Demonstration = async (stage, { timeline }) => {
  if (!timeline?.begin()) return;
  const start = timeline.position();
  // Whichever way there's room, and back to where it was
  const end = start + (start < 0.6 ? 0.3 : -0.3);
  const from = onProgressBar(start);
  const to = onProgressBar(end);
  if (!from || !to) return;
  const scrub = ({ x }: Point) => timeline.scrubTo(start + ((end - start) * (x - from.x)) / (to.x - from.x));
  await stage.appear(from);
  await stage.press();
  await stage.moveTo(to, 1500, scrub);
  await stage.rest(700);
  await stage.moveTo(from, 1200, scrub);
  await stage.lift();
};

/** Closes the frames, giving them time to slide away */
async function hideFrames(stage: Stage, timeline: TimelineDemo) {
  timeline.hide();
  await stage.wait(300);
}

export const pullUpFrames: Demonstration = async (stage, { timeline }) => {
  if (!timeline?.hasFrames || !timeline.begin()) return;
  const from = onProgressBar(timeline.position());
  if (!from) return;
  await stage.appear(from);
  await stage.press();
  await stage.moveTo({ x: from.x, y: from.y - timeline.stripHeight() }, 1100, ({ y }) => timeline.pull(from.y - y));
  await stage.wait(300);
  timeline.letGo();
  await stage.lift();
  await stage.rest(2200);
  await hideFrames(stage, timeline);
};

/** Frames that aren't the one the video's on */
export const OTHER_FRAMES = ".timeline-frame:not(.current)";

/** The frame near here is the one to tap: to the right, so the line to it from its note doesn't cross the others' */
export const FRAME_TO_TAP = [0.78, 0.8] as const;

export const tapFrame: Demonstration = async (stage, { timeline }) => {
  if (!timeline?.hasFrames || !timeline.begin()) return;
  timeline.show();
  await stage.wait(900);
  const frame = findShownElement([OTHER_FRAMES], stage.page, FRAME_TO_TAP);
  if (!frame) return;
  const { x, y, width, height } = frame.box;
  await stage.appear({ x: x + width / 2, y: y + height / 2 });
  await stage.rest(900);
  await stage.press();
  timeline.pick(Number(frame.element.getAttribute("data-tile-index")));
  await stage.lift();
  await stage.wait(1900);
  await hideFrames(stage, timeline);
};

export const pullOutOverview: Demonstration = async (stage, { overview }) => {
  if (!overview) return;
  const from = overview.handle();
  const { distance, inwards } = overview.firstColumn();
  await stage.appear(from);
  await stage.press();
  await stage.moveTo({ x: from.x + distance * inwards, y: from.y }, 1400, ({ x }) =>
    overview.pull((x - from.x) * inwards),
  );
  await stage.wait(350);
  overview.letGo();
  await stage.lift();
  return "done";
};
