import { useEffect, useRef } from "react";
import type { GuideNote } from "./guide-screens";
import { findShown } from "./guide-targets";

type FollowOptions = {
  notes: GuideNote[];
  current: GuideNote | undefined;
  currentStep: readonly GuideNote[];
  /** The notes of the current page's other steps */
  otherSteps: readonly GuideNote[];
  page: { width: number; height: number };
  ignoreRef: React.RefObject<boolean>;
  onFollow: (note: GuideNote) => void;
};

/** Notes about what's just opened in the app: which of them the guide should move to, if any */
function noteToFollow(
  opened: GuideNote[],
  before: GuideNote[],
  { current, currentStep, otherSteps }: Pick<FollowOptions, "current" | "currentStep" | "otherSteps">,
): GuideNote | null {
  const newlyOpened = opened.filter(
    (note) => !before.includes(note) && (!note.shownWithOnPage || otherSteps.includes(note)),
  );
  // Already on one that's about it
  if (current && newlyOpened.includes(current)) return null;
  if (newlyOpened.length) return newlyOpened[0];
  // What this one's about has turned into something another is about, like the hold list's speeds into jumps
  if (current && before.includes(current) && !opened.includes(current))
    return opened.find((note) => currentStep.includes(note)) ?? null;
  return null;
}

/**
 * Calls `onFollow` with the note for what the user's opened in the app, when they do (a folder, a panel, the hold
 * list…). What's opened while `ignoreRef` is set isn't theirs.
 *
 * @see docs/guide.md § "Following the app"
 */
export function useFollowApp(options: FollowOptions) {
  const latestRef = useRef(options);
  latestRef.current = options;
  useEffect(() => {
    const findOpened = () =>
      latestRef.current.notes.filter(({ shownWith, shownWithOnPage }) => {
        const selector = shownWith ?? shownWithOnPage;
        return selector && findShown([selector], latestRef.current.page);
      });
    let before = findOpened();
    let request = requestAnimationFrame(function update() {
      request = requestAnimationFrame(update);
      const opened = findOpened();
      if (opened.length === before.length && opened.every((note, i) => note === before[i])) return;
      const { ignoreRef, onFollow } = latestRef.current;
      const note = ignoreRef.current ? null : noteToFollow(opened, before, latestRef.current);
      before = opened;
      if (note) onFollow(note);
    });
    return () => cancelAnimationFrame(request);
  }, []);
}
