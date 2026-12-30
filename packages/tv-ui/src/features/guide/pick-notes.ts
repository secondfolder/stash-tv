import type { GuideNote } from "./guide-screens";

/**
 * The notes that go with what the app's showing: of those sharing a `slot`, the one about what's there, or the first
 * while none is. Shown `oneAtATime`, those that don't apply right now (`notWith`, `onlyWhileShown`) are left out too,
 * unless going to one makes it apply (`open`).
 * Around the app they're hidden instead, which keeps their place.
 */
export function pickNotes<Note extends Pick<GuideNote, "slot" | "target" | "notWith" | "onlyWhileShown" | "open">>(
  notes: readonly Note[],
  isShowing: (selectors: readonly string[]) => boolean,
  oneAtATime: boolean,
): Note[] {
  const isTargetShowing = ({ target = [] }: Note) => isShowing(target);
  const inSlots = new Map<string, Note>();
  for (const note of notes) {
    if (!note.slot) continue;
    const chosen = inSlots.get(note.slot);
    // The later ones are for something more particular
    if (!chosen || isTargetShowing(note)) inSlots.set(note.slot, note);
  }
  return notes.filter((note) => {
    if (note.slot && inSlots.get(note.slot) !== note) return false;
    if (!oneAtATime || note.open) return true;
    return !(note.notWith && isShowing([note.notWith])) && !(note.onlyWhileShown && !isTargetShowing(note));
  });
}
