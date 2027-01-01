/**
 * «Подключить Thumbtack» (#5582, docs/market/thumbtack-leads.md; DS §8.14): pure rules of the screen. The contractor pastes
 * one link into Thumbtack's «Create a webhook» page; the screen says «Работает» only by the server's mark that something came
 * by that link (public.intake_signals, #5588) — never by a press.
 */
import { INTAKE_URL } from "@/cloud/intake";
import type { IntakeEndpoint, IntakeEvent, IntakeSignal, OldLink } from "./intakeSettings";

export const THUMBTACK_PAGE = "https://www.thumbtack.com/pro/webhooks/create";
/** after this long without anything: «Лид пока не пришёл» with what to check (the checking goes on) */
export const WAIT_MS = 2 * 60_000;
/** how often the screen asks the server while it waits */
export const POLL_MS = 4_000;
/** this many days without a lead — «Последний лид N дней назад», «Не приходят? Проверить» */
export const STALE_DAYS = 14;

/** what stays on the phone until the first request comes by the new link */
export interface SavedLink {
  endpointId: string;
  token: string;
  /** when Thumbtack was last opened from here (ms); none — not yet */
  openedAt?: number;
  /** the newest signal of this way in when the link was made: a newer one is the new link's (or, after «a new link», may be the old one's) */
  baseline?: string;
}

export const webhookLink = (token: string) => `${INTAKE_URL}/${token}`;
/** the row shows the start and the end of the link: the end is what a person compares */
export const LINK_TAIL = 9;

/** the company's source «Thumbtack»: its webhooks are this screen's, the others are Zapier's (intake.tsx) */
export const thumbtackSource = <S extends { id: string; name: string }>(sources: readonly S[]): S | undefined =>
  sources.find((s) => s.name.trim().toLowerCase() === "thumbtack");

export const thumbtackEndpoints = (eps: readonly IntakeEndpoint[], sourceId: string | undefined) =>
  eps.filter((e) => e.kind === "webhook" && e.sourceId === sourceId);

const time = (iso: string | undefined) => (iso ? Date.parse(iso) : 0);

/** the newest signal among these ways in (`ids` null — any: the office cannot read the ways in, T112) */
export function latestSignal(signals: readonly IntakeSignal[], ids: readonly string[] | null, kind?: IntakeSignal["kind"]): IntakeSignal | undefined {
  let best: IntakeSignal | undefined;
  for (const s of signals) {
    if ((ids && !ids.includes(s.endpointId)) || (kind && s.kind !== kind)) continue;
    if (!best || time(s.at) > time(best.at)) best = s;
  }
  return best;
}

/** something came after the moment kept in `baseline` (none — anything at all) */
export const cameSince = (latest: IntakeSignal | undefined, baseline: string | undefined): latest is IntakeSignal =>
  !!latest && time(latest.at) > time(baseline);

/** a way in as the screen judges it: when its link was made anew and what became of the link before (owner / admin only) */
export interface Way {
  id: string;
  rotatedAt?: string;
  old: OldLink["state"];
}

/** the signal is of the present link: nothing says otherwise (the office has no `rotatedAt`), or it came after the link was made */
const afterRotation = (s: IntakeSignal, ways: readonly Way[]) => {
  const at = ways.find((w) => w.id === s.endpointId)?.rotatedAt;
  return !at || time(s.at) > time(at);
};

/** the first request by the saved link has come (not by the link before it): the link is not kept any longer */
export const linkSpent = (saved: SavedLink, signals: readonly IntakeSignal[], ways: readonly Way[]) =>
  signals.some((s) => s.endpointId === saved.endpointId && !s.byOldLink && afterRotation(s, ways) && cameSince(s, saved.baseline));

export type Phase = "start" | "wait" | "fail";
export const phaseOf = (openedAt: number | undefined, now: number): Phase => (!openedAt ? "start" : now - openedAt >= WAIT_MS ? "fail" : "wait");

/** whole days since the last lead, when it is long enough to say so; null — fine, or no lead has come yet */
export function staleDays(lastLeadAt: string | undefined, now: number): number | null {
  if (!lastLeadAt) return null;
  const d = Math.floor((now - time(lastLeadAt)) / 86_400_000);
  return d >= STALE_DAYS ? d : null;
}

/** the newest request of these ways in that became a lead — its name and card for «Последний лид» */
export function lastLeadEvent(events: readonly IntakeEvent[], ids: readonly string[] | null): IntakeEvent | undefined {
  return events
    .filter((e) => e.leadId && (!ids || ids.includes(e.endpointId)))
    .sort((a, b) => time(b.at) - time(a.at))[0];
}

/**
 * The state of the connection, the worst first:
 * `dead` — the link before ended and nothing came by the new one; `unreadable` — what came was not understood, never «Работает»;
 * `viaOld` — leads come by the link before; `renew` — «a new link» was made and the one before still works; `stale`, `working`;
 * `off` — nothing has come by a present link.
 */
export type Health = "dead" | "unreadable" | "viaOld" | "renew" | "stale" | "working" | "off";

export interface Connection {
  health: Health;
  /** the way in the state is about: its new link is the one to paste */
  wayId?: string;
  /** the newest signal of these ways in */
  latest?: IntakeSignal;
}

/** `ways` — the company's Thumbtack ways in (empty for the office, which judges by the signals alone: `all`) */
export function connectionOf(x: { ways: readonly Way[]; signals: readonly IntakeSignal[]; all?: boolean; stale: boolean }): Connection {
  const ids = x.all ? null : x.ways.map((w) => w.id);
  const latest = latestSignal(x.signals, ids);
  const dead = x.ways.find((w) => w.old === "expired");
  if (dead) return { health: "dead", wayId: dead.id, latest };
  const current = !!latest && (!!latest.byOldLink || afterRotation(latest, x.ways));
  if (latest?.kind === "unknown" && current) return { health: "unreadable", wayId: latest.endpointId, latest };
  // the link before is over for good (`none`): a mark of it is of the past
  if (latest?.byOldLink && x.ways.find((w) => w.id === latest.endpointId)?.old !== "none") return { health: "viaOld", wayId: latest.endpointId, latest };
  // a way in that has been used, its link made anew, nothing by the new one yet
  const renew = x.ways.find((w) => w.old === "works" && x.signals.some((s) => s.endpointId === w.id) && !x.signals.some((s) => s.endpointId === w.id && !s.byOldLink && afterRotation(s, x.ways)));
  if (renew) return { health: "renew", wayId: renew.id, latest };
  const connected = x.signals.some((s) => (!ids || ids.includes(s.endpointId)) && s.kind !== "unknown" && afterRotation(s, x.ways));
  return { health: connected ? (x.stale ? "stale" : "working") : "off", wayId: latest?.endpointId, latest };
}
/** the states where a link must be at hand to paste (made when there is none) */
export const needsLink = (h: Health) => h === "off" || h === "dead" || h === "viaOld" || h === "renew";
