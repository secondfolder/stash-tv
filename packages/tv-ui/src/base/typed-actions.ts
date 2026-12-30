/** How every store in Stash TV is read outside React and changed: one property at a time, each with its own type */
export type TypedActions<State extends object, Defaults extends Partial<State>> = {
  set: <PropName extends keyof State>(
    propName: PropName,
    value: State[PropName] | ((prev: State[PropName]) => State[PropName]),
  ) => void;
  get: <PropName extends keyof State>(propName: PropName) => State[PropName];
  setToDefault: <PropName extends keyof State & keyof Defaults>(propName: PropName) => void;
  getDefault: <PropName extends keyof Defaults>(propName: PropName) => Defaults[PropName];
};

/**
 * The actions of a store, given the functions Zustand makes it with.
 *
 * @see docs/state-and-config.md § "The Typed Setter Pattern (critical)"
 */
export function typedActions<State extends object, Defaults extends Partial<State>>({
  set,
  get,
  defaults,
  canSet = () => true,
  onChange,
}: {
  set: (partial: Partial<State>) => void;
  get: () => State;
  defaults: Defaults;
  /** Whether a property may be changed yet. A change that isn't allowed does nothing */
  canSet?: (propName: keyof State) => boolean;
  /** Called after a property's changed */
  onChange?: <PropName extends keyof State>(propName: PropName, value: State[PropName]) => void;
}): TypedActions<State, Defaults> {
  function change<PropName extends keyof State>(propName: PropName, value: State[PropName]) {
    // Every change of tvConfig is saved, and every store's calls all its subscribers, changed or not
    if (Object.is(value, get()[propName])) return;
    // A computed key's type is widened to every property's
    set({ [propName]: value } as unknown as Partial<State>);
    onChange?.(propName, value);
  }

  return {
    set: (propName, value) => {
      if (!canSet(propName)) {
        console.warn(`Tried to set ${String(propName)} to "${value}" before the settings were loaded`);
        return;
      }
      const previous = get()[propName];
      change(
        propName,
        typeof value === "function"
          ? (value as (prev: typeof previous) => typeof previous)(previous)
          : (value as typeof previous),
      );
    },
    get: (propName) => get()[propName],
    setToDefault: (propName) => {
      if (!canSet(propName)) {
        console.warn(`Tried to set ${String(propName)} to its default before the settings were loaded`);
        return;
      }
      change(propName, defaults[propName] as unknown as State[typeof propName]);
    },
    getDefault: (propName) => defaults[propName],
  };
}
