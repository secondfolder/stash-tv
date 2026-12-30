import React from "react";
import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from "react";
import { createStore, useStore } from "zustand";
import type { VideoJsPlayer } from "video.js";
import { useShallow } from "zustand/react/shallow";
import { type TypedActions, typedActions } from "../../base/typed-actions";
import type { SceneDataFragment } from "stash-ui/dist/src/core/generated-graphql";
import type { VideoZoomLevel } from "../../config/video-zoom-levels";
import type { Rotation } from "../../base/viewport-rotation";

export type Size = { width: number; height: number };

export type VideoZoomOption = {
  level: VideoZoomLevel;
  /**
   * How much bigger the video is shown than when it fits the player (level 3), which is how the slide scales it: the
   * video element always fits its video in itself and is then scaled by this
   */
  scale: number;
  /** Whether this level suits this video in this player (see the table in the docs) */
  available: boolean;
};

/** The zoom a slide shows its video at (see `useVideoZoom()`) */
export type VideoZoom = {
  /** The five levels, and which suit this video in this slide */
  options: VideoZoomOption[];
  /** The level the slide is showing its video at */
  level: VideoZoomLevel;
  /** How much the slide scales its video, relative to fitting it */
  scale: number;
  /** The player's size the video's fitted in, once it's been measured */
  frame: Size | null;
};

/** A stretch of a video, in seconds */
export type LoopRange = { start: number; end: number };

type SceneMarker = SceneDataFragment["scene_markers"][number];

/** Looping only part of a slide's video (see `useCustomLoop()`) */
export type CustomLoop = {
  /** The stretch looped, in the player's time */
  range: LoopRange | null;
  type: "marker" | "manual" | null;
  /** The marker looped, if it's one that is */
  markerId: string | null;
  /** The markers covering where the video is now */
  getMarkersHere: () => SceneMarker[];
  loopMarker: (marker: SceneMarker) => void;
  /** Loop a stretch around where the video is now */
  loopManually: () => void;
  /** Change the stretch looped by hand, given in the player's time */
  setManualRange: (range: LoopRange) => void;
  clear: () => void;
};

type MediaItemState = {
  /**
   * The slide's player, or null until it's ready and once it's disposed. Read with `usePlayer()`, or from event
   * handlers with `useGetPlayer()`
   */
  player: VideoJsPlayer | null;
  /** What shows the slide's video (see `useVideoElement()`) */
  videoElement: HTMLElement | null;
  openFolderId: string;
  preIncrementOCounterValue: number;
  mediaSlideElementRef: React.RefObject<HTMLDivElement>;
  /** The zoom the slide shows its video at, or null outside a slide */
  videoZoom: VideoZoom | null;
  /**
   * How far the slide's video is turned, in degrees clockwise, and turning it (the `rotate` button). Only for this
   * slide: a video recorded sideways is turned on its own. Null outside a slide.
   */
  videoRotation: { rotation: Rotation; set: React.Dispatch<React.SetStateAction<Rotation>> } | null;
  /** Looping only part of the slide's video (the `loop` button's panel). Null outside a slide. */
  customLoop: CustomLoop | null;
  /**
   * The slide's timeline frames: whether they're open, opening them as dragging up from the progress bar does (the
   * `timeline-frames` button), and closing them, going back to where the video was, as tapping their backdrop does
   * (any action button, while they're open). Null where the slide has none (a preview, which has no sprite)
   */
  timelineFrames: { open: boolean; show: () => void; close: () => void } | null;
};

const defaults = {
  player: null,
  videoElement: null,
  openFolderId: "",
  preIncrementOCounterValue: 0,
  mediaSlideElementRef: {
    current: null,
  },
  videoZoom: null,
  videoRotation: null,
  customLoop: null,
  timelineFrames: null,
} satisfies MediaItemState;

export type MediaItemStore = ReturnType<typeof createMediaItemStore>;

export function createMediaItemStore({ initialValues }: { initialValues?: Partial<MediaItemState> }) {
  return createStore<MediaItemStoreState>()((set, get) => ({
    ...defaults,
    // One of its own, not one shared by every store
    mediaSlideElementRef: { current: null },
    ...initialValues,
    ...typedActions<MediaItemState, typeof defaults>({ set, get, defaults }),
  }));
}

export const MediaItemStateContext = createContext<MediaItemStore | null>(null);

export const MediaItemStateContextProvider = ({
  children,
  initialValues,
}: {
  children?: ReactNode;
  initialValues?: Partial<MediaItemState>;
}) => {
  // Deliberately created once per slide: these are the slide's *starting* values and must not follow later props.
  // For example `preIncrementOCounterValue` is the o-count the slide was shown with, which the o-counter button
  // compares the live count against; syncing it would stop the button ever showing that it was marked.
  const [store] = useState(() => createMediaItemStore({ initialValues }));
  return <MediaItemStateContext.Provider value={store}>{children}</MediaItemStateContext.Provider>;
};

export type MediaItemStoreState = MediaItemState & TypedActions<MediaItemState, typeof defaults>;

/** The slide's store itself, for reading its state as it is now rather than as it was when last rendered */
export function useMediaItemStore() {
  const store = useContext(MediaItemStateContext);
  if (!store) throw new Error("useMediaItemState must be used within a MediaItemStateContext.Provider");
  return store;
}

/** Keep some of the slide's state in step with values worked out as the slide renders */
export function useProvideMediaItemState(values: Partial<MediaItemState>) {
  const store = useMediaItemStore();
  useLayoutEffect(() => {
    const changed = Object.entries(values).filter(
      ([key, value]) => store.getState()[key as keyof MediaItemState] !== value,
    );
    if (changed.length) store.setState(Object.fromEntries(changed));
  });
}

/**
 * Something from the slide's state. Rerenders only when what the selector gives changes: one value, or an object of
 * several (compared by its values).
 */
export function useMediaItemState<Selected>(selector: (state: MediaItemStoreState) => Selected): Selected {
  return useStore(useMediaItemStore(), useShallow(selector));
}

const noSlide = createMediaItemStore({});

/** `useMediaItemState()` for what can also be shown outside a slide (e.g. in the settings), where it gives null */
export function useOptionalMediaItemState<Selected>(
  selector: (state: MediaItemStoreState) => Selected,
): Selected | null {
  const store = useContext(MediaItemStateContext);
  const selected = useStore(store ?? noSlide, useShallow(selector));
  return store ? selected : null;
}
