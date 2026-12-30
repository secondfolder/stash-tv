import React from "react";
import { useGlobalState } from "../../store/globalState";
import { type ActionButtonStackConfig } from "../action-buttons/ActionButtonStack";
import { useTvConfig } from "../../store/tvConfig";
import { useGestureDemos } from "../../store/gestureDemos";
import { ANOTHER_FRAME, type Demonstration, dragToScrub, jumpInstead, leanLeft, pullUpFrames, slideToSpeed, tapFrame } from "./demonstrations";
import type { ShortcutActionId } from "../../helpers/shortcut-actions/actions";

/** An action's key as the user has it, or null if they've taken it away */
type ShownKey = (actionId: ShortcutActionId) => React.ReactNode | null;

/** One thing the guide says about a screen, and what on the screen it's about */
export type GuideNote = {
  /**
   * What it points at, as selectors: the first that's showing, looked for in the current slide first, then anywhere in
   * the app. None for one about the whole screen
   */
  target?: readonly string[];
  /** What opening in the app moves the guide to this note */
  shownWith?: string;
  /** What it points at is only there at times (during a gesture, say, which it says how to do), so isn't missing otherwise */
  mayBeAbsent?: boolean;
  /** Shows how it's done, in the app, for a gesture there's nothing to point at until it's made */
  demonstration?: Demonstration;
  /**
   * About where in the app what it's about will be, as fractions of its size, for something that comes and goes or
   * moves: the note's placed by this so it stays still
   */
  expectedAt?: [x: number, y: number];
  /** Whether what it's about is there at all with the user's action buttons. If not it's left out */
  available?: (actionButtons: readonly ActionButtonStackConfig[]) => boolean;
  /** Where in the target it points, as fractions of its box (its middle by default) */
  at?: [x: number, y: number];
  /** Points with a dot, rather than outlining it */
  dot?: boolean;
  /** Kept on the side the buttons are, whatever would balance the sides better */
  buttonsSide?: boolean;
  /** Shown over the app with it, where notes are shown one at a time */
  overlay?: "swipe" | "tap-areas";
  /** Only where notes are shown one at a time: elsewhere it's shown over the app instead */
  singleOnly?: boolean;
  title: string;
  /** With a finger, and with a mouse and keyboard where that's different */
  touch: React.ReactNode;
  desktop?: React.ReactNode | ((key: ShownKey) => React.ReactNode);
  /** Left out where notes are shown one at a time, to keep to the essentials */
  besideOnly?: boolean;
};

/** The frame the video's on, once it's been moved with the frames open */
const PICKED_FRAME = '.MediaSlide:has([data-testid="TimelineFrames--return-pin"]) .timeline-frame.current';

export type GuideScreenId = "watching" | "gestures" | "channels" | "overview" | "settings";

export type GuideStep = { id: string; title: string; notes: GuideNote[] };

export type GuideScreen = {
  id: GuideScreenId;
  title: string;
  /** Puts the app on the screen it's about */
  open: () => void;
  steps: GuideStep[];
};

const openScreen = (state: { settings?: "channels" | "ui", overview?: boolean, keepFrames?: boolean }) => () => {
  const { set, get } = useGlobalState.getState();
  // Nothing could be pointed at with it hidden
  if (!useTvConfig.getState().uiVisible) useTvConfig.getState().set("uiVisible", true);
  if (state.settings) {
    set("settingsSection", state.settings);
    // Edits to a channel's filter are kept, unsaved, so it can be gone back to
    set("channelFilterEditor", null);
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

const hasButton = (...buttonTypes: string[]) => (actionButtons: readonly ActionButtonStackConfig[]) =>
  actionButtons.some(item => item.type === "button" && buttonTypes.includes(item.buttonType));

export const GUIDE_SCREENS: GuideScreen[] = [
  {
    id: "watching",
    title: "Watching",
    open: openScreen({}),
    steps: [{
      id: "watching",
      title: "Watching",
      notes: [
        {
          target: [".MediaSlide.current-video"], at: [0.5, 0.08], dot: true, overlay: "swipe",
          title: "Next video",
          touch: <>Swipe up. Swipe down to go back.</>,
          desktop: key => key("next")
            ? <>Scroll, or press {key("next")}. {key("previous") && <>{key("previous")} goes back.</>}</>
            : <>Scroll down. Scroll up to go back.</>,
        },
        {
          overlay: "tap-areas", singleOnly: true,
          title: "Tap the video",
          touch: <>The middle plays or pauses. The sides skip back and ahead.</>,
        },
        {
          target: [".ActionButton.volume", ".ActionButton.zoom"], available: hasButton("volume", "zoom"),
          shownWith: ".hold-side-panel",
          title: "Hold for more",
          touch: <>Some buttons, like volume and zoom, open options when held.</>,
        },
        {
          target: [".folder:has(.rate-scene)", ".folder"], available: items => items.some(({ type }) => type === "folder"),
          shownWith: ".folder.open",
          title: "Folders",
          touch: <>Four small icons are a folder of more buttons. Tap it to open it.</>,
        },
        {
          target: [".ActionButton.ui-visibility"], available: hasButton("ui-visibility"),
          shownWith: ".ActionButtonStack:not(.active) .ActionButton.ui-visibility",
          title: "Hide everything",
          touch: <>Just the video. Tap again to bring it back.</>,
          desktop: <>Just the video. Click again to bring it back.</>,
        },
      ],
    }],
  },
  {
    id: "gestures",
    title: "Gestures",
    open: openScreen({ keepFrames: true }),
    steps: [
      {
        id: "hold",
        title: "Hold the video",
        notes: [
          {
            target: [".HoldList.speeds .option:nth-child(3)"], shownWith: ".HoldList.speeds .option", mayBeAbsent: true,
            demonstration: slideToSpeed, expectedAt: [0.6, 0.4],
            title: "Slide to a speed",
            touch: <>Hold the video, then slide up. It plays until you let go.</>,
            desktop: key => key("jump-list") && key("skim-list") && key("seek-forwards")
              ? <>Hold the mouse on the video, or hold {key("jump-list")} {key("skim-list")} {key("seek-forwards")}.</>
              : <>Hold the mouse on the video, then slide up.</>,
          },
          {
            target: [".HoldList.speeds .option.selected .skim-icon"],
            shownWith: ".HoldList.speeds .option", mayBeAbsent: true,
            demonstration: leanLeft, expectedAt: [0.4, 0.5],
            title: "Lean left to rewind",
            touch: <>Right of the middle plays forwards, left rewinds.</>,
            desktop: key => <>Right of the middle plays forwards, left rewinds. {key("seek-backwards") && <>Or hold {key("seek-backwards")}.</>}</>,
          },
          {
            target: [".HoldList .skip.forwards"], shownWith: ".HoldList .option", mayBeAbsent: true,
            demonstration: jumpInstead, expectedAt: [0.6, 0.65],
            title: "Jump instead",
            touch: <>Let go on a skip button for exact jumps: 10 seconds, a frame, the next marker.</>,
            desktop: key => <>Let go on a skip button for exact jumps{key("jump-list") && <>, or hold {key("jump-list")}</>}.</>,
          },
        ],
      },
      {
        id: "scrub",
        title: "Find a moment",
        notes: [
          {
            target: [".vjs-play-progress"], at: [1, 0.5], dot: true,
            demonstration: dragToScrub, expectedAt: [0.3, 0.9],
            title: "Drag to scrub",
            touch: <>Drag along the bar to move through the video.</>,
          },
          {
            target: [".timeline-frames-tab"], shownWith: ".timeline-frames-tab", mayBeAbsent: true,
            demonstration: pullUpFrames, expectedAt: [0.6, 0.6],
            title: "Drag up for frames",
            touch: <>Keep dragging up and frames appear. Pull further for a full grid.</>,
          },
          {
            target: [PICKED_FRAME, ...ANOTHER_FRAME], shownWith: ".timeline-frames-tab", mayBeAbsent: true,
            demonstration: tapFrame, expectedAt: [0.7, 0.8],
            title: "Tap a frame to go there",
            touch: <>They stay open to try another. Tap the pin on the bar to go back.</>,
            desktop: <>They stay open to try another. Click the pin on the bar to go back.</>,
          },
        ],
      },
    ],
  },
  {
    id: "channels",
    title: "Channels",
    open: openScreen({ settings: "channels" }),
    steps: [{
      id: "channels",
      title: "Channels",
      notes: [
        {
          target: [".channel.active"],
          title: "What you’re watching",
          touch: <>A channel is a filter or a list you made. Tap one to watch it.</>,
          desktop: <>A channel is a filter or a list you made. Click one to watch it.</>,
        },
        {
          target: [".channel:not(.active) .controls", ".ChannelFilterEditorHeader", ".ItemListEditorHeader"],
          shownWith: ".ChannelFilterEditorHeader, .ItemListEditorHeader",
          title: "Change what’s in it",
          touch: <>The feed updates as you edit. Nothing’s saved until you say so.</>,
        },
        {
          target: [".temporary-channels .channel"], mayBeAbsent: true,
          title: "Just for now",
          touch: <>Searches land here, and go when you close Stash TV. Tap + to keep one.</>,
          desktop: key => <>Searches {key("search") && <>({key("search")}) </>}land here, and go when you close Stash TV. Click + to keep one.</>,
        },
        {
          target: [".add-channel"],
          title: "Add your own",
          touch: <>From a filter you already have in Stash, or start a new one.</>,
        },
      ],
    }],
  },
  {
    id: "overview",
    title: "Overview",
    open: openScreen({ overview: true }),
    steps: [{
      id: "overview",
      title: "Overview",
      notes: [
        {
          target: [".feed-overview-panel .channel-picker, .feed-overview-panel .title"],
          title: "Switch channel",
          touch: <>Tap the name to pick another without leaving.</>,
          desktop: <>Click the name to pick another without leaving.</>,
          besideOnly: true,
        },
        {
          target: [".feed-overview-tile.current", ".feed-overview-tile"],
          title: "Hold to preview",
          touch: <>Tap a video to go to it, or hold it for a preview.</>,
          desktop: <>Click a video to go to it, or hold it for a preview.</>,
        },
        {
          target: [".feed-overview-tab"],
          title: "Pull for more",
          touch: <>Pull further out for more columns, then a full grid.</>,
          desktop: key => <>Drag further out for more columns, then a full grid. {key("feed-overview") && <>Or press {key("feed-overview")}.</>}</>,
        },
        {
          target: [".feed-handle"], at: [0.5, 0.75], buttonsSide: true,
          title: "It starts at the edge",
          touch: <>Pull the bar on the screen’s edge inwards. Slide it up or down to jump.</>,
          desktop: <>Drag the bar on the screen’s edge inwards. Slide it up or down to jump.</>,
        },
      ],
    }],
  },
  {
    id: "settings",
    title: "Settings",
    open: openScreen({ settings: "ui" }),
    steps: [{
      id: "settings",
      title: "Settings",
      notes: [
        {
          target: [".SideDrawer .title-picker-toggle"],
          title: "More sections",
          touch: <>Tap the title for channels, playback and help.</>,
          desktop: <>Click the title for channels, playback, shortcuts and help.</>,
        },
        {
          target: [".SideDrawer .Switch"],
          title: "Left-handed?",
          touch: <>Moves the buttons to the other side.</>,
        },
        {
          target: [".SideDrawer .ConfigList .config-list-item-row"],
          title: "Your buttons",
          touch: <>Add, remove, reorder or pin any button on the video.</>,
        },
        {
          title: "See this again",
          touch: <>The guide is in Settings, under Help.</>,
        },
      ],
    }],
  },
];
