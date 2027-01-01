/**
 * #5505 п.1 (founder 26.12: «под своим же логином… почему он мне это говорит?»): the server refused a save of an estimate because another
 * version is there. A card asks the person only when two versions made by hand really differ:
 * - the app's own recount — the server's version stays, no card (the recount runs again over it);
 * - a write of the drawing (nobody typed a thing in the estimate) — the server's version stays, no card, but the drawing is NOT in it: `behind`,
 *   the measurement is marked so (ModuleDef.behind) and «Обновить смету» stands on every device until it is pressed; signed meanwhile — a card;
 * - the same estimate on both sides — no card;
 * - the server has only the app's recount over the very version this edit was made from — the edit goes over it (the recount runs again).
 * Also what differs between two versions, for the choice. Pure: test/estimateConflict.test.ts.
 */
import type { Op } from "@/cloud/ops";
import { nameHidden } from "@/features/estimateDoc";
import type { DeviceKind } from "./deviceKind";
import type { DB, Estimate, EstimateBase, EstimateDoc } from "./types";
import type { RejectedOp } from "./outboxRejected";

type SaveOp = Extract<Op, { k: "estimate.save" }>;
type Doc = EstimateDoc;
type Line = Doc["options"][number]["lines"][number];
export type Costs = Record<string, number>;

/** the estimate on the server right now (cloud/ops estimateOnServer); `costs` — absent: this person does not see them */
export interface TheirEstimate {
  status: string;
  title: string;
  base: EstimateBase;
  doc: Doc | null;
  costs?: Costs;
}

const sameBase = (a: EstimateBase | undefined, b: EstimateBase | undefined) => !!a && !!b && a.versionId === b.versionId && a.rowVersion === b.rowVersion;

/** the mark of the save that made this document — none when an older build saved it since (it carries the mark along, with a save time of its own) */
export const savedOnOf = (doc: Doc | null | undefined) => (doc?.savedOn && doc.savedAt && doc.savedOn.at === doc.savedAt ? doc.savedOn : undefined);

/** put into the document as it goes to the server: where it was saved, by whom (a person or the app itself), over which version */
export const withSavedOn = (doc: Doc, on: DeviceKind, base: EstimateBase | undefined, auto?: true): Doc => {
  const { savedOn: _was, ...rest } = doc;
  return doc.savedAt ? { ...rest, savedOn: { at: doc.savedAt, on, ...(auto ? { auto, ...(base ? { from: base } : {}) } : {}) } } : rest;
};

/** what is done with a refused save: `drop` — the server's version stays, nothing said; `retry` — again, over the version there; `behind` — the
 *  server's version stays and the drawing is marked as not in it; `wait` — the drawing's save, and the server's version is not read yet: asked
 *  again (a few times — the caller's count — then a card); `card` — the person chooses. `here` — the estimate as this phone has it */
export function settleConflict(op: SaveOp, theirs: TheirEstimate | null, here?: { status: Estimate["status"]; sentAt?: string | undefined; lastSentAt?: string | undefined }): "drop" | "retry" | "behind" | "wait" | "card" {
  if (op.auto) return "drop";
  // signed meanwhile: «Обновить смету» does nothing to a signed estimate — the card, with the copy
  const signed = theirs?.status === "approved" || theirs?.status === "awaiting_countersign";
  const ask = op.drawing && !signed ? "behind" : "card";
  // not known what is there. The client has had it — it may be signed by now, «behind» would say nothing: the card
  if (!theirs?.doc) return op.drawing && here?.status === "draft" && !here.sentAt && !here.lastSentAt ? "wait" : "card";
  const mark = savedOnOf(theirs.doc);
  if (theirs.status === "draft" && mark?.auto && sameBase(mark.from, op.base)) return "retry";
  return sameEstimate(diffEstimates({ title: op.title, doc: op.doc, costs: op.costs }, { title: theirs.title, doc: theirs.doc, costs: theirs.costs })) ? "drop" : ask;
}

/* ---------- what differs ---------- */
export interface LineSaid { qty: string; unit: string; unitPriceCents: number }
export interface LineDiff { name: string; option?: string; mine?: LineSaid; theirs?: LineSaid }
/** what else differs, not line by line */
export type OtherDiff = "title" | "settings" | "words" | "layout" | "costs" | "pages";
export interface EstimateDiff { lines: LineDiff[]; other: OtherDiff[] }
interface Side { title: string; doc: Doc; costs?: Costs }

export const sameEstimate = (d: EstimateDiff): boolean => !d.lines.length && !d.other.length;

/** a value with its keys in one order and nothing empty: the server's jsonb gives them back in its own */
const plain = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(plain) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null && x !== false && x !== "").sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, plain(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const num = (q: unknown) => String(Number(q));
const said = (l: Line): LineSaid => ({ qty: num(l.quantity), unit: l.unit, unitPriceCents: l.unitPriceCents });
const words = (l: Line) => ({ n: l.name, d: l.description, g: l.group, u: l.unit, o: l.optional, s: l.optional ? l.selected : undefined, h: nameHidden(l), c: l.catalogItemId, np: !!(l as { source?: { noPrice?: unknown } }).source?.noPrice });
const title = (s: string) => Array.from(s ?? "").slice(0, 500).join("");
/** where the line stands: its section's title and its place among the lines (two of one name are told apart by their figures) — said only when
 *  nothing about the line itself differs */
const places = (o: Doc["options"][number]) => ({
  name: o.name, rec: o.recommended, sections: (o.sections ?? []).map((x) => ({ t: x.title, k: x.kind, p: o.sections!.findIndex((y) => y.id === x.parentId) })),
  lines: o.lines.map((l) => [l.name, num(l.quantity), l.unitPriceCents, (o.sections ?? []).findIndex((x) => x.id === l.sectionId)]),
});

/** the lines of two options, each with its pair: the same line, else one of the same name (two devices may have added the same thing) */
function pairs(mine: readonly Line[], theirs: readonly Line[]): [Line | undefined, Line | undefined][] {
  const left = [...theirs];
  const take = (f: (l: Line) => boolean) => {
    const i = left.findIndex(f);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };
  const byId = new Map(mine.map((l) => [l.id, take((x) => x.id === l.id)]));
  const out = mine.map((l): [Line | undefined, Line | undefined] => [l, byId.get(l.id) ?? take((x) => x.name === l.name && x.group === l.group && x.unit === l.unit)]);
  return [...out, ...left.map((l): [undefined, Line] => [undefined, l])];
}

/** #5555: the pages of two versions without those the app makes itself from the drawing and the lines (they have a `photo`), and without the older build's page in the same place:
 *  nobody typed them, the version that stays gets its own anew */
function typedPages(a: Doc, b: Doc): [unknown, unknown] {
  const all = [a, b].map((d) => (Array.isArray(d.pages) ? d.pages : [])), made = new Set(all.flat().flatMap((p) => (p?.photo ? [p.id] : [])));
  return all.map((ps) => ps.filter((p) => !made.has(p?.id))) as [unknown, unknown];
}
/** how the client is shown the drawing, when a person chose it; the source alone the app wrote itself */
const pageChoice = (d: Doc) => (d.drawingPage ? [d.drawingPage, d.drawingSource] : []);

export function diffEstimates(mine: Side, theirs: Side): EstimateDiff {
  const lines: LineDiff[] = [];
  const other = new Set<OtherDiff>();
  if (title(mine.title) !== title(theirs.title)) other.add("title");
  const { discount: d1, tax: t1, deposit: p1, caHic: h1 } = mine.doc.settings;
  const { discount: d2, tax: t2, deposit: p2, caHic: h2 } = theirs.doc.settings;
  // a tax that is off says nothing, whatever rate stands in it
  if (!same([d1, t1.enabled ? t1 : 0, p1, h1], [d2, t2.enabled ? t2 : 0, p2, h2])) other.add("settings");
  if ((mine.doc.note ?? "") !== (theirs.doc.note ?? "") || (mine.doc.terms ?? null) !== (theirs.doc.terms ?? null)) other.add("words");
  if (!same(...typedPages(mine.doc, theirs.doc)) || !same(pageChoice(mine.doc), pageChoice(theirs.doc))) other.add("pages");
  const many = Math.max(mine.doc.options.length, theirs.doc.options.length) > 1;
  if (mine.doc.options.length !== theirs.doc.options.length) other.add("layout");
  for (let i = 0; i < Math.max(mine.doc.options.length, theirs.doc.options.length); i++) {
    const a = mine.doc.options[i], b = theirs.doc.options[i];
    const before = lines.length;
    for (const [m, t] of pairs(a?.lines ?? [], b?.lines ?? [])) {
      const l = (m ?? t)!;
      const at = { name: l.name.trim() || "—", ...(many ? { option: (a ?? b)!.name.trim() || `#${i + 1}` } : {}) };
      if (!m || !t) lines.push({ ...at, ...(m ? { mine: said(m) } : {}), ...(t ? { theirs: said(t) } : {}) });
      else if (num(m.quantity) !== num(t.quantity) || m.unitPriceCents !== t.unitPriceCents || !same(words(m), words(t))) lines.push({ ...at, mine: said(m), theirs: said(t) });
      // the costs — only when both sides are known (who does not see them has none here)
      else if (theirs.costs && mine.costs && (mine.costs[m.id] ?? null) !== (theirs.costs[t.id] ?? null)) other.add("costs");
    }
    if (lines.length === before && a && b && !same(places(a), places(b))) other.add("layout");
  }
  return { lines, other: [...other] };
}

export const costsIn = (doc: Doc): Costs => Object.fromEntries(doc.options.flatMap((o) => o.lines.flatMap((l) => (l.unitCostCents === undefined ? [] : [[l.id, l.unitCostCents]]))));

type Card = Pick<RejectedOp, "reason" | "href" | "estimateEdit">;
/** the server's version is not read yet: the phone still has the one the edits were made from (or the edits themselves) — nothing to compare or name */
export function unreadVersion(db: Pick<DB, "estimates">, r: Card): boolean {
  const e = r.reason === "estimate_changed_meanwhile" ? db.estimates.find((x) => r.href === `/estimate/${x.id}`) : undefined;
  return !!e && (!!e.unread || sameBase(r.estimateEdit?.base, e.serverVersion));
}

/** the card «изменили, пока ваши правки ждали» of an estimate that is on the phone: its two versions; null — another card, or nothing to compare with */
export function conflictOf(db: Pick<DB, "estimates">, r: Card, seesCosts: boolean) {
  if (r.reason !== "estimate_changed_meanwhile" || !r.estimateEdit?.doc?.settings) return null;
  const theirs = db.estimates.find((e) => r.href === `/estimate/${e.id}`);
  if (!theirs?.doc || unreadVersion(db, r)) return null;
  const side = (t: string, doc: Doc, costs: Costs | undefined): Side => ({ title: t, doc, ...(seesCosts && costs ? { costs } : {}) });
  return { theirs, diff: diffEstimates(side(r.estimateEdit.title, r.estimateEdit.doc, r.estimateEdit.costs), side(theirs.title, theirs.doc, costsIn(theirs.doc))) };
}

/** after a read of the company: the cards whose edits are in the estimate already say nothing any more; the same array when none goes */
export function withoutSettled(list: readonly RejectedOp[], db: Pick<DB, "estimates">, seesCosts: boolean): readonly RejectedOp[] {
  const over = (r: RejectedOp) => {
    const c = conflictOf(db, r, seesCosts);
    return !!c && sameEstimate(c.diff);
  };
  return list.some(over) ? list.filter((r) => !over(r)) : list;
}

/** #5505: why the estimate must not go to the client now: `card` — the person's edits were refused and he has not chosen yet; `unread` — a save
 *  was refused and the server's version is not on the screen yet; `queue` — his save is not on the server. The link opens the SERVER's version:
 *  sent now, the client would get another estimate than the sum the person sees. null — send. `queued`, `cards` — this person's own */
export type SendHold = "card" | "unread" | "queue" | null;
export function sendHold(db: Pick<DB, "estimates">, cards: readonly RejectedOp[], queued: readonly { op: Op }[], id: string): SendHold {
  if (cardOfEstimate(cards, id)) return "card";
  if (db.estimates.find((e) => e.id === id)?.unread) return "unread";
  return queued.some((x) => x.op.k === "estimate.save" && x.op.id === id) ? "queue" : null;
}
export const cardOfEstimate = (cards: readonly RejectedOp[], id: string) => cards.find((r) => r.kind === "estimate.save" && !!r.estimateEdit && r.href === `/estimate/${id}`);
