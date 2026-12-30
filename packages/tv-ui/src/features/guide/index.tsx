import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-bootstrap";
import { ChevronLeft, ChevronRight, X } from "react-bootstrap-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faClockRotateLeft, faPlay } from "@fortawesome/free-solid-svg-icons";
import cx from "classnames";
import "./GuideOverlay.css";
import { type GuideLayout, type GuideScreenId, useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";
import { clamp } from "../../shared/helpers";
import { hasTouchScreen } from "./touch-screen";
import { useSafeInsets } from "../../shared/hooks/useSafeInsets";
import { KeyboardShortcutsList } from "../input/KeyboardShortcutsList";
import { useStableCallback } from "../../shared/hooks/useStableCallback";
import { PAGE_FRAME_TRANSITION_MS } from "../../shared/hooks/useViewportRotate";
import {
  guideTextSize,
  isNoteAtSide,
  listBox,
  noteWidth,
  oneNoteBox,
  showsOneNote,
  useGuideFrame,
  usePageSize,
} from "./guide-frame";
import { GUIDE_SCREENS, type GuideNote } from "./guide-screens";
import { findShown, isCovered, scrollToTarget } from "./guide-targets";
import { GuideTabs } from "./GuideTabs";
import { pickNotes } from "./pick-notes";
import { ShortcutHints, ShortcutKey } from "./ShortcutHints";
import { useDemonstrations } from "./useDemonstrations";
import { useFollowApp } from "./useFollowApp";
import { usePlacedNotes } from "./usePlacedNotes";
import { useWatched } from "./useWatched";
import { prefersReducedMotion } from "../../shared/helpers/reduced-motion";

/** Closes the guide on Escape, unless it's for something opened over it */
function useCloseOnEscape(onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      if (useGlobalState.getState().searchOpen || document.querySelector(".TitlePicker.expanded, .modal.show")) return;
      onCloseRef.current();
    };
    // Captured, so what's open is still what it was when the key was pressed
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);
}

/**
 * Closes the guide by its opening in reverse: the app grows back as the guide fades, and only then is it gone
 * (`onClosed`). Until then everything goes on as while it's open, so nothing in the app changes part way through.
 */
function useClosing(onClosed: () => void) {
  const closing = useGlobalState((state) => state.guideClosing);
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  useEffect(() => {
    if (!closing) return;
    const reducedMotion = prefersReducedMotion();
    // A little over, as the transition starts a frame or two after this
    const timeout = setTimeout(() => onClosedRef.current(), reducedMotion ? 0 : PAGE_FRAME_TRANSITION_MS + 30);
    return () => clearTimeout(timeout);
  }, [closing]);
  useEffect(() => () => useGlobalState.getState().set("guideClosing", false), []);
  return { closing, close: () => useGlobalState.getState().set("guideClosing", true) };
}

const NO_NOTES: readonly GuideNote[] = [];

function notesOfStep(
  notes: readonly { screenIndex: number; stepIndex: number; note: GuideNote }[],
  screenIndex: number,
  stepIndex: number,
): GuideNote[] {
  return notes
    .filter((item) => item.screenIndex === screenIndex && item.stepIndex === stepIndex)
    .map(({ note }) => note);
}

/** The guide's screen for what the app's showing, if it's one with a screen of its own */
function useAppScreen(): GuideScreenId | null {
  return useGlobalState((state) => {
    if (state.showSettings) return state.settingsSection === "channels" ? "channels" : "settings";
    return state.thumbnailPanel?.kind === "feed" ? "overview" : null;
  });
}

/** Whether `value` has been true for `delay` ms, so what's only true while something moves doesn't flash up */
function useLasting(value: boolean, delay: number) {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!value) return setLasting(false);
    const timeout = setTimeout(() => setLasting(true), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);
  return value && lasting;
}

/**
 * Has the app moved to where a step of the guide wants it, once nothing's pressed: moving it under a drag that's opened
 * something (pulling out the feed overview) would move that drag. Returns the layout it's in.
 */
function useLayoutOfStep(layout: GuideLayout): GuideLayout {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    const pointers = new Set<number>();
    const onDown = ({ pointerId }: PointerEvent) => {
      pointers.add(pointerId);
      setPressed(true);
    };
    const onUp = ({ pointerId }: PointerEvent) => {
      pointers.delete(pointerId);
      setPressed(pointers.size > 0);
    };
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("pointerup", onUp, { capture: true });
    window.addEventListener("pointercancel", onUp, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointerup", onUp, { capture: true });
      window.removeEventListener("pointercancel", onUp, { capture: true });
    };
  }, []);
  // Before it's painted, so the notes aren't seen placed for the last one
  useLayoutEffect(() => {
    if (!pressed) useGlobalState.getState().set("guideLayout", layout);
  }, [layout, pressed]);
  return useGlobalState((state) => state.guideLayout);
}

/** Where tapping the video does what, over it: the areas' names, and lines between them down to the progress bar */
function TapAreas({ page, withShortcuts }: { page: { width: number; height: number }; withShortcuts: boolean }) {
  const barTop = useWatched(() => findShown([".vjs-progress-holder"], page)?.y ?? null, null, [page]);
  // The icons the guide has always had for these, though the rest of the interface's are Bootstrap's
  const areas = [
    { action: "seek-backwards", icon: <FontAwesomeIcon icon={faClockRotateLeft} />, name: "Skip back" },
    { action: "play-pause", icon: <FontAwesomeIcon icon={faPlay} />, name: "Play or pause" },
    {
      action: "seek-forwards",
      icon: <FontAwesomeIcon icon={faClockRotateLeft} flip="horizontal" />,
      name: "Skip ahead",
    },
  ] as const;
  return (
    <div className="tap-areas" style={{ height: barTop ?? "90%" }} aria-hidden>
      {areas.map(({ action, icon, name }) => (
        <div className="tap-area" key={action}>
          <div className="label">
            {icon}
            <span>{name}</span>
            {withShortcuts && <ShortcutKey action={action} />}
          </div>
        </div>
      ))}
      <i className="divider" />
      <i className="divider" />
    </div>
  );
}

/**
 * Lets text be selected only in the block (`guide-text`) last pressed, by marking it, until something else is: dragging
 * out of it would otherwise select everything between it and wherever the pointer is, and in Firefox a click beside the
 * app would select all of the guide's text.
 *
 * @see docs/guide.md § "Selecting text"
 */
function useSelectingInOneBlock() {
  useEffect(() => {
    const onDown = ({ target }: PointerEvent) => {
      const last = document.querySelector(".guide-text[data-selecting]");
      const pressed = target instanceof Element ? target.closest(".guide-text") : null;
      if (last && last !== pressed) {
        last.removeAttribute("data-selecting");
        // As pressing elsewhere does, which not all browsers do where that can't be selected
        const selection = getSelection();
        if (last.contains(selection?.anchorNode ?? null)) selection?.removeAllRanges();
      }
      pressed?.setAttribute("data-selecting", "");
    };
    // Beside the app there's only the page itself, and Firefox would still select the odd character
    const onMouseDown = (event: MouseEvent) => {
      if (event.target === document.documentElement) event.preventDefault();
    };
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("mousedown", onMouseDown, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("mousedown", onMouseDown, { capture: true });
    };
  }, []);
}

/** How long what a page or note opens takes to be there, to scroll in */
const OPENING_MS = 350;

type Position = {
  screenIndex: number;
  stepIndex: number;
  /** The one shown, where they're shown one at a time: the step's first if it's left out */
  note?: GuideNote;
  /** Got to by following what the user's doing in the app, so it isn't theirs to be shown how */
  followed?: boolean;
};

const STEPS = GUIDE_SCREENS.flatMap((screen, screenIndex) =>
  screen.steps.map((step, stepIndex) => ({ step, screenIndex, stepIndex })),
);

const indexOfScreen = (screenId: GuideScreenId) => GUIDE_SCREENS.findIndex(({ id }) => id === screenId);

/**
 * The guide's screens left when what they're about is closed. Not the overview's, which is about opening it too: its
 * shortcut both opens and closes it, and trying that would go back and forth
 */
const LEFT_ONCE_CLOSED: readonly GuideScreenId[] = ["channels", "settings"];

/**
 * Shows how the app's used, around the app itself, which is scaled down (by `useGuideFrame()`) but still works. On a
 * small screen it has one note at a time, below or beside the app, and elsewhere a page's notes around it.
 *
 * @see docs/guide.md
 */
const GuideOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { closing, close } = useClosing(onClose);
  useCloseOnEscape(close);
  const viewportRotation = useTvConfig((state) => state.viewportRotation);
  const page = usePageSize(viewportRotation);
  const oneNote = showsOneNote(page);
  const noteAtSide = isNoteAtSide(page);
  const layerRef = useRef<HTMLDialogElement>(null);
  const fingerRef = useRef<HTMLDivElement>(null);

  const [touch] = useState(hasTouchScreen);
  const noteContents = ({ title, desktop, touch: touchText, shortcuts, shortcutsInDesktop, picture }: GuideNote) => (
    <>
      {picture && (
        <span className="picture" aria-hidden>
          {picture}
        </span>
      )}
      <h2>{title}</h2>
      <p>{touch ? touchText : (desktop ?? touchText)}</p>
      {shortcuts && (touch || !shortcutsInDesktop) && <ShortcutHints hints={shortcuts} />}
    </>
  );

  const [{ screenIndex, stepIndex, note: chosenNote, followed = false }, setPosition] = useState<Position>(() => ({
    screenIndex: indexOfScreen(useGlobalState.getState().guidePageToOpen ?? "watching"),
    stepIndex: 0,
  }));
  const screen = GUIDE_SCREENS[screenIndex];
  const step = screen.steps[stepIndex];
  const goTo = useStableCallback<[screenIndex: number, stepIndex?: number, note?: GuideNote], void>(
    (screenIndex, stepIndex = 0, note) => {
      (note?.open ?? GUIDE_SCREENS[screenIndex].open)();
      setPosition({ screenIndex, stepIndex, note });
    },
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the page it opens on: goTo() opens the others'
  useEffect(() => screen.open(), []);
  // Asked for a page, as it's opened or once it's open already
  const pageToOpen = useGlobalState((state) => state.guidePageToOpen);
  useEffect(() => {
    if (!pageToOpen) return;
    if (pageToOpen !== screen.id) goTo(indexOfScreen(pageToOpen));
    useGlobalState.getState().set("guidePageToOpen", null);
  }, [pageToOpen, screen.id]);
  const layout = useLayoutOfStep(step.layout);
  const frame = useGuideFrame(viewportRotation, true);
  const appHidden = !!frame?.hidden && !closing;
  useEffect(() => {
    useGlobalState.getState().set("appHidden", appHidden);
    return () => useGlobalState.getState().set("appHidden", false);
  }, [appHidden]);

  // Not off the list of shortcuts, where they may be being tried, nor as it closes
  const staysPut = screen.id === "shortcuts" || closing;
  // Opening something in the app moves the guide to its screen
  const appScreen = useAppScreen();
  const lastAppScreenRef = useRef(appScreen);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only what the app shows changing moves the guide, not the guide itself being moved
  useEffect(() => {
    // Only a change: the settings the guide was opened from are still open at first
    if (lastAppScreenRef.current === appScreen) return;
    lastAppScreenRef.current = appScreen;
    if (staysPut) return;
    const shown = appScreen ?? (LEFT_ONCE_CLOSED.includes(screen.id) ? "watching" : screen.id);
    if (shown !== screen.id) setPosition({ screenIndex: indexOfScreen(shown), stepIndex: 0, followed: true });
  }, [appScreen]);

  // Kept by the note rather than its number, as which there are can change under it: with the screen's shape, and the
  // user's own buttons
  const actionButtons = useTvConfig((state) => state.actionButtonStackConfig);
  const availableNotes = useMemo(
    () =>
      STEPS.flatMap(({ step, screenIndex, stepIndex }) =>
        step.notes
          .filter((note) => note.available?.(actionButtons) !== false && !(oneNote ? note.besideOnly : note.singleOnly))
          .map((note) => ({ note, screenIndex, stepIndex })),
      ),
    [oneNote, actionButtons],
  );
  // Those that go with what the app's showing
  const isShowing = (selectors: readonly string[]) => findShown(selectors, page) !== null;
  const pickedTitles = useWatched(
    () =>
      pickNotes(
        availableNotes.map(({ note }) => note),
        isShowing,
        oneNote,
      ).map(({ title }) => title),
    [],
    [availableNotes, page, oneNote],
  );
  const allNotes = useMemo(
    () => availableNotes.filter(({ note }) => pickedTitles.includes(note.title)),
    [availableNotes, pickedTitles],
  );
  const stepNotes = useMemo(() => notesOfStep(allNotes, screenIndex, stepIndex), [allNotes, screenIndex, stepIndex]);
  // What it was about may have gone, or something else taken its place
  const currentNote: GuideNote | undefined =
    stepNotes.find((note) => note === chosenNote) ??
    stepNotes.find((note) => note.slot && note.slot === chosenNote?.slot) ??
    stepNotes[0];
  // The same one while its note is, whichever others are picked, or its demonstration would start over
  const onlyNote = useMemo(() => (currentNote ? [currentNote] : []), [currentNote]);
  const notes = oneNote ? onlyNote : stepNotes;
  // They run on from one step and screen to the next
  const noteNumber = allNotes.findIndex(({ note }) => note === currentNote);
  const moveNote = (by: number) => {
    const to = allNotes[noteNumber + by];
    if (to) goTo(to.screenIndex, to.stepIndex, to.note);
  };

  // Whichever of the step's notes are picked, or using the app would start its demonstrations over
  const besideNotes = useMemo(
    () => notesOfStep(availableNotes, screenIndex, stepIndex),
    [availableNotes, screenIndex, stepIndex],
  );
  const demonstrations = useDemonstrations({
    notes: closing ? NO_NOTES : oneNote ? notes : besideNotes,
    autoplay: !followed,
    fingerRef,
    page,
    // On to the note about what it's opened, where they're not all shown
    onDone: (note) => {
      if (oneNote)
        setPosition({ screenIndex, stepIndex, note: stepNotes[stepNotes.indexOf(note) + 1], followed: true });
    },
  });
  // Only moves the guide: the app's already there
  useFollowApp({
    notes: availableNotes.map(({ note }) => note),
    current: currentNote,
    currentStep: stepNotes,
    otherSteps: availableNotes
      .filter((item) => item.screenIndex === screenIndex && item.stepIndex !== stepIndex)
      .map(({ note }) => note),
    page,
    ignoreRef: demonstrations.runningRef,
    onFollow: (note) => {
      const to = availableNotes.find((item) => item.note === note);
      if (to && !staysPut) setPosition({ ...to, followed: true });
    },
  });
  const leftHanded = useTvConfig((state) => !!state.leftHandedUi);
  useSelectingInOneBlock();
  const placed = usePlacedNotes({ layerRef, notes, frame, page, layout: oneNote ? null : layout, leftHanded });

  const isMissing = oneNote && !!currentNote?.target && !currentNote.mayBeAbsent && !placed[0]?.shown && !isCovered();
  // Once whatever's opening has had time to
  const showsMissing = useLasting(isMissing, 500);
  // What a note's about may need scrolling to, once it's opened
  const missingRef = useRef(false);
  missingRef.current = isMissing;
  useEffect(() => {
    const timeout = setTimeout(
      () => missingRef.current && currentNote?.target && scrollToTarget(currentNote.target),
      OPENING_MS,
    );
    return () => clearTimeout(timeout);
  }, [currentNote]);
  const showMissing = () => {
    if (!currentNote?.target) return;
    goTo(screenIndex, stepIndex, currentNote);
    const { target } = currentNote;
    setTimeout(() => scrollToTarget(target), OPENING_MS);
  };
  const showAgain = demonstrations.stopped && (
    <button type="button" className="show" onClick={demonstrations.showAgain}>
      Show {step.demonstrates ?? "gesture"} again
    </button>
  );
  const showsTapAreas = oneNote ? currentNote?.overlay === "tap-areas" : step.id === "watching";

  const insets = useSafeInsets();
  const editShortcuts = () => {
    close();
    const { set } = useGlobalState.getState();
    set("settingsSection", "keyboard-shortcuts");
    set("showSettings", true);
  };
  const stepTabs = screen.steps.length > 1 && (
    <div className="steps-row">
      <div className="steps">
        {screen.steps.map((item, i) => (
          <button
            type="button"
            key={item.id}
            className={cx("step-tab", { active: i === stepIndex })}
            aria-current={i === stepIndex || undefined}
            onClick={() => goTo(screenIndex, i)}
          >
            {item.title}
          </button>
        ))}
      </div>
      {showAgain}
    </div>
  );
  const caption = !oneNote && step.layout.row === "caption" && (
    <div className="caption guide-text">{touch ? "Tap" : "Click"} in one of these regions to control playback</div>
  );
  const style = {
    "--guide-text-size": `${guideTextSize(page)}px`,
    "--page-width": `${page.width}px`,
    // Over the app, by its size
    "--region-icon-size": `${clamp(36, page.width * (frame?.scale ?? 1) * 0.064, 70)}px`,
    "--note-width": frame && !oneNote ? `${noteWidth(page, frame, layout, notes.length)}px` : undefined,
  } as React.CSSProperties;

  // Beside <body>, which is clipped to the app's frame and scrolls
  return createPortal(
    <dialog
      className={cx("GuideOverlay", oneNote ? "one-at-a-time" : `beside notes-${layout.notes}`, {
        closing,
        "app-hidden": appHidden,
        "left-handed": leftHanded,
      })}
      data-testid="GuideOverlay"
      data-step={step.id}
      open
      ref={layerRef}
      aria-label="Guide"
      style={style}
    >
      <div className="frame outline">
        {showsTapAreas && <TapAreas page={page} withShortcuts={!oneNote} />}
        {touch && oneNote && currentNote?.overlay === "swipe" && (
          <svg className="swipe" viewBox="0 0 60 200" aria-hidden>
            <path d="M30 170V14M8 36L30 14L52 36" />
            <circle cx="30" cy="172" r="20" />
          </svg>
        )}
      </div>

      <nav>
        <GuideTabs activeId={screen.id} onSelect={(id) => goTo(indexOfScreen(id))} />
      </nav>
      <Button variant="link" className="close-guide" aria-label="Close the guide" onClick={close}>
        <X />
      </Button>

      <svg className="marks" aria-hidden>
        {placed.map(
          ({ line, dot, ring }, i) =>
            (line || dot || ring) && (
              <g key={notes[i]?.title ?? i}>
                {line && <path className="halo" d={line} />}
                {line && <path d={line} />}
                {dot && <circle cx={dot.x} cy={dot.y} r="4.5" />}
                {ring && (
                  <g className="ring">
                    <rect className="halo" {...ring} rx="6" />
                    <rect {...ring} rx="6" />
                  </g>
                )}
              </g>
            ),
        )}
      </svg>
      {/* Over the app, in its coordinates */}
      <div className="frame">
        <div className="fingertip" data-testid="GuideOverlay--fingertip" ref={fingerRef} aria-hidden />
        {!noteAtSide && (stepTabs || caption) && <div className="row">{stepTabs || caption}</div>}
      </div>

      {screen.id === "shortcuts" && frame && (
        <div className="shortcuts-list guide-text" style={listBox(page, frame, insets, leftHanded)}>
          <KeyboardShortcutsList onEdit={editShortcuts} />
        </div>
      )}

      {oneNote
        ? currentNote &&
          frame && (
            <div
              className={cx("one-note", noteAtSide ? "at-side" : { "below-steps": stepTabs })}
              style={oneNoteBox(page, frame, layout, insets)}
            >
              {noteAtSide && stepTabs}
              <Button
                variant="link"
                aria-label="Previous note"
                disabled={noteNumber === 0}
                onClick={() => moveNote(-1)}
              >
                <ChevronLeft />
              </Button>
              <div className={cx("note guide-text", { "with-picture": currentNote.picture })} aria-live="polite">
                {noteContents(currentNote)}
                {showsMissing && (
                  <p className="missing">
                    Not on screen right now.{" "}
                    <button type="button" className="show" onClick={showMissing}>
                      Show me
                    </button>
                  </p>
                )}
              </div>
              <Button
                variant="link"
                aria-label="Next note"
                disabled={noteNumber === allNotes.length - 1}
                onClick={() => moveNote(1)}
              >
                <ChevronRight />
              </Button>
              <span className="dots" aria-hidden>
                {allNotes
                  .filter((item) => item.screenIndex === screenIndex)
                  .map(({ note }, i) => (
                    <i key={i} className={cx({ on: note === currentNote })} />
                  ))}
              </span>
            </div>
          )
        : notes.map((note, i) => (
            <div
              key={note.title}
              className={cx("note guide-text", {
                "with-picture": note.picture,
                shown: placed[i]?.shown,
                "on-left": placed[i]?.onRight === false,
                demonstrated: note === demonstrations.current,
              })}
              aria-hidden={!placed[i]?.shown || undefined}
              style={{ left: placed[i]?.left, top: placed[i]?.top }}
            >
              {noteContents(note)}
            </div>
          ))}
    </dialog>,
    document.documentElement,
  );
};

export default GuideOverlay;
