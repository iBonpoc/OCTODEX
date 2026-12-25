/* Two facts of the sync line shared by its places (#5362): is its sheet open, and has the sending stalled. A tiny external store: the
 * line stands in the tab bar, in a card's bar and in the side menu, the sheet is mounted once (features/SyncSheet). */
import { useSyncExternalStore } from "react";

let open = false;
let stalled = false;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const emit = () => subs.forEach((f) => f());

export const openSyncSheet = () => {
  if (open) return;
  open = true;
  emit();
};
export const closeSyncSheet = () => {
  if (!open) return;
  open = false;
  emit();
};
export const setSyncStalled = (v: boolean) => {
  if (v === stalled) return;
  stalled = v;
  emit();
};
export const useSyncSheetOpen = () => useSyncExternalStore(subscribe, () => open, () => false);
export const useSyncStalled = () => useSyncExternalStore(subscribe, () => stalled, () => false);
