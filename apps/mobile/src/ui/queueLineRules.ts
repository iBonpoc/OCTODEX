import { badgeState } from "@/data/syncLink";
import type { Link } from "@/data/store";

/**
 * The one line about what has not reached the server (#2214, #5362; DS §15.3б): only when the person should know — no network, the server
 * not answering, changes refused or stuck, the device not keeping them, or a sending that lasts over `SLOW_MS`. A usual sending is
 * silent. Always an icon and a word, never the colour alone (rule 2). Pure: test/queueLine.test.ts.
 */
export type QueueLineState = "notSaved" | "rejected" | "stuck" | "server" | "offline" | "waiting";
export interface QueueLineSay {
  state: QueueLineState;
  n: number;
  icon: "wifiOff" | "alert" | "bad" | "send";
  tone: "warn" | "bad" | "info";
}
export interface QueueLineIn {
  online: boolean;
  link: Link;
  queued: number;
  stuck?: number;
  rejected?: number;
  notSaved?: boolean;
  /** something waits and nothing has gone for `SLOW_MS` (syncState.ts) */
  stalled?: boolean;
}
/** how long a sending may last before it is said */
export const SLOW_MS = 30_000;

/** the most urgent one (DS §15.3, the order of urgency) */
export function queueLine({ online, link, queued, stuck = 0, rejected = 0, notSaved = false, stalled = false }: QueueLineIn): QueueLineSay | null {
  if (notSaved) return { state: "notSaved", n: 0, icon: "alert", tone: "bad" };
  if (rejected > 0) return { state: "rejected", n: rejected, icon: "bad", tone: "bad" };
  if (stuck > 0) return { state: "stuck", n: stuck, icon: "alert", tone: "bad" };
  const b = badgeState(online, link, queued);
  if (b === "offline") return { state: "offline", n: queued, icon: "wifiOff", tone: "warn" };
  // the server is silent and nothing of mine waits for it: nothing to say
  if (b === "server") return queued > 0 ? { state: "server", n: queued, icon: "alert", tone: "warn" } : null;
  return stalled && queued > 0 ? { state: "waiting", n: queued, icon: "send", tone: "info" } : null;
}

const KEYS = { notSaved: "ql.notSaved", rejected: "ql.rejected", stuck: "ql.stuck", server: "ql.server", offline: "ql.offline", waiting: "ql.waiting" } as const;
/** the dictionary key of the words — the line and the sheet's title say the same: «Нет сети» alone when nothing waits */
export const queueLineKey = (s: QueueLineSay) => (s.state === "offline" && s.n === 0 ? "ql.offlineEmpty" : KEYS[s.state]);

/** in a card's bar (CardBar) the hint under it often says «Ждёт …» about the client: the line says «не отправлено», never a second
 *  «ждёт» next to it */
export const queueLineCardKey = (s: QueueLineSay) =>
  (s.state === "offline" && s.n > 0) || s.state === "server" || s.state === "waiting" ? (`ql.card.${s.state}` as const) : queueLineKey(s);

/** the narrow side menu (820/1280, closed): two short words and the number — the whole words are said to a screen reader and stand on
 *  the sheet's title; long ones broke in the middle of a word there */
export const queueLineRailKey = (s: QueueLineSay) => `ql.rail.${s.state === "offline" && s.n === 0 ? "offlineEmpty" : s.state}` as const;

/** since when nothing has gone: the last change that left the queue, or the oldest one waiting if nothing left after it was made */
export const waitingSince = (queue: readonly { at: string }[], lastGoneAt: number): number | null =>
  queue.length ? Math.max(lastGoneAt, Math.min(...queue.map((q) => Date.parse(q.at)))) : null;

/** what waits, in words for «Профиль» and «Ещё» (#5362) — the queue, not the connection (the line says that): what goes by itself, and
 *  what goes after the payment; null — nothing waits */
export function waitingWords(queue: readonly { afterPay?: true }[]) {
  const after = queue.filter((q) => q.afterPay).length;
  const going = queue.length - after;
  const parts = [...(going ? [{ key: "ql.waiting" as const, n: going }] : []), ...(after ? [{ key: "ql.afterPayN" as const, n: after }] : [])];
  return parts.length ? parts : null;
}
