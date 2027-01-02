/**
 * «Подключить Thumbtack» (#5582, docs/market/thumbtack-leads.md; DS §8.14): pure rules of the screen. The contractor pastes
 * one link into Thumbtack's «Create a webhook» page; the screen says «Работает» only by the server's mark that something came
 * by that link (public.intake_signals, #5588) — never by a press.
 */
import { INTAKE_URL } from "@/cloud/intake";
import { getZone, zonedFormat } from "./zone";
import type { IntakeEndpoint, IntakeEvent, IntakeSignal, OldLink } from "./intakeSettings";

/** Thumbtack's pages, in one place. `create` — connecting; `hooks` — the list of webhooks (opens without the number of a profile): there one is opened to
 *  change its link, and there, once a business is chosen, is «Test your webhooks» (#5663) */
export const THUMBTACK_PAGES = {
  create: "https://www.thumbtack.com/pro/webhooks/create",
  hooks: "https://www.thumbtack.com/pro/webhooks/list",
} as const;
/** after this long without anything: «Лид пока не пришёл» with what to check (the checking goes on) */
export const WAIT_MS = 2 * 60_000;
/** how often the screen asks the server while it waits */
export const POLL_MS = 4_000;
/** this many days without a lead — «Последний лид N дней назад» */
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

/** a way in made by this screen: the server's mark, given when it was made (`made_for`). A key made for Zapier with the source «Thumbtack» has none and stays in «Приём заявок» */
export const isPageWay = (e: Pick<IntakeEndpoint, "kind" | "madeFor">) => e.kind === "webhook" && e.madeFor === "thumbtack";

/** a way in of this screen nothing has ever come by: «one more profile» takes it, no second one is made. The one whose link is on this phone — first */
export const spareWay = <E extends Pick<IntakeEndpoint, "id" | "kind" | "madeFor" | "enabled">>(ways: readonly E[], signals: readonly IntakeSignal[], savedId?: string): E | undefined => {
  const spare = ways.filter((e) => isPageWay(e) && e.enabled && !signals.some((s) => s.endpointId === e.id));
  return spare.find((e) => e.id === savedId) ?? spare[0];
};

/** the last characters of a link, as the server keeps them; the word joiner keeps «…a1b2» on one line */
export const linkEnd = (e: Pick<IntakeEndpoint, "tokenHint"> | undefined) => (e?.tokenHint ? `\u2060${e.tokenHint}` : "");

/** «12/31»: the day of a link in a short line, on the company's calendar */
const LINK_DAY: Intl.DateTimeFormatOptions = { month: "numeric", day: "numeric" };
export const linkDay = (iso: string) => zonedFormat(getZone(), LINK_DAY).format(new Date(iso));

/**
 * What the question before «a new link» says. `keepOld` — the link before works until the new one does, but the server keeps one such link only
 * (intake_endpoint_rotate): when one is kept already, working or over, the present link stops at once.
 */
export const newLinkAsk = (old: OldLink["state"], keepOld: boolean) =>
  !keepOld ? ({ text: "tt.newAskText", danger: true } as const) : old === "none" ? ({ text: "tt.lostAskText", danger: false } as const) : ({ text: "tt.lastAskText", danger: true } as const);

/** the link kept on the phone is the present link of this way in (the server keeps its last characters) */
export const linkFits = (saved: SavedLink | null, e: Pick<IntakeEndpoint, "id" | "tokenHint">): saved is SavedLink =>
  !!saved && saved.endpointId === e.id && !!e.tokenHint && saved.token.endsWith(e.tokenHint);

/** a link is made by itself only when the server has just said the company has no way in of this screen, and nothing was refused */
export const mayMakeLink = (x: { director: boolean; loaded: boolean; failed: boolean; refused: boolean; online: boolean; ways: number }) =>
  x.director && x.loaded && !x.failed && !x.refused && x.online && x.ways === 0;

/** why the server did not make a link */
export function refusalKey(message: string): "tt.no.limit" | "tt.no.forbidden" | "tt.no.offline" | "tt.no.server" {
  if (/too many ways/i.test(message)) return "tt.no.limit";
  if (/forbidden|permission/i.test(message)) return "tt.no.forbidden";
  if (/fetch|network|offline/i.test(message)) return "tt.no.offline";
  return "tt.no.server";
}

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

/** a way in as the screen judges it: on or off, when its link was made anew and what became of the link before */
export interface Way {
  id: string;
  rotatedAt?: string;
  old: OldLink["state"];
  enabled: boolean;
}

/** the signal is of the present link: it came after the link was made */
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
 * `disabled` — every way in is switched off; `dead` — the link before ended, nothing came by the new one and no other way in works;
 * `unreadable` — what came was not understood; `viaOld` — leads come by the link before; `renew` — «a new link» was made and the one
 * before still works; `noLead` — only messages or reviews have come, no lead and no test of one: not «Работает»; `stale`, `working`;
 * `off` — nothing has come by a present link.
 */
export type Health = "disabled" | "dead" | "unreadable" | "viaOld" | "renew" | "noLead" | "stale" | "working" | "off";

export interface Connection {
  health: Health;
  /** the way in the state is about */
  wayId?: string;
  /** the newest signal of these ways in */
  latest?: IntakeSignal;
}

/** the ways in leads can come by now: switched on, the link before not over. None such — all of them: the state is about what is broken */
export const liveWays = (ways: readonly Way[]): readonly Way[] => {
  const live = ways.filter((w) => w.enabled && w.old !== "expired");
  return live.length ? live : ways;
};

/** `ways` — the company's ways in made by this screen (the office cannot read them and is told nothing of the state) */
export function connectionOf(x: { ways: readonly Way[]; signals: readonly IntakeSignal[]; stale: boolean; /** a lead has come by these ways in (the journal) */ led?: boolean }): Connection {
  let on = x.ways.filter((w) => w.enabled);
  if (x.ways.length && !on.length) return { health: "disabled", wayId: x.ways[0]!.id, latest: latestSignal(x.signals, x.ways.map((w) => w.id)) };
  const understoodBy = (ws: readonly Way[]) => x.signals.filter((s) => s.kind !== "unknown" && ws.some((w) => w.id === s.endpointId) && afterRotation(s, ws));
  const dead = on.find((w) => w.old === "expired");
  if (dead && !understoodBy(on.filter((w) => w.old !== "expired")).length) return { health: "dead", wayId: dead.id, latest: latestSignal(x.signals, on.map((w) => w.id)) };
  // another one works: the state is about it, however late the last lead by the one that is over came (that one is said apart, `brokenWays`)
  on = [...liveWays(on)];
  const latest = latestSignal(x.signals, on.map((w) => w.id));
  const understood = understoodBy(on);
  const of = on.find((w) => w.id === latest?.endpointId);
  if (latest?.kind === "unknown" && (latest.byOldLink || afterRotation(latest, on))) return { health: "unreadable", wayId: latest.endpointId, latest };
  // the link before is over: a mark of it is of the past
  if (latest?.byOldLink && of?.old === "works") return { health: "viaOld", wayId: latest.endpointId, latest };
  // a way in that has been used, its link made anew, nothing by the new one yet
  const renew = on.find((w) => w.old === "works" && x.signals.some((s) => s.endpointId === w.id) && !x.signals.some((s) => s.endpointId === w.id && !s.byOldLink && afterRotation(s, on)));
  if (renew) return { health: "renew", wayId: renew.id, latest };
  // a link stopped at once and made anew («Новая ссылка»): until the first request by it this way in is to be set up again
  const cut = on.find((w) => w.rotatedAt && w.old === "none" && x.signals.some((s) => s.endpointId === w.id) && !x.signals.some((s) => s.endpointId === w.id && afterRotation(s, on)));
  if (cut) return { health: "off", wayId: cut.id, latest };
  if (!understood.length) return { health: "off", wayId: latest?.endpointId, latest };
  if (!x.led && !understood.some((s) => s.kind === "lead" || s.kind === "other")) return { health: "noLead", wayId: latest?.endpointId, latest };
  return { health: x.stale ? "stale" : "working", wayId: latest?.endpointId, latest };
}
/**
 * The ways in that used to bring something and bring nothing now — switched off, or the link before is over and nothing came by the new one — and are
 * not the one the state is about (`aboutId`): a way in that works does not hide them.
 */
export const brokenWays = (ways: readonly Way[], signals: readonly IntakeSignal[], aboutId?: string): Way[] =>
  ways.filter((w) => w.id !== aboutId && (!w.enabled || w.old === "expired") && signals.some((s) => s.endpointId === w.id));

/** the states where the new link is to be pasted */
export const needsLink = (h: Health) => h === "off" || h === "dead" || h === "viaOld" || h === "renew";
