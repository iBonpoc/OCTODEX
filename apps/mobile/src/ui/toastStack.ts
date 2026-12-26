import { component, motion } from "@octo/design-tokens";
import { swipeCloses } from "./sheetSwipe";

/**
 * The toast (DS Б8, §15.2; #5478, #5377 — the founder 26.12: they stood long, piled up in three and covered the drawing):
 * ONE on the screen. A new one takes its place; only a toast with «Вернуть» is not pushed out by a plain message before its
 * 5 s — the message waits (one place, the last one wins) and comes when «Вернуть» leaves by time or by a swipe; after
 * «Вернуть» is pressed it is dropped. Its clock runs by the wall clock (`until`). Pure: test/toastStack.test.ts.
 */
export interface StackItem {
  id: number;
  /** when its text last changed */
  at: number;
  /** the moment it leaves (Date.now() scale) */
  until: number;
  undo?: unknown;
}
export interface ToastSlot<T extends StackItem> {
  cur: T | null;
  /** a plain message that waits for «Вернуть» to leave */
  waiting: T | null;
}
export const NO_TOAST: ToastSlot<never> = { cur: null, waiting: null };

export interface ShowState {
  now: number;
  /** the id of the toast that stays and takes the new text (a series of deletions is one toast «Удалено позиций: N») */
  grow?: number;
  /** a finger is on the toast on screen: its clock stands */
  held?: boolean;
  /** VoiceOver / TalkBack: a toast with «Вернуть» has no clock, a plain message over it is only spoken (not kept) */
  reader?: boolean;
}

export function toastShow<T extends StackItem>(s: ToastSlot<T>, next: T, o: ShowState): ToastSlot<T> {
  if (o.grow !== undefined && s.cur?.id === o.grow) return { cur: { ...next, id: o.grow }, waiting: s.waiting };
  if (!next.undo && s.cur?.undo) {
    if (o.reader) return s;
    const id = o.grow !== undefined && s.waiting?.id === o.grow ? o.grow : next.id;
    if (o.held || o.now < s.cur.until) return { cur: s.cur, waiting: { ...next, id } };
  }
  return { cur: next, waiting: null };
}

const promote = <T extends StackItem>(w: T | null, now: number): ToastSlot<T> => ({ cur: w ? { ...w, at: now, until: now + motion.toastUndoMs } : null, waiting: null });

/** the clock of toast `id` ran out; a toast that is not on screen any more — nothing changes */
export const toastTimeUp = <T extends StackItem>(s: ToastSlot<T>, id: number, o: { now: number }): ToastSlot<T> => (s.cur?.id === id ? promote(s.waiting, o.now) : s);

/** toast `id` is taken away by the person: swiped / closed — the waiting message comes; «Вернуть» (`undone`) — it is dropped */
export const toastLeave = <T extends StackItem>(s: ToastSlot<T>, id: number, o: { now: number; undone?: boolean }): ToastSlot<T> =>
  s.cur?.id === id ? promote(o.undone ? null : s.waiting, o.now) : s;

/** a toast changes in place (its «Вернуть» came too late — the same toast says so) */
export const toastReplace = <T extends StackItem>(s: ToastSlot<T>, id: number, next: T): ToastSlot<T> => (s.cur?.id === id ? { cur: { ...next, id }, waiting: s.waiting } : s);

/**
 * How long a toast stays (≥ 5 s, with an action or without, v2 §2.8). With VoiceOver / TalkBack on a toast with «Вернуть» has
 * no clock (null): it is read out and stays until acted on, closed or replaced; a plain one stays the longer screen-reader time.
 */
export const toastLife = (hasAction: boolean, reader: boolean): number | null => (reader ? (hasAction ? null : motion.toastUndoA11yMs) : motion.toastUndoMs);

/** what is left of a toast's time by the wall clock: back from the background a late one has nothing left */
export const toastLeft = (until: number, now: number): number => Math.max(0, until - now);

/**
 * A finger let the toast go after moving it `dx` pt sideways at `vx` pt/s: 1 — it leaves to the right, -1 — to the left,
 * 0 — it comes back. The rule of iOS (as the sheet's, DS Б1): a flick takes it, else where it would be in a moment counts.
 */
export function toastSwipeOut(dx: number, vx: number, width: number): -1 | 0 | 1 {
  const dir = dx > 0 ? 1 : -1;
  const rule = { settle: component.toastSwipeRatio, project: component.sheetProjectMs, slow: component.sheetSlowVelocity, flick: component.toastFlickVelocity };
  return dx !== 0 && swipeCloses(Math.abs(dx), (vx * dir) / 1000, width, rule) ? dir : 0;
}
