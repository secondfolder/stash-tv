import { type HoldListDemo, type TimelineDemo } from "../../store/gestureDemos";
import { useJumpMenuState } from "../../store/jumpMenuState";
import { rowY, skipButtonOffset, skipButtonsY } from "../../helpers/hold-list-geometry";
import type { Point } from "../../helpers/viewport-rotation";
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
  page: { width: number, height: number };
};

export type DemoApp = { holdList: HoldListDemo | null, timeline: TimelineDemo | null };

/** Shows a gesture with the app's own UI. Returns without doing anything if the app can't show it right now */
export type Demonstration = (stage: Stage, app: DemoApp) => Promise<void>;

/** How far to a side of where it's held the finger leans: past the icon there, so it can be seen */
const LEAN = 62;

/** Presses the video and waits for the list. Returns where things on it are */
async function holdVideo(stage: Stage, list: HoldListDemo) {
  const slide = document.querySelector(currentSlide)?.getBoundingClientRect();
  if (!slide) return null;
  const held = { x: slide.x + slide.width / 2, y: slide.y + slide.height * 0.6 };
  await stage.appear(held);
  await stage.press();
  await stage.wait(300);
  list.open(held);
  await stage.wait(600);
  const open = useJumpMenuState.getState().holdList;
  if (!open) return null;
  const { layout } = open;
  return {
    /** To a side of the third speed */
    speed: (side: -1 | 1) => ({ x: held.x + side * LEAN, y: slide.y + rowY(layout, Math.min(2, layout.rowCount - 1)) }),
    skipForwards: { x: slide.x + layout.labelsX + skipButtonOffset, y: slide.y + skipButtonsY(layout) },
  };
}

export const slideToSpeed: Demonstration = async (stage, { holdList }) => {
  const places = holdList && await holdVideo(stage, holdList);
  if (!places) return;
  await stage.moveTo(places.speed(1), 900, holdList.pointAt);
  await stage.rest(2000);
  holdList.release();
  await stage.lift();
};

export const leanLeft: Demonstration = async (stage, { holdList }) => {
  const places = holdList && await holdVideo(stage, holdList);
  if (!places) return;
  await stage.moveTo(places.speed(1), 700, holdList.pointAt);
  await stage.wait(700);
  await stage.moveTo(places.speed(-1), 600, holdList.pointAt);
  await stage.rest(2000);
  holdList.release();
  await stage.lift();
};

export const jumpInstead: Demonstration = async (stage, { holdList }) => {
  const places = holdList && await holdVideo(stage, holdList);
  if (!places) return;
  await stage.moveTo(places.skipForwards, 500, holdList.pointAt);
  await stage.wait(700);
  holdList.release();
  await stage.lift();
  await stage.rest(2400);
  holdList.close();
};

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
  const scrub = ({ x }: Point) => timeline.scrubTo(start + (end - start) * (x - from.x) / (to.x - from.x));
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

/** A frame that isn't the one the video's on: a few along if they fit, so it looks different */
export const ANOTHER_FRAME = [
  ".timeline-frame.current + * + * + .timeline-frame",
  ".timeline-frame.current + * + .timeline-frame",
  ".timeline-frame.current + .timeline-frame",
  ".timeline-frame",
];

export const tapFrame: Demonstration = async (stage, { timeline }) => {
  if (!timeline?.hasFrames || !timeline.begin()) return;
  timeline.show();
  await stage.wait(900);
  const frame = findShownElement(ANOTHER_FRAME, stage.page);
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
