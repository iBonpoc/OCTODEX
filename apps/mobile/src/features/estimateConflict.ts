/**
 * #5505 п.1: the words of the choice between two versions of an estimate — who changed it and when, what each version is, what becomes of the
 * other one. Only what the server knows: no author, no time, no device — said plainly without them. Pure: test/estimateConflict.test.ts.
 */
import type { DB, Estimate } from "@/data/types";
import type { DeviceKind } from "@/data/deviceKind";
import { conflictOf, sameEstimate, unreadVersion, type EstimateDiff, type LineSaid, type OtherDiff } from "@/data/estimateConflict";
import type { RejectedOp } from "@/data/outboxRejected";
import type { DictKey } from "@/i18n";
import { summarize } from "./estimateDoc";

type T = (k: DictKey, p?: Record<string, string | number>) => string;
export interface Fmt { t: T; money: (cents: number) => string; time: (iso: string) => string; day: (iso: string) => string; today: (iso: string) => boolean }

/** the author, when he is known and what he made is still what is there: a sent version was written once more by the sending */
type Who = { kind: "youWeb" | "youApp" | "you" | "none" | "sent" | "signed" } | { kind: "name"; who: string };
export function whoChanged(db: Pick<DB, "me" | "members">, e: Pick<Estimate, "status" | "lastSave">): Who {
  if (e.status === "approved" || e.status === "awaiting_countersign") return { kind: "signed" };
  if (e.status !== "draft") return { kind: "sent" };
  const s = e.lastSave;
  if (!s) return { kind: "none" };
  if (s.by === db.me) return { kind: s.on === "web" ? "youWeb" : s.on === "app" ? "youApp" : "you" };
  const m = db.members.find((x) => x.id === s.by);
  return m?.name && m.name !== "—" ? { kind: "name", who: m.name } : { kind: "none" };
}

/** the card's one line («Главная», «Требует действия», «Профиль»): who, without the time; #5432 — which lead of the pack stayed in the list */
export function conflictLabel(db: Pick<DB, "me" | "members" | "estimates"> & Partial<Pick<DB, "leads">>, r: RejectedOp): { key: DictKey; params?: { who: string } } | null {
  if (r.kind === "trash.put") {
    const who = db.leads?.find((x) => r.href === `/lead/${x.id}`)?.name.trim();
    return who ? { key: "c5432.sel.stays", params: { who } } : null;
  }
  const e = r.reason === "estimate_changed_meanwhile" && r.estimateEdit ? db.estimates.find((x) => r.href === `/estimate/${x.id}`) : undefined;
  if (!e) return null;
  const w: Who = unreadVersion(db, r) ? { kind: "none" } : whoChanged(db, e);
  return { key: `c5526.card.${w.kind}` as DictKey, ...(w.kind === "name" ? { params: { who: w.who } } : {}) };
}

/** «Вы изменили смету в браузере в 3:42 PM»; `editing` — said in the open editor (its edits do not wait to be sent) */
export function changedTitle(db: Pick<DB, "me" | "members">, e: Pick<Estimate, "status" | "lastSave" | "sentAt" | "approval">, f: Fmt, editing = false): string {
  const w = whoChanged(db, e);
  const at = w.kind === "sent" ? e.sentAt : w.kind === "signed" ? e.approval?.at : w.kind === "none" ? undefined : e.lastSave?.at;
  const when = !at ? "" : f.today(at) ? f.t("c5526.when.today", { time: f.time(at) }) : f.t("c5526.when.day", { day: f.day(at), time: f.time(at) });
  const key = w.kind === "none" && editing ? "c5526.title.open" : `c5526.title.${w.kind}`;
  return f.t(key as DictKey, { when, ...(w.kind === "name" ? { who: w.who } : {}) }).replace(/ +/g, " ").replace(/ ([:,.])/g, "$1").trim();
}

export interface ConflictView {
  title: string;
  theirs: { name: string; sum?: string };
  mine: { name: string; sum?: string };
  /** «Labor» · «В браузере: 80 hr × $9.00», under it «На этом телефоне: 84 hr × $9.00» */
  rows: { name: string; text: string }[];
  more: number;
  /** «Ещё различаются: …» */
  other?: string;
  /** what becomes of the other version */
  after: string;
  keep: string;
  take: string;
  /** may the edits go over the version there (a draft); else — a copy */
  takes: boolean;
}

const ROWS_MAX = 5;
const OTHER: Record<OtherDiff, DictKey> = { title: "c5526.other.title", settings: "c5526.other.settings", words: "c5526.other.words", layout: "c5526.other.layout", costs: "c5526.other.costs", pages: "c5526.other.pages" };

export function conflictView(db: Pick<DB, "me" | "members" | "estimates">, r: RejectedOp, here: DeviceKind, seesCosts: boolean, f: Fmt, editing = false): (ConflictView & { diff: EstimateDiff; e: Estimate }) | null {
  const c = conflictOf(db, r, seesCosts);
  if (!c || sameEstimate(c.diff)) return null;
  const { t } = f;
  const e = c.theirs;
  const w = whoChanged(db, e);
  const title = changedTitle(db, e, f, editing);
  // in the editor the person goes on with a sent estimate as with any edit of it: a new version (a signed one never comes here — its own question)
  const takes = editing || (e.status === "draft" && !!e.serverVersion);
  // «в браузере» is a word for the other place only when this is not a browser too
  const theirPlace = w.kind === "youWeb" && here !== "web" ? "web" : w.kind === "youApp" && here !== "app" ? "app" : "now";
  const name = { theirs: t(`c5526.at.${theirPlace}` as DictKey), mine: t(here === "app" ? "c5526.at.phone" : "c5526.at.device") };
  const priced = !e.pricesHidden && !e.moneyHidden;
  const say = (l: LineSaid | undefined) => (l ? `${l.qty} ${l.unit}${priced ? ` × ${f.money(l.unitPriceCents)}` : ""}` : t("c5526.noLine"));
  return {
    title, e, diff: c.diff, takes,
    theirs: { name: name.theirs, ...(priced ? { sum: f.money(e.totalCents) } : {}) },
    mine: { name: name.mine, ...(priced ? { sum: f.money(summarize(r.estimateEdit!.doc).totalCents) } : {}) },
    rows: c.diff.lines.slice(0, ROWS_MAX).map((l) => ({
      name: l.option ? `${l.name} · ${l.option}` : l.name,
      // the same words on both sides: the text, the section or the add-on mark differs, not the figures
      text: l.mine && l.theirs && say(l.mine) === say(l.theirs) ? t("c5526.lineWords") : `${name.theirs}: ${say(l.theirs)}\n${name.mine}: ${say(l.mine)}`,
    })),
    more: Math.max(0, c.diff.lines.length - ROWS_MAX),
    ...(c.diff.other.length ? { other: t("c5526.other", { what: c.diff.other.map((x) => t(OTHER[x])).join(", ") }) } : {}),
    after: t(!takes ? (w.kind === "signed" ? "c5526.afterSigned" : "c5526.afterSent") : e.status === "draft" ? "c5526.after" : "c5526.afterNew"),
    keep: t(`c5526.keep.${theirPlace}` as DictKey),
    take: takes ? t(here === "app" ? "c5526.take.phone" : "c5526.take.device") : t("c5526.copy"),
  };
}
