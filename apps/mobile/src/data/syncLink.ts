import type { DictKey } from "@/i18n";
import type { Link } from "./store";

/**
 * What the sync badge says (docs/specs/23 §3): nothing; «sending»; «offline» — no answer at all; «server» — the
 * network is there, the server answers «not now» (5xx, 429, PGRST002…); «stuck» — changes the server keeps answering
 * with an error (listed in «Профиль и аккаунт»). Pure: test/syncLink.test.ts.
 */
export type BadgeState = "offline" | "server" | "stuck" | "sending" | null;
/**
 * #5509 (founder 26.12: «зачем это показывать пользователю?»): the usual sending says nothing — the network is there, the server
 * answers, the change is fresh. `overdue` — a change waits longer than it should (`queueOverdue`). One rule for every place: the line over
 * the tab bar, the chip, «Главная», «Ещё» (data/useSyncSay.ts). What must count every unsent change — the sign-out, the account — does
 * not ask here.
 */
export const badgeState = (online: boolean, link: Link, queued: number, stuck: number, overdue: boolean): BadgeState => {
  if (!online) return link === "server" ? "server" : "offline"; // why nothing goes out comes first
  if (stuck > 0) return "stuck"; // the server keeps refusing «for now» some changes: not «sending»
  return queued > 0 && overdue ? "sending" : null;
};

/**
 * How long a change may wait with the network there before it is said. The usual way takes up to ~10 s: the «Вернуть» window 6 s, the
 * queue's tick 1.5 s, the request; several changes made one after another — a few seconds more. 30 s is three times that: only a slow
 * network, a big photo or a server's pause gets there — then the person should know.
 */
export const QUIET_SEND_MS = 30_000;

type Waiting = { at: string; parked?: true };
/** when the waiting changes are to be said (ms); null — none waits. One that waits for its module or the company plan — at once: it does
 *  not go by itself. A time ahead of the clock (the clock was moved back) — at once too: how long it waits is not known.
 *  `movedAt` — the queue could not go before it, or it still moved then (the link is back, a change went): the wait counts from the later */
export function overdueAt(queue: readonly Waiting[], now: number, movedAt = 0): number | null {
  if (!queue.length) return null;
  return Math.min(...queue.map((q) => {
    const at = new Date(q.at).getTime();
    return q.parked || !(at <= now) ? now : Math.max(at, movedAt <= now ? movedAt : 0) + QUIET_SEND_MS;
  }));
}
export const queueOverdue = (queue: readonly Waiting[], now: number, movedAt = 0): boolean => {
  const at = overdueAt(queue, now, movedAt);
  return at !== null && at <= now;
};

/** «Ещё» shows the sync line, not «Онлайн · всё сохранено», also when the device refused a write (A-02, #756) */
export const showsSyncLine = (state: BadgeState, notSavedOnDevice: boolean): boolean => notSavedOnDevice || state !== null;

/** what kind of change it is, from the op's kind */
export function stuckKindKey(kind: string): DictKey {
  const head = kind.split(".")[0];
  switch (head) {
    case "customer": case "property": return "sync.kind.customer";
    case "contact": case "company": case "license": case "member": return "sync.kind.company";
    case "lead": return "sync.kind.lead";
    case "estimate": return kind === "estimate.deposit" ? "sync.kind.money" : "sync.kind.estimate";
    case "invoice": case "payment": return "sync.kind.money";
    case "expense": return "sync.kind.expense";
    case "job": case "jobLine": return "sync.kind.job";
    case "visit": case "photo": return kind === "visit.pay" ? "sync.kind.money" : "sync.kind.visit";
    case "task": case "calendarEvent": return "sync.kind.task";
    case "trash": return "c5432.trash";
    default: return "sync.kind.other";
  }
}

/** ops that carry money: when one of them leaves with a discarded change, the confirmation says so (review #259) */
export const MONEY_KINDS: ReadonlySet<string> = new Set(["payment.record", "visit.pay", "estimate.deposit", "invoice.issue", "invoice.pay", "invoice.void", "job.cancel", "expense.add", "expense.update"]);

/**
 * What leaves with a discarded change, for its confirmation (rule 5): each kind of change and how many, in the order
 * they come, and whether money is among them («вместе уйдут: Работа: 1, Счёт или оплата: 2»).
 */
export function leavingSummary(kinds: readonly string[]): { kinds: { key: DictKey; n: number }[]; money: boolean } {
  const out: { key: DictKey; n: number }[] = [];
  for (const k of kinds) {
    const key = stuckKindKey(k);
    const at = out.find((x) => x.key === key);
    if (at) at.n++;
    else out.push({ key, n: 1 });
  }
  return { kinds: out, money: kinds.some((k) => MONEY_KINDS.has(k)) };
}
