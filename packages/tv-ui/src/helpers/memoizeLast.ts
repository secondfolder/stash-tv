/** The function, giving the same result again while it's called with the same arguments as the last time */
export function memoizeLast<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result {
  let last: { args: Args; result: Result } | undefined;
  return (...args) => {
    if (!last || last.args.length !== args.length || last.args.some((arg, i) => !Object.is(arg, args[i]))) {
      last = { args, result: fn(...args) };
    }
    return last.result;
  };
}
