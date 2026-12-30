import { create } from "zustand";
import { useGlobalState } from "../../base/globalState";
import { type TypedActions, typedActions } from "../../base/typed-actions";
import type { ChannelConfig, ChannelDraft } from "./channel-config";

/**
 * What the channels keep while Stash TV's open but never save: the temporary ones, unsaved edits, and what's being edited.
 *
 * @see docs/state-and-config.md § "Stores"
 */
type ChannelsState = {
  /**
   * The channel being edited in the settings panel, in place of its sections, or null: its filter, or for a list of
   * scenes or markers, the list. `isNew` for one just made with the "Add channel" dialog's "New filter", which can still
   * have a filter saved in Stash copied into it, or "New list"
   *
   * @see docs/channels.md § "Editing a channel's filter" and § "Lists of scenes or markers"
   */
  channelFilterEditor: {
    channelId: string;
    isNew?: boolean;
    /** Editing the scene filter for a marker channel's scenes, rather than its filter (see docs/channels.md § "Scene filters for markers") */
    part?: "scenes";
  } | null;
  /** How the list editor shows a list of scenes or markers: in rows, or a grid of thumbnails */
  itemListView: "list" | "grid";
  /**
   * Channels that aren't saved, in the order they're listed (after the saved ones, tvConfig's `channels`): everything
   * the feed's shown that isn't a saved channel. Never persisted, so they're gone once Stash TV closes, unless they're
   * saved. Read and change them through `src/features/channels/channel-lists.ts`
   *
   * @see docs/channels.md § "Temporary channels"
   */
  temporaryChannels: ChannelConfig[];
  /**
   * Unsaved edits to channels' filters, by channel id (saved channels' and temporary ones'). Never persisted, so
   * they're gone once Stash TV closes. Read and change them through `src/features/channels/channel-drafts.ts`
   *
   * @see docs/channels.md § "Editing a channel's filter"
   */
  modifiedChannels: Record<string, ChannelDraft>;
};

const defaults = {
  channelFilterEditor: null,
  itemListView: "list",
  temporaryChannels: [],
  modifiedChannels: {},
} satisfies ChannelsState;

export const useChannelsState = create<ChannelsState & TypedActions<ChannelsState, typeof defaults>>()((set, get) => ({
  ...defaults,
  ...typedActions<ChannelsState, typeof defaults>({
    set,
    get,
    defaults,
    canSet: () => useGlobalState.getState().tvConfigLoaded,
  }),
}));
