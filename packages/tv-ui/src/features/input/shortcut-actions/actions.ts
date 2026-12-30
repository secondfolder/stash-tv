/**
 * Every shortcut action, whatever triggers it (keyboard or gamepad): what it's called, where it's listed and when it
 * applies. Each input device has its own bindings for them: the keyboard's defaults are in
 * `keyboard-shortcuts/definitions.ts`, the gamepad's presets in `gamepad/presets.ts`.
 *
 * Adding an action means adding it here, giving it default keys (and a help row in `KeyboardShortcutsList`).
 *
 * @see docs/keyboard-shortcuts.md § "The registry"
 */

export const SHORTCUT_GROUPS = [
  "General",
  "Media Control",
  "Channel Navigation",
  "Scene/Marker Management",
  "Display",
] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

export type ShortcutAction<ActionId extends string = ShortcutActionId> = {
  group: ShortcutGroup;
  /** What the settings call it */
  title: string;
  /** Shown under its title in the keyboard settings, saying more about how to press it */
  note?: string;
  /** What the gamepad settings call it, if its title only makes sense beside its keys */
  gamepadTitle?: string;
  /** A word or two for it, where there's little room (the gamepad diagram's labels) */
  shortTitle: string;
  /**
   * Actions whose keys (or gamepad controls) are held down while pressing this one's: its keys are pressed while
   * holding the last key of any of theirs. That part follows those actions' bindings, so it isn't part of this one's
   * own (as the rating's digits aren't)
   */
  heldWith?: readonly ActionId[];
  /**
   * Actions whose keys are pressed while holding this one's, for one that does nothing without them. Only for showing
   * its keys (`⇧+{←/→}`): those are matched as the other actions'
   */
  usedWith?: readonly ActionId[];
  /**
   * Whether it still works but is no longer shown anywhere (the settings and the help), as something else has replaced
   * it. It's kept for whoever's used to it
   */
  hidden?: boolean;
  /**
   * Whether it lasts for as long as its key's held, doing nothing by itself. So its key can be a modifier on its own
   * (Shift), which for any other action is only the start of a combo
   */
  held?: boolean;
};

export const SHORTCUT_ACTIONS = {
  search: { group: "General", title: "Search", shortTitle: "Search" },
  // Named for what it used to show: users' changes to its keys are saved under its ID
  "show-shortcuts": { group: "General", title: "Show guide", shortTitle: "Guide" },
  "play-pause": { group: "Media Control", title: "Play/pause", shortTitle: "Play/pause" },
  "toggle-looping": { group: "Media Control", title: "Loop on/off", shortTitle: "Loop" },
  "toggle-mute": { group: "Media Control", title: "Mute/unmute", shortTitle: "Mute" },
  "seek-forwards": { group: "Media Control", title: "Jump forwards", shortTitle: "Jump fwd" },
  "seek-backwards": { group: "Media Control", title: "Jump backwards", shortTitle: "Jump back" },
  // Lists shown while they're held: the seek keys use what's chosen from them
  "jump-list": {
    group: "Media Control",
    title: "Jump by specific amount",
    gamepadTitle: "Jump list (hold, or double tap to keep open)",
    shortTitle: "Jump list",
    usedWith: ["seek-backwards", "seek-forwards"],
    held: true,
  },
  "skim-list": {
    group: "Media Control",
    title: "Fast forward/rewind",
    note: "Hold key down",
    gamepadTitle: "Skim list (hold)",
    shortTitle: "Skim list",
    heldWith: ["jump-list"],
    usedWith: ["seek-backwards", "seek-forwards"],
    held: true,
  },
  // Choose from either list. The previous and next keys do too, unless they're given to one of these
  "list-increase": {
    group: "Media Control",
    title: "Increase jump amount/playback rate",
    shortTitle: "Increase",
    heldWith: ["jump-list"],
  },
  "list-decrease": {
    group: "Media Control",
    title: "Decrease jump amount/playback rate",
    shortTitle: "Decrease",
    heldWith: ["jump-list"],
  },
  // Pressed while holding a seek key: they only do anything while rewinding or fast forwarding. The skim list has
  // replaced them
  "seek-faster": {
    group: "Media Control",
    title: "Speed up while rewinding/fast forwarding",
    shortTitle: "Faster",
    heldWith: ["seek-backwards", "seek-forwards"],
    hidden: true,
  },
  "seek-slower": {
    group: "Media Control",
    title: "Slow down while rewinding/fast forwarding",
    shortTitle: "Slower",
    heldWith: ["seek-backwards", "seek-forwards"],
    hidden: true,
  },
  next: { group: "Channel Navigation", title: "Go to next media in channel", shortTitle: "Next" },
  previous: { group: "Channel Navigation", title: "Go to previous media in channel", shortTitle: "Previous" },
  first: { group: "Channel Navigation", title: "Go to first media in channel", shortTitle: "First" },
  last: { group: "Channel Navigation", title: "Go to last media in channel", shortTitle: "Last" },
  // Once for a column, again for the grid, again to close (see docs/thumbnail-panels.md § "Keyboard and gamepad")
  "feed-overview": { group: "Channel Navigation", title: "Show list of media in channel", shortTitle: "Thumbnails" },
  "next-channel": { group: "Channel Navigation", title: "Go to next channel", shortTitle: "Next channel" },
  "previous-channel": { group: "Channel Navigation", title: "Go to previous channel", shortTitle: "Prev channel" },
  rate: { group: "Scene/Marker Management", title: "Rate", shortTitle: "Rate" },
  "unset-rating": { group: "Scene/Marker Management", title: "Unset rating", shortTitle: "Unrate" },
  delete: { group: "Scene/Marker Management", title: "Delete scene/marker", shortTitle: "Delete" },
  "edit-tags": { group: "Scene/Marker Management", title: "Edit tags", shortTitle: "Tags" },
  "toggle-scene-info": { group: "Scene/Marker Management", title: "Toggle scene info", shortTitle: "Info" },
  "cycle-zoom": { group: "Display", title: "Change zoom level", shortTitle: "Zoom" },
  "toggle-crt": { group: "Display", title: "Toggle CRT effect", shortTitle: "CRT" },
  "toggle-fullscreen": { group: "Display", title: "Toggle fullscreen", shortTitle: "Fullscreen" },
  "toggle-viewport-rotation": { group: "Display", title: "Rotate the screen", shortTitle: "Rotate" },
  "toggle-pip": { group: "Display", title: "Toggle picture-in-picture", shortTitle: "PiP" },
  "toggle-subtitles": { group: "Display", title: "Toggle subtitles", shortTitle: "Subtitles" },
} as const satisfies Record<string, ShortcutAction<string>>;

export type ShortcutActionId = keyof typeof SHORTCUT_ACTIONS;

export const SHORTCUT_ACTION_IDS = Object.keys(SHORTCUT_ACTIONS) as ShortcutActionId[];

export function getShortcutAction(actionId: ShortcutActionId): ShortcutAction {
  return SHORTCUT_ACTIONS[actionId];
}
