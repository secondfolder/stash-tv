import { useCallback, useEffect, useRef, useState } from "react";

/** How long a draft waits for changes to stop before it's saved */
const SAVE_DELAY = 400;

/**
 * A setting changed continuously (dragged on a slider, pinched): the value to show, kept locally while it changes,
 * and saved with `save` once it's been still for a moment. Saving a tvConfig setting writes the whole config to
 * Stash and re-renders everything that reads the config (every slide), too much to do on every step of a drag.
 */
export function useDraftValue<Value>(
  saved: Value,
  save: (value: Value) => void,
): [Value, (update: Value | ((value: Value) => Value)) => void] {
  const [draft, setDraft] = useState<{ value: Value }>();
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const saveRef = useRef(save);
  saveRef.current = save;
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const flush = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = undefined;
    const pending = draftRef.current;
    if (!pending) return;
    saveRef.current(pending.value);
  }, []);
  // Once the saved value catches up, the draft has done its job
  useEffect(() => {
    if (draft && !timeoutRef.current && Object.is(draft.value, saved)) setDraft(undefined);
  }, [saved, draft]);
  // Not lost when whatever's showing it goes
  useEffect(() => flush, [flush]);
  const update = useCallback(
    (next: Value | ((value: Value) => Value)) => {
      const current = draftRef.current ? draftRef.current.value : saved;
      const value = typeof next === "function" ? (next as (value: Value) => Value)(current) : next;
      draftRef.current = { value };
      setDraft({ value });
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(flush, SAVE_DELAY);
    },
    [saved, flush],
  );
  return [draft ? draft.value : saved, update];
}
