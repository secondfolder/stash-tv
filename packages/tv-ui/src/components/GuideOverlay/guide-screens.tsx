import React from "react";
import { type GuideLayout, type GuideScreenId, useGlobalState } from "../../base/globalState";
import type { ActionButtonStackConfig } from "../../features/action-buttons/ActionButtonStack";
import { useTvConfig } from "../../config/tvConfig";
import { useGestureDemos } from "../../base/gestureDemos";
import { HoveredFramePin, ReturnPin } from "../../features/playback/TimelineFrames/pins";
import {
  type Demonstration,
  dragToScrub,
  FRAME_TO_TAP,
  holdAndSlide,
  holdJumpKey,
  holdSkimKeys,
  OTHER_FRAMES,
  PLACE_TO_HOLD,
  pullOutOverview,
  pullUpFrames,
  tapFrame,
} from "./demonstrations";
import { currentSlide } from "./guide-targets";
import { type ShortcutHint, ShortcutKey, WithKeys } from "./ShortcutHints";
import { useChannelsState } from "../../features/channels/channelsState";

/** One thing the guide says about a screen, and what on the screen it's about */
export type GuideNote = {
  /**
   * What it points at, as selectors: the first that's showing, looked for in the current slide first, then anywhere in
   * the app. None for one that points at nothing. Beside the app, it's only shown while one of them is
   */
  target?: readonly string[];
  /** Of everything that matches, points at what's nearest to here, as fractions of the app's size, not the first */
  nearest?: readonly [x: number, y: number];
  /** Notes with the same slot take each other's place: the last whose target's showing is shown, or the first if none is */
  slot?: string;
  /** Left out while this is showing: it doesn't apply then, or what it points at is covered */
  notWith?: string;
  /** Left out where they're shown one at a time until its target's showing */
  onlyWhileShown?: boolean;
  /**
   * Shown for as long as this is, rather than its target: with that out of sight, it points at nothing. For one that's
   * as true without it, like how to use any of a list's items
   */
  shownWhile?: string;
  /** Puts the app how the note's about it, where that isn't how its page does: used where they're shown one at a time */
  open?: () => void;
  /** What opening in the app moves the guide to this note */
  shownWith?: string;
  /** The same, but only from its page's other steps: for something that opens too easily to be followed from anywhere */
  shownWithOnPage?: string;
  /** What it points at is only there at times (during a gesture, say, which it says how to do), so isn't missing otherwise */
  mayBeAbsent?: boolean;
  /** Shows how it's done, in the app, for a gesture there's nothing to point at until it's made */
  demonstration?: Demonstration;
  /**
   * About where in the app what it's about will be, as fractions of its size, for something that comes and goes or
   * moves: the note's placed by this so it stays still, and keeps its place while it isn't shown
   */
  expectedAt?: [x: number, y: number];
  /** Whether what it's about is there at all with the user's action buttons. If not it's left out */
  available?: (actionButtons: readonly ActionButtonStackConfig[]) => boolean;
  /** Where in the target it points, as fractions of its box (its middle by default) */
  at?: readonly [x: number, y: number];
  /** Points with a dot, rather than outlining it */
  dot?: boolean;
  /** How far the outline is from it, in px on the screen, for something that'd be hard to make out with it close */
  outlinePadding?: readonly [x: number, y: number];
  /** A copy of what it's about, shown beside its text in place of pointing at it, where another line would be one too many */
  picture?: React.ReactNode;
  /** Shown over the app with it, where notes are shown one at a time (a swipe only with a touch screen) */
  overlay?: "swipe" | "tap-areas";
  /** Only where notes are shown one at a time: elsewhere it's shown over the app instead */
  singleOnly?: boolean;
  title: string;
  /** With a touch screen, and without one where that's different */
  touch: React.ReactNode;
  desktop?: React.ReactNode;
  /** The keyboard shortcuts for it, shown after its text, touch screen or not: a guide read on a phone is remembered later */
  shortcuts?: readonly ShortcutHint[];
  /** `desktop` says what its shortcuts are itself, so they're only shown after `touch` */
  shortcutsInDesktop?: boolean;
  /** Left out where notes are shown one at a time, to keep to the essentials */
  besideOnly?: boolean;
};

const RETURN_PIN = '[data-testid="TimelineFrames--return-pin"].shown';

/** The frame the video's on, once it's been moved with the frames open */
const PICKED_FRAME = `.MediaSlide:has(${RETURN_PIN}) .timeline-frame.current`;

/** One of the lists opened by its key being held, and the same while it's being used, or kept open to be */
const JUMP_LIST = '.JumpList[data-kind="jump"]';
const SKIM_LIST = '.JumpList[data-kind="skim"]';
const inUse = (list: string) => `${list} .arrow.held, ${list} .close-row`;
/** In place of how to use a key the user's taken away */
const NO_KEY = <>It has no key right now. Give it one in the settings, under Keyboard Shortcuts.</>;

const CHANNEL_KEYS = (
  <WithKeys actions={["next-channel", "previous-channel"]} otherwise={null}>
    {" "}
    or press <ShortcutKey action="next-channel" /> to view the next channel and{" "}
    <ShortcutKey action="previous-channel" /> to view the previous
  </WithKeys>
);

const OPENING_OVERVIEW = (
  <>
    the bar inwards to open the feed overview
    <WithKeys actions={["feed-overview"]} otherwise={null}>
      {" "}
      (or press <ShortcutKey action="feed-overview" />)
    </WithKeys>
    . Or slide the bar up or down to scroll through the videos.
    <WithKeys actions={["first", "last"]} otherwise={null}>
      {" "}
      Press <ShortcutKey action="first" /> to go to the first video and <ShortcutKey action="last" /> for the last.
    </WithKeys>
  </>
);

/** The frames' tab, with the panel at one of its levels of rows, or all the way out */
const FRAMES_TAB = ".timeline-frames-tab:not(.inside)";
const FULL_FRAMES_TAB = ".timeline-frames-tab.inside";

/** Buttons that, when they're there, always have options when held, whatever the device or video, best first */
const ALWAYS_HOLDABLE = ["rotate", "zoom", "playback-rate", "change-channel"];
/** ...and those that only sometimes do (volume doesn't on iOS) */
const SOMETIMES_HOLDABLE = ["loop", "volume"];
/** Not those in a folder's preview, which are only icons */
const holdable = (buttonType: string) => `.ActionButton.has-hold-options.${buttonType}:not(.icon-only)`;

export type GuideStep = {
  id: string;
  title: string;
  layout: GuideLayout;
  notes: GuideNote[];
  /** What its demonstrations are of, for the button to show them again: a gesture unless it says */
  demonstrates?: "shortcut";
};

export type GuideScreen = {
  id: GuideScreenId;
  title: string;
  /** Puts the app on the screen it's about */
  open: () => void;
  steps: GuideStep[];
};

const openScreen = (state: { settings?: "channels" | "ui"; overview?: boolean; keepFrames?: boolean }) => () => {
  const { set, get } = useGlobalState.getState();
  // Nothing could be pointed at with it hidden
  if (!useTvConfig.getState().uiVisible) useTvConfig.getState().set("uiVisible", true);
  if (state.settings) {
    set("settingsSection", state.settings);
    // Edits to a channel's filter are kept, unsaved, so it can be gone back to
    useChannelsState.getState().set("channelFilterEditor", null);
  }
  set("showSettings", !!state.settings);
  const panel = get("thumbnailPanel");
  if (state.overview) {
    // Left as wide as it is if it's already open
    if (panel?.kind !== "feed") set("thumbnailPanel", { kind: "feed", columns: 1 });
  } else if (panel?.kind === "timeline") {
    if (!state.keepFrames) useGestureDemos.getState().timeline?.hide();
  } else set("thumbnailPanel", null);
};

/** The feed overview closed, and open. It's still closed while it's being pulled out, until it's let go of */
const CLOSED_OVERVIEW = '.FeedOverview[data-columns="0"]';
const OPEN_OVERVIEW = '.FeedOverview:not([data-columns="0"])';
/** ...and pulled all the way out, as a grid filling the screen */
const FULL_OVERVIEW = '.FeedOverview[data-columns="grid"]';

const hasButton =
  (...buttonTypes: string[]) =>
  (actionButtons: readonly ActionButtonStackConfig[]) =>
    actionButtons.some((item) => item.type === "button" && buttonTypes.includes(item.buttonType));

export const GUIDE_SCREENS: GuideScreen[] = [
  {
    id: "watching",
    title: "Watching",
    open: openScreen({}),
    steps: [
      {
        id: "watching",
        title: "Watching",
        layout: { notes: "both-sides", row: "caption" },
        notes: [
          {
            overlay: "swipe",
            title: "Next video",
            touch: <>Swipe up. Swipe down to go back.</>,
            desktop: (
              <>
                Scroll down
                <WithKeys actions={["next"]} otherwise={null}>
                  {" "}
                  or press <ShortcutKey action="next" />
                </WithKeys>{" "}
                to see the next video. Scroll up
                <WithKeys actions={["previous"]} otherwise={null}>
                  {" "}
                  or press <ShortcutKey action="previous" />
                </WithKeys>{" "}
                to go back.
              </>
            ),
            shortcutsInDesktop: true,
            shortcuts: [
              { actions: ["next"], does: "next" },
              { actions: ["previous"], does: "back" },
            ],
          },
          {
            overlay: "tap-areas",
            singleOnly: true,
            title: "Tap the video",
            touch: <>Tap in one of these regions to control playback.</>,
            desktop: <>Click in one of these regions to control playback.</>,
            shortcuts: [
              { actions: ["seek-backwards"], does: "skip back" },
              { actions: ["play-pause"], does: "play or pause" },
              { actions: ["seek-forwards"], does: "skip ahead" },
            ],
          },
          {
            target: [...ALWAYS_HOLDABLE, ...SOMETIMES_HOLDABLE].map(holdable),
            available: hasButton(...ALWAYS_HOLDABLE, ...SOMETIMES_HOLDABLE),
            shownWith: ".hold-side-panel",
            title: "Hold for more",
            touch: <>Some buttons, like this one, open more options when held.</>,
          },
          {
            target: [".folder:has(.rate-scene)", ".folder"],
            available: (items) => items.some(({ type }) => type === "folder"),
            shownWith: ".folder.open",
            title: "Folders",
            touch: <>Four small icons are a folder of more buttons. Tap it to open it.</>,
            desktop: <>Four small icons are a folder of more buttons. Click it to open it.</>,
          },
          {
            target: [".ActionButton.ui-visibility"],
            available: hasButton("ui-visibility"),
            shownWith: ".ActionButtonStack:not(.active) .ActionButton.ui-visibility",
            title: "Hide everything",
            touch: <>Just the video. Tap again to bring it back.</>,
            desktop: <>Just the video. Click again to bring it back.</>,
          },
        ],
      },
    ],
  },
  {
    id: "gestures",
    title: "Seek video",
    open: openScreen({ keepFrames: true }),
    steps: [
      {
        id: "hold",
        title: "Mobile quick seek",
        layout: { notes: "both-sides", row: "steps" },
        notes: [
          {
            // A good place to hold it, until it is
            target: [`${currentSlide}:not(:has(.HoldList))`],
            at: PLACE_TO_HOLD,
            dot: true,
            shownWhile: currentSlide,
            demonstration: holdAndSlide,
            expectedAt: [0.3, 0.2],
            title: "Hold the video",
            touch: <>Tap and hold on the video to show the fast forward and rewind menu.</>,
            desktop: <>Click and hold on the video to show the fast forward and rewind menu.</>,
            shortcuts: [
              { actions: ["seek-forwards"], held: true, does: "fast forward" },
              { actions: ["seek-backwards"], held: true, does: "rewind" },
            ],
          },
          {
            slot: "across",
            target: [".HoldList.speeds .option.selected"],
            shownWith: ".HoldList.speeds .option",
            mayBeAbsent: true,
            demonstration: holdAndSlide,
            expectedAt: [0.4, 0.55],
            title: "Slide left or right",
            touch: <>Right to fast forward, left to rewind, at the selected speed. Let go to stop.</>,
          },
          {
            slot: "across",
            target: [".HoldList.jumps .option:nth-child(2)", ".HoldList.jumps .option"],
            shownWith: ".HoldList.jumps .option",
            mayBeAbsent: true,
            onlyWhileShown: true,
            expectedAt: [0.4, 0.55],
            title: "Jump by an amount",
            touch: <>Tap an amount to jump by it. The jump buttons change which way.</>,
            desktop: <>Click an amount to jump by it. The jump buttons change which way.</>,
          },
          {
            target: [".HoldList.speeds .option:nth-child(4)", ".HoldList.speeds .option:nth-child(2)"],
            notWith: ".HoldList.jumps .option",
            mayBeAbsent: true,
            demonstration: holdAndSlide,
            expectedAt: [0.6, 0.3],
            title: "Slide up or down",
            touch: <>Changes the speed.</>,
            shortcuts: [
              {
                actions: ["list-increase", "list-decrease"],
                whileHolding: ["jump-list", "skim-list"],
                does: "change speed",
              },
            ],
          },
          {
            slot: "skips",
            target: [".HoldList.speeds .skip.forwards:not(.away)"],
            mayBeAbsent: true,
            demonstration: holdAndSlide,
            expectedAt: [0.6, 0.7],
            title: "Jump instead",
            touch: <>Slide to a jump button and let go, to jump by a set amount.</>,
            shortcuts: [{ actions: ["jump-list"], held: true, does: "jump list" }],
          },
          {
            slot: "skips",
            target: [".HoldList.jumps .CloseIcon"],
            mayBeAbsent: true,
            onlyWhileShown: true,
            expectedAt: [0.6, 0.7],
            title: "Close the jumps",
            touch: <>They stay open to jump again. Tap here when you’re done.</>,
            desktop: <>They stay open to jump again. Click here when you’re done.</>,
          },
        ],
      },
      {
        id: "keys",
        title: "Desktop quick seek",
        demonstrates: "shortcut",
        layout: { notes: "both-sides", row: "steps" },
        notes: [
          // About the jumps on the left, and the speeds on the right. They point at nothing, so they're there all the time
          // rather than coming and going with the lists
          {
            shownWithOnPage: JUMP_LIST,
            demonstration: holdJumpKey,
            expectedAt: [0.2, 0.2],
            title: "Hold for jumps",
            touch: (
              <WithKeys actions={["jump-list"]} otherwise={NO_KEY}>
                Hold <ShortcutKey action="jump-list" /> on a keyboard to show a list of amounts to jump by.
              </WithKeys>
            ),
          },
          {
            demonstration: holdJumpKey,
            expectedAt: [0.2, 0.45],
            title: "Choose from the list",
            touch: <>Changes the amount or speed.</>,
            shortcuts: [{ actions: ["list-increase", "list-decrease"], whileHolding: ["jump-list"], does: "choose" }],
          },
          {
            // From another page, not as soon as it's open: its key's held for plenty of other things, like typing `?`
            shownWith: inUse(JUMP_LIST),
            demonstration: holdJumpKey,
            expectedAt: [0.2, 0.7],
            title: "Jump",
            touch: <>Goes back or ahead by the selected amount.</>,
            shortcuts: [{ actions: ["seek-backwards", "seek-forwards"], whileHolding: ["jump-list"], does: "jump" }],
          },
          {
            shownWithOnPage: SKIM_LIST,
            demonstration: holdSkimKeys,
            expectedAt: [0.8, 0.2],
            title: "Hold for speeds",
            touch: (
              <WithKeys actions={["jump-list", "skim-list"]} otherwise={NO_KEY}>
                Hold <ShortcutKey action="jump-list" /> and <ShortcutKey action="skim-list" /> for a list of speeds to
                rewind and fast forward at.
              </WithKeys>
            ),
          },
          {
            shownWith: inUse(SKIM_LIST),
            demonstration: holdSkimKeys,
            expectedAt: [0.8, 0.45],
            title: "Rewind or fast forward",
            touch: <>Goes at the selected speed for as long as it’s held.</>,
            shortcuts: [
              {
                actions: ["seek-backwards", "seek-forwards"],
                whileHolding: ["jump-list", "skim-list"],
                does: "rewind or fast forward",
              },
            ],
          },
          {
            slot: "keep",
            expectedAt: [0.8, 0.7],
            title: "Keep it open",
            touch: (
              <WithKeys actions={["jump-list"]} otherwise={NO_KEY}>
                Double tap <ShortcutKey action="jump-list" /> to use the list without holding anything.
              </WithKeys>
            ),
          },
          {
            slot: "keep",
            target: [".JumpList .close-row button"],
            mayBeAbsent: true,
            onlyWhileShown: true,
            expectedAt: [0.8, 0.7],
            title: "Close the list",
            touch: (
              <>
                Click this
                <WithKeys actions={["jump-list"]} otherwise={null}>
                  , or double tap <ShortcutKey action="jump-list" /> again
                </WithKeys>
                .
                <WithKeys actions={["skim-list"]} otherwise={null}>
                  {" "}
                  Tap <ShortcutKey action="skim-list" /> to switch between jumps and speeds.
                </WithKeys>
              </>
            ),
          },
        ],
      },
      {
        id: "scrub",
        title: "Show frames",
        layout: { notes: "below", row: "steps" },
        notes: [
          {
            // The knob follows the pointer, so it's where it's being dragged to
            target: [".vjs-progress-control .vjs-mouse-display", ".vjs-play-progress"],
            at: [1, 0.5],
            dot: true,
            notWith: FULL_FRAMES_TAB,
            demonstration: dragToScrub,
            expectedAt: [0.1, 0.9],
            title: "Drag to scrub",
            touch: <>Drag along the bar to move through the video.</>,
          },
          {
            slot: "bar",
            target: [".vjs-progress-holder"],
            notWith: FULL_FRAMES_TAB,
            // Round the times under it, but not the button beside it
            outlinePadding: [12, 25],
            demonstration: pullUpFrames,
            expectedAt: [0.3, 0.9],
            title: "Drag up for frames",
            touch: <>Drag up from the bar to see frames from the video.</>,
          },
          {
            slot: "bar",
            target: [RETURN_PIN],
            shownWith: RETURN_PIN,
            mayBeAbsent: true,
            onlyWhileShown: true,
            expectedAt: [0.3, 0.9],
            picture: <ReturnPin />,
            title: "Go back",
            touch: <>Tap this pin to go back to where the video was.</>,
            desktop: <>Click this pin to go back to where the video was.</>,
          },
          {
            slot: "tab",
            target: [FRAMES_TAB],
            shownWith: FRAMES_TAB,
            mayBeAbsent: true,
            demonstration: pullUpFrames,
            expectedAt: [0.5, 0.6],
            title: "More or fewer frames",
            touch: <>Drag this up to show more, or down to hide them.</>,
          },
          {
            slot: "tab",
            target: [FULL_FRAMES_TAB],
            shownWith: FULL_FRAMES_TAB,
            mayBeAbsent: true,
            onlyWhileShown: true,
            expectedAt: [0.5, 0.6],
            title: "Hide the frames",
            touch: <>Drag this down to hide them.</>,
          },
          {
            target: [PICKED_FRAME, OTHER_FRAMES],
            nearest: FRAME_TO_TAP,
            mayBeAbsent: true,
            demonstration: tapFrame,
            expectedAt: [0.7, 0.8],
            title: "Tap a frame to go there",
            touch: <>They stay open, so you can try another.</>,
          },
          {
            target: [".hovered-frame-pin.shown"],
            mayBeAbsent: true,
            onlyWhileShown: true,
            expectedAt: [0.9, 0.9],
            picture: <HoveredFramePin />,
            title: "Where the frame is",
            touch: <>This pin marks where the frame you’re pointing at is.</>,
          },
        ],
      },
    ],
  },
  {
    id: "channels",
    title: "Channels",
    open: openScreen({ settings: "channels" }),
    steps: [
      {
        id: "channels",
        title: "Channels",
        layout: { notes: "buttons-side", longNotes: true },
        notes: [
          {
            // About the whole page rather than anything on it, so above the others
            expectedAt: [1, 0],
            title: "What’s a channel?",
            touch: (
              <>
                A channel controls which videos are shown in the feed, and in what order. Generally it’s based on a
                scene or marker filter saved in Stash, but it can also be a playlist of videos you’ve picked yourself.
              </>
            ),
          },
          {
            target: [".channel.active"],
            title: "What you’re watching",
            touch: <>Tap one to watch it{CHANNEL_KEYS}.</>,
            desktop: <>Click one to watch it{CHANNEL_KEYS}.</>,
          },
          {
            target: [
              ".channel:not(.active) .controls",
              ".channel .controls",
              ".ChannelFilterEditorHeader",
              ".ItemListEditorHeader",
            ],
            shownWith: ".ChannelFilterEditorHeader, .ItemListEditorHeader",
            title: "Change what’s in it",
            touch: <>The feed updates as you edit. Nothing’s saved until you say so.</>,
          },
          {
            target: [".temporary-channels .channel"],
            mayBeAbsent: true,
            title: "Just for now",
            touch: <>Searches land here, and go when you close Stash TV. Tap + to keep one.</>,
            desktop: <>Searches land here, and go when you close Stash TV. Click + to keep one.</>,
            shortcuts: [{ actions: ["search"], does: "search" }],
          },
          {
            target: [".add-channel"],
            title: "Add your own",
            touch: <>From a filter you already have in Stash, or start a new one.</>,
          },
        ],
      },
    ],
  },
  {
    id: "overview",
    title: "Overview",
    // Closed, for how it's opened to be shown
    open: openScreen({}),
    steps: [
      {
        id: "overview",
        title: "Overview",
        layout: { notes: "buttons-side", longNotes: true },
        notes: [
          {
            // Not once it's pulled out at all, when the handle's its scroll bar
            target: [`${CLOSED_OVERVIEW}:not(.open) .feed-handle`],
            shownWhile: `${CLOSED_OVERVIEW} .feed-track`,
            expectedAt: [0.9, 0.2],
            open: openScreen({}),
            demonstration: pullOutOverview,
            title: "It starts at the edge",
            touch: <>Pull {OPENING_OVERVIEW}</>,
            desktop: <>Drag {OPENING_OVERVIEW}</>,
          },
          {
            target: [`${OPEN_OVERVIEW} .channel-picker`],
            title: "Switch channel",
            touch: <>Tap the name to pick another without leaving.</>,
            desktop: <>Click the name to pick another without leaving.</>,
            besideOnly: true,
          },
          {
            target: [`${OPEN_OVERVIEW} .feed-overview-tile.current`],
            shownWhile: `${OPEN_OVERVIEW} .feed-overview-panel`,
            shownWith: `${OPEN_OVERVIEW} .feed-overview-panel`,
            expectedAt: [0.9, 0.3],
            open: openScreen({ overview: true }),
            title: "Hold a video to preview",
            touch: <>Tap a video to go to it, or hold it for a preview.</>,
            desktop: <>Click a video to go to it, or hold it for a preview.</>,
          },
          {
            slot: "pull",
            target: [`${OPEN_OVERVIEW} .feed-overview-tab`],
            // As the one before's, so going back to this one, which opens it, doesn't then move to that
            shownWith: `${OPEN_OVERVIEW} .feed-overview-panel`,
            open: openScreen({ overview: true }),
            title: "Pull for more",
            touch: <>Pull further out for more columns, then a full grid.</>,
            desktop: <>Drag further out for more columns, then a full grid.</>,
            shortcuts: [{ actions: ["feed-overview"], does: "widen" }],
          },
          {
            slot: "pull",
            target: [`${FULL_OVERVIEW} .feed-overview-tab`],
            shownWith: `${OPEN_OVERVIEW} .feed-overview-panel`,
            open: openScreen({ overview: true }),
            title: "Pull back to close",
            touch: <>Pull this back a little for fewer columns, or all the way to close it.</>,
            desktop: <>Drag this back a little for fewer columns, or all the way to close it.</>,
            shortcuts: [{ actions: ["feed-overview"], does: "close" }],
          },
        ],
      },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    open: openScreen({ settings: "ui" }),
    steps: [
      {
        id: "settings",
        title: "Settings",
        layout: { notes: "buttons-side" },
        notes: [
          {
            target: [".SideDrawer .title-picker-toggle"],
            title: "More sections",
            touch: <>Tap the title for channels, playback, shortcuts and help.</>,
            desktop: <>Click the title for channels, playback, shortcuts and help.</>,
          },
          {
            target: [".SideDrawer .Switch:has(#left-handed-ui)"],
            title: "Left-handed?",
            touch: <>Moves the buttons to the other side.</>,
          },
          {
            // It's usually taller than the settings, so where it starts rather than its middle
            target: [".SideDrawer .ActionButtonSettings"],
            at: [0.5, 0.15],
            title: "Customise the visible action buttons",
            touch: <>Add, remove, reorder or pin any button on the video.</>,
          },
          {
            expectedAt: [1, 1],
            title: "See this again",
            touch: <>The guide is in Settings, under Help / Info.</>,
            shortcuts: [{ actions: ["show-shortcuts"], does: "show guide" }],
          },
        ],
      },
    ],
  },
  {
    id: "shortcuts",
    title: "Shortcuts",
    open: openScreen({}),
    // Its list, KeyboardShortcutsList, rather than notes
    steps: [{ id: "shortcuts", title: "Shortcuts", layout: { notes: "list" }, notes: [] }],
  },
];
