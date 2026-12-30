import React from "react";
import { createContext, type ReactNode, useContext, useLayoutEffect, useMemo } from "react";
import { createStore, useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { VideoZoom } from "../hooks/useVideoZoom";
import type { CustomLoop } from "../hooks/useCustomLoop";
import type { Rotation } from "../helpers/viewport-rotation";

type MediaItemState = {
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

type MediaItemStateActions = {
  set: <PropName extends keyof MediaItemState>(
    propName: PropName,
    value: MediaItemState[PropName] | ((prev: MediaItemState[PropName]) => MediaItemState[PropName]),
  ) => void;
  get: <PropName extends keyof MediaItemState>(propName: PropName) => MediaItemState[PropName];
  setToDefault: <PropName extends keyof typeof defaults>(propName: PropName) => void;
  getDefault: <PropName extends keyof typeof defaults>(propName: PropName) => (typeof defaults)[PropName];
};

const defaults = {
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
  return createStore<MediaItemState & MediaItemStateActions>()((set, get) => ({
    ...defaults,
    ...initialValues,
    set: <PropName extends keyof MediaItemState>(
      propName: PropName,
      value: MediaItemState[PropName] | ((prev: MediaItemState[PropName]) => MediaItemState[PropName]),
    ) => {
      set((state) => {
        const resolvedValue = typeof value === "function" ? value(state[propName]) : value;
        return { [propName]: resolvedValue };
      });
    },
    setToDefault: <PropName extends keyof typeof defaults>(propName: PropName) => {
      set({ [propName]: defaults[propName] });
    },
    getDefault: <PropName extends keyof typeof defaults>(propName: PropName) => {
      return defaults[propName];
    },
    get: <PropName extends keyof MediaItemState>(propName: PropName) => {
      return get()[propName];
    },
  }));
}

export const MediaItemStateContext = createContext<MediaItemStore | null>(null);

export const MediaItemStateContextProvider = ({
  children,
  initialValues,
  values,
}: {
  children?: ReactNode;
  initialValues?: Partial<MediaItemState>;
  /** Values kept in step with the slide, unlike `initialValues` */
  values?: Partial<MediaItemState>;
}) => {
  // Deliberately created once per slide: these are the slide's *starting* values and must not follow later props.
  // For example `preIncrementOCounterValue` is the o-count the slide was shown with, which the o-counter button
  // compares the live count against; syncing it would stop the button ever showing that it was marked.
  const store = useMemo(() => createMediaItemStore({ initialValues: { ...initialValues, ...values } }), []);
  useLayoutEffect(() => {
    if (!values) return;
    const changed = Object.entries(values).filter(
      ([key, value]) => store.getState()[key as keyof MediaItemState] !== value,
    );
    if (changed.length) store.setState(Object.fromEntries(changed));
  });
  return <MediaItemStateContext.Provider value={store}>{children}</MediaItemStateContext.Provider>;
};

export type MediaItemStoreState = MediaItemState & MediaItemStateActions;

/**
 * Something from the slide's state. Rerenders only when what the selector gives changes: one value, or an object of
 * several (compared by its values).
 */
export function useMediaItemState<Selected>(selector: (state: MediaItemStoreState) => Selected): Selected {
  const store = useContext(MediaItemStateContext);
  if (!store) throw new Error("useMediaItemState must be used within a MediaItemStateContext.Provider");
  return useStore(store, useShallow(selector));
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
