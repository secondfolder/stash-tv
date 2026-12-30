import React from "react";
import { RatingSystemType } from "stash-ui/dist/src/utils/rating";
import type { ShortcutBindings } from "../../helpers/keyboard-shortcuts/definitions";
import { SHORTCUT_GROUPS, type ShortcutActionId, type ShortcutGroup } from "../../helpers/shortcut-actions/actions";
import { Key, SequenceKeys, ShortcutKeys } from "../ShortcutKeys";

/**
 * The keyboard shortcut list, written with the user's own keys. Where a shortcut matches one of Stash's, the wording
 * is from Stash's manual (`KeyboardShortcuts.md`), so users see the same description in both apps.
 *
 * @see docs/keyboard-shortcuts.md § "Help text"
 */

type HelpContext = {
  /** An action's keys, separated by "or" */
  keys: (actionId: ShortcutActionId) => React.ReactNode;
  bindings: ShortcutBindings;
  ratingSystem: RatingSystemType;
};

type HelpRow = [keys: React.ReactNode, description: React.ReactNode];

type HelpEntry = {
  group: ShortcutGroup;
  /** The actions it's about. It's left out if one has no keys */
  actions: ShortcutActionId[];
  /** Its rows: the keys to press and what they do */
  rows: (context: HelpContext) => HelpRow[];
};

/** Each way of doing something, separated by "or" */
const oneOf = (ways: React.ReactNode[]) =>
  ways.map((way, index) => (
    <React.Fragment key={index}>
      {index > 0 && " or "}
      {way}
    </React.Fragment>
  ));

/** An entry for one action: its keys, and what it does */
const single = (group: ShortcutGroup, actionId: ShortcutActionId, description: React.ReactNode): HelpEntry => ({
  group,
  actions: [actionId],
  rows: ({ keys }) => [[keys(actionId), description]],
});

const HELP_ENTRIES: HelpEntry[] = [
  single("General", "search", "Search for scenes, markers, performers, tags, studios or channels"),
  single("General", "show-shortcuts", "Show guide"),

  single("Media Control", "play-pause", "Play/pause player"),
  single("Media Control", "toggle-looping", "Toggle looping the scene"),
  single("Media Control", "toggle-mute", "Mute/unmute"),
  {
    group: "Media Control",
    actions: ["seek-backwards", "seek-forwards"],
    rows: ({ keys }) => [
      [
        <>
          {keys("seek-backwards")} or {keys("seek-forwards")}
        </>,
        "Jump backwards/forwards. The jump amount is dependent on the length of the video and it will try to align jumps with nearby markers if there are any.",
      ],
      [
        <>
          Hold down {keys("seek-backwards")} or {keys("seek-forwards")}
        </>,
        "Rewind/play at 2x speed",
      ],
    ],
  },
  {
    group: "Media Control",
    actions: ["jump-list", "seek-backwards", "seek-forwards"],
    rows: ({ keys }) => [
      [
        <>
          Hold down {keys("jump-list")} then tap {keys("seek-backwards")} or {keys("seek-forwards")}
        </>,
        "Jump backwards/forwards by a specific amount, chosen from the list shown",
      ],
    ],
  },
  {
    group: "Media Control",
    actions: ["jump-list", "skim-list", "seek-backwards", "seek-forwards"],
    rows: ({ keys }) => [
      [
        <>
          Hold down {keys("jump-list")} and {keys("skim-list")} then hold down {keys("seek-backwards")} or{" "}
          {keys("seek-forwards")}
        </>,
        "Rewind/fast forward at a specific speed, chosen from the list shown",
      ],
    ],
  },
  {
    group: "Media Control",
    actions: ["jump-list", "list-increase", "list-decrease"],
    rows: ({ keys }) => [
      [
        <>
          {keys("list-increase")} or {keys("list-decrease")} with either list showing
        </>,
        "Increase/decrease the jump amount or playback rate",
      ],
    ],
  },
  {
    group: "Media Control",
    actions: ["jump-list", "list-decrease"],
    rows: ({ keys }) => [
      [
        <>Double tap {keys("jump-list")}</>,
        <>
          Keep the list of jumps open, or close it again (as does choosing its close button with {keys("list-decrease")}{" "}
          then pressing <Key>Enter</Key>, or pressing <Key>Esc</Key>)
        </>,
      ],
    ],
  },
  {
    group: "Media Control",
    actions: ["jump-list", "skim-list"],
    rows: ({ keys }) => [
      [
        <>Tap {keys("skim-list")} with the list kept open</>,
        "Switch between the jump amounts and playback rates, or hold it down to switch only while it's held",
      ],
    ],
  },

  {
    group: "Channel Navigation",
    actions: ["next", "previous"],
    rows: ({ keys }) => [
      [
        <>
          {keys("next")} or {keys("previous")}
        </>,
        "Go to next/previous media in the channel",
      ],
    ],
  },
  single("Channel Navigation", "first", "Go to the first media in the channel"),
  single("Channel Navigation", "last", "Go to the last media in the channel"),
  {
    group: "Channel Navigation",
    actions: ["feed-overview", "next", "previous", "seek-backwards", "seek-forwards", "play-pause"],
    rows: ({ keys }) => [
      [
        keys("feed-overview"),
        "Show a list of the media in the channel, again for a grid of them, and again to close it",
      ],
      [
        <>
          {keys("previous")} {keys("next")} {keys("seek-backwards")} {keys("seek-forwards")} with the list showing
        </>,
        <>Move between the media, then {keys("play-pause")} to play the one picked</>,
      ],
    ],
  },
  {
    group: "Channel Navigation",
    actions: ["next-channel", "previous-channel"],
    rows: ({ keys }) => [
      [
        <>
          {keys("next-channel")} or {keys("previous-channel")}
        </>,
        "Go to next/previous channel",
      ],
    ],
  },

  {
    group: "Scene/Marker Management",
    actions: ["rate"],
    rows: ({ bindings, ratingSystem }) => {
      const [first] = bindings.rate;
      return [
        [
          oneOf(
            bindings.rate.map((sequence) => (
              <ShortcutKeys actionId="rate" sequence={sequence} ratingSystem={ratingSystem} bindings={bindings} />
            )),
          ),
          ratingSystem === RatingSystemType.Decimal ? (
            <>
              Set decimal rating (e.g. <SequenceKeys sequence={`${first} 3 6`} /> for 3.6, use{" "}
              <SequenceKeys sequence={`${first} 0 0`} /> for 10.0)
            </>
          ) : (
            "Set star rating"
          ),
        ],
      ];
    },
  },
  single("Scene/Marker Management", "unset-rating", "Unset rating"),
  single(
    "Scene/Marker Management",
    "delete",
    <>
      Delete the current scene/marker (opens the confirmation dialog with Delete focused, so <Key>Enter</Key> confirms)
    </>,
  ),
  single("Scene/Marker Management", "edit-tags", "Edit scene/marker tags"),
  single("Scene/Marker Management", "toggle-scene-info", "Toggle scene info"),

  single(
    "Display",
    "cycle-zoom",
    "Change to the next zoom level this video offers, after the largest going back to the smallest",
  ),
  single("Display", "toggle-crt", "Toggle CRT effect"),
  single("Display", "toggle-fullscreen", "Toggle fullscreen"),
  single("Display", "toggle-viewport-rotation", "Rotate the screen 90° anticlockwise, or back if it's rotated"),
  single("Display", "toggle-pip", "Toggle picture-in-picture"),
  single("Display", "toggle-subtitles", "Toggle subtitles"),
];

const GROUP_NOTES: Partial<Record<ShortcutGroup, string>> = {
  "Scene/Marker Management": "Ratings set on a marker apply to the marker's scene.",
};

export type ShortcutHelpGroup = { group: ShortcutGroup; note?: string; rows: HelpRow[] };

/** The keyboard shortcut list: each group of shortcuts with any keys, leaving out shortcuts without */
export function shortcutHelp(bindings: ShortcutBindings, ratingSystem: RatingSystemType): ShortcutHelpGroup[] {
  const context: HelpContext = {
    keys: (actionId) => oneOf(bindings[actionId].map((sequence) => <SequenceKeys sequence={sequence} />)),
    bindings,
    ratingSystem,
  };
  return SHORTCUT_GROUPS.map((group) => ({
    group,
    note: GROUP_NOTES[group],
    rows: HELP_ENTRIES.filter(
      (entry) => entry.group === group && entry.actions.every((actionId) => bindings[actionId].length > 0),
    ).flatMap((entry) => entry.rows(context)),
  })).filter(({ rows }) => rows.length > 0);
}
