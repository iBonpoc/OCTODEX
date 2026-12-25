/**
 * Who asks the app's top strip («Обновить», DS §15.3а, #5358) to wait: an open sheet, a full-screen layer, a signature field, the
 * drawing canvas. A count of holders — the strip shows again when the last one lets go.
 */
import { useEffect, useSyncExternalStore } from "react";

let holders = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const sub = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const held = () => holders > 0;

export function useStripHold(active: boolean) {
  useEffect(() => {
    if (!active) return;
    holders += 1;
    tell();
    return () => {
      holders -= 1;
      tell();
    };
  }, [active]);
}

export function useStripHeld(): boolean {
  return useSyncExternalStore(sub, held, held);
}
