import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-bootstrap";
import { ChevronLeft, ChevronRight, X } from "react-bootstrap-icons";
import cx from "classnames";
import "./GuideOverlay.css";
import { useGlobalState } from "../../store/globalState";
import { useTvConfig } from "../../store/tvConfig";
import { useShortcutBindings } from "../../hooks/useKeyboardShortcuts";
import { formatKeySequence } from "../../helpers/keyboard-shortcuts/key-sequences";
import type { ShortcutActionId } from "../../helpers/shortcut-actions/actions";
import { PAGE_FRAME_TRANSITION_MS } from "../../hooks/useViewportRotate";
import { showsOneNote, useGuideFrame, usePageSize } from "./guide-frame";
import { GUIDE_SCREENS, type GuideNote, type GuideScreenId } from "./guide-screens";
import { isCovered, scrollToTarget } from "./guide-targets";
import { GuideTabs } from "./GuideTabs";
import { useDemonstrations } from "./useDemonstrations";
import { useFollowApp } from "./useFollowApp";
import { usePlacedNotes } from "./usePlacedNotes";

/** Closes the guide on Escape, unless it's for something opened over it */
function useCloseOnEscape(onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      const { keyboardShortcutsOpen, searchOpen } = useGlobalState.getState();
      if (keyboardShortcutsOpen || searchOpen || document.querySelector(".TitlePicker.expanded, .modal.show")) return;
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
  const closing = useGlobalState(state => state.guideClosing);
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  useEffect(() => {
    if (!closing) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A little over, as the transition starts a frame or two after this
    const timeout = setTimeout(() => onClosedRef.current(), reducedMotion ? 0 : PAGE_FRAME_TRANSITION_MS + 30);
    return () => clearTimeout(timeout);
  }, [closing]);
  useEffect(() => () => useGlobalState.getState().set("guideClosing", false), []);
  return { closing, close: () => useGlobalState.getState().set("guideClosing", true) };
}

const NO_NOTES: readonly GuideNote[] = [];

/** The guide's screen for what the app's showing, if it's one with a screen of its own */
function useAppScreen(): GuideScreenId | null {
  return useGlobalState(state => {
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

/** Whether a finger was used last, rather than a mouse, which some screens have both of */
function useTouch() {
  const [touch, setTouch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => setTouch(event.pointerType !== "mouse");
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => window.removeEventListener("pointerdown", onPointerDown, { capture: true });
  }, []);
  return touch;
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

const STEPS = GUIDE_SCREENS.flatMap((screen, screenIndex) => screen.steps.map((step, stepIndex) => ({ step, screenIndex, stepIndex })));

/** The guide's screens with one that's about something the app has to be showing */
const SCREENS_OF_APP: readonly GuideScreenId[] = ["channels", "overview", "settings"];

/**
 * Shows how the app's used, around the app itself, which is scaled down (by `useGuideFrame()`) but still works. On an
 * upright phone it has one note at a time below the app, and elsewhere a page's notes on both sides of it.
 *
 * @see docs/guide.md
 */
const GuideOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { closing, close } = useClosing(onClose);
  useCloseOnEscape(close);
  const viewportRotation = useTvConfig(state => state.viewportRotation);
  const page = usePageSize(viewportRotation);
  const oneNote = showsOneNote(page);
  const frame = useGuideFrame(viewportRotation, true);
  const layerRef = useRef<HTMLDialogElement>(null);
  const fingerRef = useRef<HTMLDivElement>(null);

  const touch = useTouch();
  const bindings = useShortcutBindings();
  const shownKey = (actionId: ShortcutActionId) => bindings[actionId][0] ? <kbd>{formatKeySequence(bindings[actionId][0])}</kbd> : null;
  const noteText = ({ desktop, touch: touchText }: GuideNote) =>
    touch || !desktop ? touchText : typeof desktop === "function" ? desktop(shownKey) : desktop;

  const [{ screenIndex, stepIndex, note: chosenNote, followed = false }, setPosition] = useState<Position>({ screenIndex: 0, stepIndex: 0 });
  const screen = GUIDE_SCREENS[screenIndex];
  const step = screen.steps[stepIndex];
  const goTo = (screenIndex: number, stepIndex = 0, note?: GuideNote) => {
    GUIDE_SCREENS[screenIndex].open();
    setPosition({ screenIndex, stepIndex, note });
  };
  useEffect(() => screen.open(), []);

  // Opening something in the app moves the guide to its screen
  const appScreen = useAppScreen();
  const lastAppScreenRef = useRef(appScreen);
  useEffect(() => {
    // Only a change: the settings the guide was opened from are still open at first
    if (lastAppScreenRef.current === appScreen) return;
    lastAppScreenRef.current = appScreen;
    const shown = appScreen ?? (SCREENS_OF_APP.includes(screen.id) ? "watching" : screen.id);
    if (shown !== screen.id) setPosition({ screenIndex: GUIDE_SCREENS.findIndex(({ id }) => id === shown), stepIndex: 0, followed: true });
  }, [appScreen]);

  // Kept by the note rather than its number, as which there are can change under it: with the screen's shape, and the
  // user's own buttons
  const actionButtons = useTvConfig(state => state.actionButtonStackConfig);
  const allNotes = useMemo(() => STEPS.flatMap(({ step, screenIndex, stepIndex }) => step.notes
    .filter(note => note.available?.(actionButtons) !== false && !(oneNote ? note.besideOnly : note.singleOnly))
    .map(note => ({ note, screenIndex, stepIndex }))), [oneNote, actionButtons]);
  const stepNotes = useMemo(
    () => allNotes.filter(item => item.screenIndex === screenIndex && item.stepIndex === stepIndex).map(({ note }) => note),
    [allNotes, screenIndex, stepIndex],
  );
  const currentNote: GuideNote | undefined = stepNotes.find(note => note === chosenNote) ?? stepNotes[0];
  const notes = useMemo(() => oneNote ? (currentNote ? [currentNote] : []) : stepNotes, [oneNote, currentNote, stepNotes]);
  // They run on from one step and screen to the next
  const noteNumber = allNotes.findIndex(({ note }) => note === currentNote);
  const moveNote = (by: number) => {
    const to = allNotes[noteNumber + by];
    if (to) goTo(to.screenIndex, to.stepIndex, to.note);
  };

  const demonstrations = useDemonstrations({ notes: closing ? NO_NOTES : notes, autoplay: !followed, fingerRef, page });
  // Only moves the guide: the app's already there
  useFollowApp({
    notes: allNotes.map(({ note }) => note),
    current: currentNote,
    currentStep: stepNotes,
    page,
    ignoreRef: demonstrations.runningRef,
    onFollow: note => {
      const to = allNotes.find(item => item.note === note);
      if (to) setPosition({ ...to, followed: true });
    },
  });
  const placed = usePlacedNotes({ layerRef, notes, frame, page, beside: !oneNote });

  const isMissing = oneNote && !!currentNote?.target && !currentNote.mayBeAbsent && !placed[0]?.ring && !placed[0]?.dot && !isCovered();
  // Once whatever's opening has had time to
  const showsMissing = useLasting(isMissing, 500);
  // What a note's about may need scrolling to, once it's opened
  const missingRef = useRef(false);
  missingRef.current = isMissing;
  useEffect(() => {
    const timeout = setTimeout(() => missingRef.current && currentNote?.target && scrollToTarget(currentNote.target), OPENING_MS);
    return () => clearTimeout(timeout);
  }, [currentNote]);
  const showMissing = () => {
    if (!currentNote?.target) return;
    goTo(screenIndex, stepIndex, currentNote);
    const { target } = currentNote;
    setTimeout(() => scrollToTarget(target), OPENING_MS);
  };
  const showAgain = demonstrations.stopped && <button type="button" className="show" onClick={demonstrations.showAgain}>Show me</button>;
  const showsTapAreas = oneNote ? currentNote?.overlay === "tap-areas" : step.id === "watching";

  // Beside <body>, which is clipped to the app's frame and scrolls
  return createPortal(
    <dialog className={cx("GuideOverlay", oneNote ? "one-at-a-time" : "beside", { closing })} data-testid="GuideOverlay" data-step={step.id} open ref={layerRef} aria-label="Guide">
      <div className="frame">
        {showsTapAreas && <div className="tap-areas" aria-hidden>
          <span>Skip<br />back</span><span>Play or<br />pause</span><span>Skip<br />ahead</span>
        </div>}
        {oneNote && currentNote?.overlay === "swipe" && <svg className="swipe" viewBox="0 0 60 200" aria-hidden>
          <path d="M30 170V14M8 36L30 14L52 36" />
          <circle cx="30" cy="172" r="20" />
        </svg>}
      </div>

      <nav>
        <GuideTabs activeId={screen.id} onSelect={id => goTo(GUIDE_SCREENS.findIndex(item => item.id === id))}>
          {!oneNote && screen.steps.length > 1 && <div className="steps">
            {screen.steps.map((item, i) => (
              <button type="button" key={item.id} className={cx("step-tab", { active: i === stepIndex })} onClick={() => goTo(screenIndex, i)}>{item.title}</button>
            ))}
          </div>}
        </GuideTabs>
      </nav>
      <Button variant="link" className="close-guide" aria-label="Close the guide" onClick={close}><X /></Button>

      <svg className="marks" aria-hidden>
        {placed.map(({ line }, i) => line && <path key={i} className="halo" d={line} />)}
        {placed.map(({ line, dot }, i) => <g key={i}>
          {line && <path d={line} />}
          {dot && <circle cx={dot.x} cy={dot.y} r="4.5" />}
        </g>)}
        {placed.map(({ ring }, i) => ring && <g key={i} className="ring">
          <rect className="halo" {...ring} rx="6" />
          <rect {...ring} rx="6" />
        </g>)}
      </svg>
      {/* Over the app, in its coordinates */}
      <div className="frame">
        <div className="fingertip" data-testid="GuideOverlay--fingertip" ref={fingerRef} aria-hidden />
      </div>

      {oneNote
        ? currentNote && <div className="one-note">
          <Button variant="link" aria-label="Previous note" disabled={noteNumber === 0} onClick={() => moveNote(-1)}><ChevronLeft /></Button>
          <div className="note" aria-live="polite">
            <h2>{currentNote.title}</h2>
            <p>{noteText(currentNote)}</p>
            {showsMissing
              ? <p className="missing">Not on screen right now. <button type="button" className="show" onClick={showMissing}>Show me</button></p>
              : showAgain}
          </div>
          <Button variant="link" aria-label="Next note" disabled={noteNumber === allNotes.length - 1} onClick={() => moveNote(1)}><ChevronRight /></Button>
          <span className="dots" aria-hidden>
            {allNotes.filter(item => item.screenIndex === screenIndex).map(({ note }, i) => <i key={i} className={cx({ on: note === currentNote })} />)}
          </span>
        </div>
        : notes.map((note, i) => (
          <div
            key={note.title}
            className={cx("note", { "on-left": placed[i]?.onRight === false, demonstrated: note === demonstrations.current })}
            style={{ left: placed[i]?.left, top: placed[i]?.top }}
          >
            <h2>{note.title}</h2>
            <p>{noteText(note)}</p>
          </div>
        ))}
      {!oneNote && showAgain && <div className="show-under-app">{showAgain}</div>}
    </dialog>,
    document.documentElement,
  );
};

export default GuideOverlay;
