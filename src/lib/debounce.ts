/**
 * Trailing debounce: `trigger()` many times → `fn` runs once, `ms` after the last trigger.
 * `flush()` runs immediately if a call is pending.
 */
export interface Debouncer {
  trigger(): void;
  flush(): void;
  readonly pending: boolean;
}

export function createDebouncer(fn: () => void, ms: number): Debouncer {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = () => {
    timer = undefined;
    fn();
  };

  return {
    trigger() {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(run, ms);
    },
    flush() {
      if (timer === undefined) return;
      clearTimeout(timer);
      run();
    },
    get pending() {
      return timer !== undefined;
    },
  };
}
