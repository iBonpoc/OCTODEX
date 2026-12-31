import { component, motion } from "@octo/design-tokens";
import { SEND_AFTER_MS } from "../cloud/outboxTiming";
import { swipeCloses } from "./sheetSwipe";

/**
 * The toast (DS Б8, §15.2; #5478, #5377 — the founder 26.12: they stood long, piled up in three and covered the drawing):
 * ONE plate on the screen. A new message takes the place of the old one. While «Вернуть» is offered nothing takes it away:
 * - a plain message waits and is shown when «Вернуть» leaves — by time, by a press or a swipe. A short queue (`QUEUE_MAX`, in
 *   order): the same text once, a growing one («1 из 5») in its own place; past the limit the oldest goes. A plain message
 *   said by the same action just before its «Вернуть» waits too (not wiped before anyone read it);
 * - a refusal (`bad`) is seen at once: a line over «Вернуть» on the same plate, with its own 5 s; a second one replaces it.
 * A toast whose button is a step forward (`act`) is not «Вернуть»: a new message takes its place, and it takes the place of a refusal.
 * «Вернуть» is never put away to be shown again: its change goes to the server `SEND_AFTER_MS` after it was made, and no hold
 * keeps it past that. The clock runs by the wall clock (`until`). Pure: test/toastStack.test.ts.
 */
export interface StackItem {
  id: number;
  text?: string;
  /** when its text last changed */
  at: number;
  /** the moment it leaves (Date.now() scale) */
  until: number;
  undo?: unknown;
  /** its button is a step forward («Открыть», «Показать»), not «Вернуть»: nothing is lost with it — it goes as a plain message (#5432) */
  act?: string;
  /** a refusal: «не получилось / нельзя / нужна сеть» */
  bad?: boolean;
}
export interface ToastSlot<T extends StackItem> {
  cur: T | null;
  /** the refusal over «Вернуть» */
  refusal: T | null;
  /** plain messages that wait for «Вернуть» to leave, the next one first */
  waiting: T[];
}
export const NO_TOAST: ToastSlot<never> = { cur: null, refusal: null, waiting: [] };
/** how many plain messages wait at most */
export const QUEUE_MAX = 3;

export interface ShowState {
  now: number;
  /** the id of the toast that stays and takes the new text (a series of deletions is one toast «Удалено позиций: N») */
  grow?: number;
  /** VoiceOver / TalkBack: a toast with «Вернуть» has no clock, a plain message over it is only spoken (not kept) */
  reader?: boolean;
  /** said from inside «Вернуть» being pressed: that «Вернуть» is spent, the message takes its place at once */
  acting?: boolean;
}

/** the queue with `next` at its end; one that grows takes its own place; a text already there is not said twice */
function queued<T extends StackItem>(q: T[], next: T, grow: number | undefined): T[] {
  if (grow !== undefined && q.some((w) => w.id === grow)) return q.map((w) => (w.id === grow ? { ...next, id: grow } : w));
  if (next.text !== undefined && q.some((w) => w.text === next.text)) return q;
  return [...q, next].slice(-QUEUE_MAX);
}

export function toastShow<T extends StackItem>(s: ToastSlot<T>, next: T, o: ShowState): ToastSlot<T> {
  if (o.grow !== undefined && s.cur?.id === o.grow && !next.bad) return { ...s, cur: { ...next, id: o.grow } };
  const offered = !!s.cur?.undo && !s.cur.act && !o.acting && (!!o.reader || o.now < s.cur.until);
  const without = o.grow === undefined ? s.waiting : s.waiting.filter((w) => w.id !== o.grow);
  if (next.undo) {
    // said by this same action a moment before its «Вернуть» («Позиция снова видна клиенту»): it waits, unread it is not wiped
    const unread = s.cur && !s.cur.undo && !s.cur.bad && !o.reader && next.at - s.cur.at < motion.toastArmMs ? s.cur : null;
    // a refusal still standing stays its time over it; what waits keeps waiting — unless this grew out of it
    // «Возвращено · Открыть» answers the refusal before it: one plate, one message (#5432)
    if (next.act) return { cur: next, refusal: null, waiting: unread ? queued(without, unread, undefined) : without };
    return { cur: next, refusal: s.refusal ?? (s.cur?.bad && o.now < s.cur.until ? s.cur : null), waiting: unread ? queued(without, unread, undefined) : without };
  }
  if (next.bad) return offered ? { ...s, refusal: next } : { cur: next, refusal: null, waiting: s.waiting };
  if (offered) return o.reader ? s : { ...s, waiting: queued(s.waiting, next, o.grow) };
  return { cur: next, refusal: o.acting ? s.refusal : null, waiting: without };
}

/** the next one that waits comes, with its whole time */
const promote = <T extends StackItem>(q: T[], now: number): ToastSlot<T> => ({ cur: q[0] ? { ...q[0], at: now, until: now + motion.toastUndoMs } : null, refusal: null, waiting: q.slice(1) });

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
