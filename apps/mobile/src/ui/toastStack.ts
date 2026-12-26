import { component, motion } from "@octo/design-tokens";
import { SEND_AFTER_MS } from "../cloud/outboxTiming";
import { swipeCloses } from "./sheetSwipe";

/**
 * The toast (DS Б8, §15.2; #5478, #5377 — the founder 26.12: they stood long, piled up in three and covered the drawing):
 * ONE plate on the screen. A new message takes the place of the old one. While «Вернуть» is offered nothing takes it away:
 * - a plain message waits (one place, the last one wins) and is shown when «Вернуть» leaves — by time, by a press or a swipe;
 * - a refusal (`bad`) is seen at once: a line over «Вернуть» on the same plate, with its own 5 s; a second one replaces it.
 * «Вернуть» is never put away to be shown again: its change goes to the server `SEND_AFTER_MS` after it was made, and no hold
 * keeps it past that. The clock runs by the wall clock (`until`). Pure: test/toastStack.test.ts.
 */
export interface StackItem {
  id: number;
  /** when its text last changed */
  at: number;
  /** the moment it leaves (Date.now() scale) */
  until: number;
  undo?: unknown;
  /** a refusal: «не получилось / нельзя / нужна сеть» */
  bad?: boolean;
}
export interface ToastSlot<T extends StackItem> {
  cur: T | null;
  /** the refusal over «Вернуть» */
  refusal: T | null;
  /** a plain message that waits for «Вернуть» to leave */
  waiting: T | null;
}
export const NO_TOAST: ToastSlot<never> = { cur: null, refusal: null, waiting: null };

export interface ShowState {
  now: number;
  /** the id of the toast that stays and takes the new text (a series of deletions is one toast «Удалено позиций: N») */
  grow?: number;
  /** VoiceOver / TalkBack: a toast with «Вернуть» has no clock, a plain message over it is only spoken (not kept) */
  reader?: boolean;
  /** said from inside «Вернуть» being pressed: that «Вернуть» is spent, the message takes its place at once */
  acting?: boolean;
}

export function toastShow<T extends StackItem>(s: ToastSlot<T>, next: T, o: ShowState): ToastSlot<T> {
  if (o.grow !== undefined && s.cur?.id === o.grow && !next.bad) return { ...s, cur: { ...next, id: o.grow } };
  const offered = !!s.cur?.undo && !o.acting && (!!o.reader || o.now < s.cur.until);
  /** the message that waits grows (a batch's «Добавляем 2 из 5») */
  const grown = o.grow !== undefined && s.waiting?.id === o.grow;
  // a new «Вернуть»: a refusal still standing stays its time over it, a waiting message keeps waiting — unless this grew out of it
  if (next.undo) return { cur: next, refusal: s.refusal ?? (s.cur?.bad && o.now < s.cur.until ? s.cur : null), waiting: grown ? null : s.waiting };
  if (next.bad) return offered ? { ...s, refusal: next } : { cur: next, refusal: null, waiting: s.waiting };
  if (offered) return o.reader ? s : { ...s, waiting: grown ? { ...next, id: o.grow! } : next };
  return { cur: next, refusal: o.acting ? s.refusal : null, waiting: grown ? null : s.waiting };
}

const promote = <T extends StackItem>(w: T | null, now: number): ToastSlot<T> => ({ cur: w ? { ...w, at: now, until: now + motion.toastUndoMs } : null, refusal: null, waiting: null });

/** the refusal comes down to stand alone: one whose clock was held starts it anew (nothing may be let go of it any more) */
const stand = <T extends StackItem>(x: T, now: number): T => (x.until === Infinity ? { ...x, until: now + motion.toastUndoMs } : x);

/** the clocks run out: the refusal's line goes; «Вернуть» goes — the refusal stays in its place, else the waiting message comes */
export function toastTick<T extends StackItem>(s: ToastSlot<T>, o: { now: number; reader?: boolean }): ToastSlot<T> {
  const refusal = s.refusal && o.now >= s.refusal.until ? null : s.refusal;
  const over = !!s.cur && !(o.reader && s.cur.undo) && o.now >= s.cur.until;
  if (!over) return refusal === s.refusal ? s : { ...s, refusal };
  return refusal ? { cur: stand(refusal, o.now), refusal: null, waiting: s.waiting } : promote(s.waiting, o.now);
}

/** the moment the next clock runs out; null — none runs (held, or «Вернуть» with a screen reader) */
export function toastNext<T extends StackItem>(s: ToastSlot<T>, reader?: boolean): number | null {
  const at = [s.cur && !(reader && s.cur.undo) ? s.cur.until : Infinity, s.refusal?.until ?? Infinity];
  const next = Math.min(...at);
  return Number.isFinite(next) ? next : null;
}

/**
 * The plate is taken away by the person: swiped / closed — the refusal goes with it, the waiting message comes; «Вернуть»
 * pressed (`undone`) — the refusal stays. `at` / `refusal` — what the person saw: a plate that has changed since stays.
 */
export function toastLeave<T extends StackItem>(s: ToastSlot<T>, o: { id: number; now: number; undone?: boolean; at?: number; refusal?: number | null }): ToastSlot<T> {
  if (s.cur?.id !== o.id || (o.at !== undefined && s.cur.at !== o.at) || (o.refusal !== undefined && (s.refusal?.id ?? null) !== o.refusal)) return s;
  return o.undone && s.refusal ? { cur: stand(s.refusal, o.now), refusal: null, waiting: s.waiting } : promote(s.waiting, o.now);
}

/** a toast changes in place (its «Вернуть» came too late — the same toast says so) */
export const toastReplace = <T extends StackItem>(s: ToastSlot<T>, id: number, next: T): ToastSlot<T> => (s.cur?.id === id ? { cur: { ...next, id }, refusal: null, waiting: s.waiting } : s);

/**
 * How long a toast stays (≥ 5 s, with an action or without, v2 §2.8). With VoiceOver / TalkBack on a toast with «Вернуть» has
 * no clock (null): it is read out and stays until acted on, closed or replaced; a plain one stays the longer screen-reader time.
 */
export const toastLife = (hasAction: boolean, reader: boolean): number | null => (reader ? (hasAction ? null : motion.toastUndoA11yMs) : motion.toastUndoMs);

/** its time from `now`: anew for a plain one, for «Вернуть» never past the moment its change leaves the phone */
export function toastStamp<T extends StackItem>(x: T, now: number, reader: boolean): T {
  const until = now + (toastLife(!!x.undo, reader) ?? motion.toastUndoMs);
  return { ...x, until: x.undo && !reader ? Math.min(until, x.at + SEND_AFTER_MS) : until };
}

/** a finger on the plate or the keyboard on «Вернуть»: the clocks stand; «Вернуть» — till its change leaves the phone */
export const toastHold = <T extends StackItem>(s: ToastSlot<T>): ToastSlot<T> => ({
  ...s,
  cur: s.cur && { ...s.cur, until: s.cur.undo ? s.cur.at + SEND_AFTER_MS : Infinity },
  refusal: s.refusal && { ...s.refusal, until: Infinity },
});

/** let go: the clocks start anew */
export const toastLetGo = <T extends StackItem>(s: ToastSlot<T>, now: number, reader: boolean): ToastSlot<T> => ({
  ...s,
  cur: s.cur && toastStamp(s.cur, now, reader),
  refusal: s.refusal && toastStamp(s.refusal, now, reader),
});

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
