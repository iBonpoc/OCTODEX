/**
 * Who asks the app's top strip («Обновить», DS §15.3а, #5358) to wait. `hide` — a signature field, the drawing: the strip is not shown
 * at all. `wait` — an open sheet or a full-screen layer: they cover it, so a strip already there stays (nothing jumps under the scrim),
 * and a new one does not appear until they close. A count of holders of each kind.
 */
import { useEffect, useSyncExternalStore } from "react";

export type StripHold = "hide" | "wait";

const holders: Record<StripHold, number> = { hide: 0, wait: 0 };
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const sub = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useStripHold(active: boolean, kind: StripHold) {
  useEffect(() => {
    if (!active) return;
    holders[kind] += 1;
    tell();
    return () => {
      holders[kind] -= 1;
      tell();
    };
  }, [active, kind]);
}

export function useStripHeld(kind: StripHold): boolean {
  const get = () => holders[kind] > 0;
  return useSyncExternalStore(sub, get, get);
}
