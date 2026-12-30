/**
 * #5522: the work changed after the client signed → the lines of the change order and its sum (the founder's answer to question 51: with the estimate's
 * discount, the whole sum; «Оставить за материалы» is what a person puts). A module says how much more or less of each of its parts there is; here it
 * meets the signed estimate: whose price, what the client took, what was agreed since. The money is the engine's (signedChange.ts). Pure; no screen.
 */
import { dec, keptBack, lineTotal, partChange, ppmToPctText, signedChangeTotals, taxRatePpm, type CustomLine, type LineGroup, type Moved, type PartChange, type PartMoves, type ThingsNow } from "@octo/estimating-engine";
import { changeOrderCount, changeOrderTax, coNameOf, coUnitOf } from "@/data/changeOrders";
import { docLanguageFor } from "@/data/people";
import type { ChangeOrder, ChangeOrderLine, ChangeOrderMade, DB, Estimate, ID } from "@/data/types";
import { tFor } from "@/i18n/translate";
import type { JobMaterialRow } from "@/features/jobMaterials";

/** a module's part: how much more (> 0) or less (< 0) of it there is than before the edit */
export interface SignedPart {
  module: string;
  /** the module's document it is counted from (a measurement) and its key there: the lines of the estimate are found by them */
  of: ID;
  key: string;
  /** «all» — nothing of it is left: whatever number was signed goes */
  change: string | "all";
  /** …by whose it is (the engine's: what is put back comes as it went) */
  moves: PartMoves;
  /** the document as signed had it: with no line in the estimate a person took it out, and it stays out */
  had: boolean;
  /** the signed document, counted now, does not repeat what was signed (the settings changed since), or it is not here to be counted */
  recounted?: true;
  /** a part the estimate has no line of: as the price list has it today */
  fresh?: { name: string; unit: string; group: LineGroup; unitPriceCents: number; noPrice?: true; unitCostCents?: number; catalogItemId?: ID };
  /** how much of it the things taken off had: for a document of $0 — other things, the same money */
  swapped?: string;
}
export interface SignedEdit {
  parts: SignedPart[];
  /** the things taken off and put on, by the module's document */
  out: { of: ID; ids: ID[] }[];
  in: { of: ID; ids: ID[] }[];
  /** put on now, was in the signed document, and no change took it off: it is not known how it went (the drawing was changed without the client) */
  unknown?: ID[];
  module: string;
}

/** why a line is to be looked at before the client is asked */
export type SignedCheck = "recounted" | "by_hand" | "today" | "no_price" | "how_it_went";
/** a part that changed and is not in the document: no line of it in the estimate, an extra the client did not take, its unit is another */
export interface SignedLeft { name: string; key: string; why: "no_line" | "not_taken" | "unit" }
export interface SignedChangeDoc {
  lines: ChangeOrderLine[];
  amountCents: number;
  taxCents: number;
  /** the most «Оставить за материалы» takes, before tax (0 — the change is no minus: it is not offered) */
  keepMaxCents: number;
  keptCents: number;
  checks: { lineId: string; why: SignedCheck }[];
  left: SignedLeft[];
  /** a price is to be put first */
  ready: boolean;
}

const madeOf = (l: CustomLine) => l.source as { module?: unknown; key?: unknown; measurementId?: unknown; unit?: unknown; gone?: unknown } | undefined;
const isPart = (m: ChangeOrderMade | undefined): m is Extract<ChangeOrderMade, { role: "part" }> => m?.role === "part";

/** the option the client signed: the approved one, or the only one */
const signedLines = (e: Estimate): CustomLine[] =>
  (e.doc?.options.find((o) => o.id === e.approval?.optionId) ?? (e.doc?.options.length === 1 ? e.doc.options[0] : undefined))?.lines ?? [];

/** the job's approved changes, the oldest first */
const agreedOf = (db: Pick<DB, "changeOrders">, jobId: ID): ChangeOrder[] =>
  (db.changeOrders ?? []).filter((c) => c.jobId === jobId && c.status === "approved").sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "") || (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.id.localeCompare(b.id));

/** the things the module's approved changes added to one of its documents, took off, and changed in place (`other`): now, and as they stood after each */
export function agreedThings(db: Pick<DB, "changeOrders">, jobId: ID, module: string, of: ID, each?: Map<ID, ThingsNow>): { in: Set<ID>; out: Set<ID>; other: Set<ID> } {
  const other = new Set<ID>();
  const now = { in: new Set<ID>(), out: new Set<ID>() };
  for (const c of agreedOf(db, jobId)) {
    const made = c.lines.flatMap((l) => (isPart(l.made) && l.made.module === module && l.made.of === of ? [l.made] : []));
    for (const [to, from] of [["out", "in"], ["in", "out"]] as const) for (const id of new Set(made.flatMap((m) => m[to] ?? []))) if (!now[from].delete(id)) now[to].add(id);
    // what stayed and was made longer or shorter: what came with it and what went is still its own
    const whole = new Set(made.flatMap((m) => [...(m.in ?? []), ...(m.out ?? [])]));
    for (const id of made.flatMap((m) => m.own ?? [])) if (!whole.has(id)) other.add(id);
    each?.set(c.id, { in: new Set([...now.in, ...other]), out: new Set([...now.out, ...other]) });
  }
  return { ...now, other };
}

/**
 * The document. `est` — the job's estimate as signed (its lines with what was chosen since: a module's own reading). `keepCents` — a person's number, 0 by
 * itself. null — the estimate is not here or no option of it is known to be signed, or a price did not come to this phone (never $0 for it).
 */
export function signedChangeDoc(db: DB, jobId: ID, est: Estimate, edit: SignedEdit, o: { keepCents?: number; costs?: boolean } = {}): SignedChangeDoc | null {
  const settings = est.doc?.settings, all = signedLines(est);
  const agreed = agreedOf(db, jobId);
  if (!settings || !all.length || agreed.some((c) => c.priceHidden)) return null;
  const t = tFor(docLanguageFor(db, { customerId: db.jobs.find((j) => j.id === jobId)?.customerId }));
  const taken = (l: CustomLine) => !l.optional || (est.approval ? (est.approval.addonIds ?? []).includes(l.id) : !!l.selected);
  const taxed = (g: LineGroup) => !!settings.tax?.enabled && !!settings.tax.groups[g];
  const ids = (list: SignedEdit["out"], of: ID) => list.find((x) => x.of === of)?.ids ?? [];

  /** what a person wrote off by hand since and did not put back, by item and by name: how much of the item the client still owes for */
  const byHand = (l: { catalogItemId?: ID; name: string }) => agreed.flatMap((c) => c.lines).filter((x) => !x.made && (!x.isOptional || x.selected)
    && (x.item && l.catalogItemId ? x.item.id === l.catalogItemId : coNameOf(x.name) === coNameOf(l.name))).reduce((a, x) => a[x.item?.out || x.unitPriceCents < 0 ? "plus" : "minus"](dec(x.quantity).abs()), dec(0));
  const room = new Map<string, ReturnType<typeof dec>>();

  interface Row { p: SignedPart; c: PartChange; name: string; unit: string; taxable: boolean; itemId?: ID; cost?: number; why: SignedCheck[] }
  const rows: Row[] = [];
  const left: SignedLeft[] = [];
  const swaps: Row[] = [];
  type Of = Pick<SignedPart, "module" | "of" | "key">;
  const linesOf = (p: Of) => all.filter((l) => { const s = madeOf(l); return s?.module === p.module && s.measurementId === p.of && s.key === p.key; });
  const sinceOf = (p: Of) => agreed.flatMap((c) => c.lines.map((l) => ({ ...l, doc: c.id }))).filter((l) => isPart(l.made) && l.made.module === p.module && l.made.of === p.of && l.made.key === p.key && !l.made.same && (!l.isOptional || l.selected));
  const lotsOf = (mine: CustomLine[]) => mine.filter((l) => taken(l) && Number(l.quantity) > 0).map((l) => ({ id: l.id, quantity: String(l.quantity), unitPriceCents: l.unitPriceCents }));
  const stood = new Map<string, Map<ID, ThingsNow>>();
  const stillOf = (m: Of) => { const k = JSON.stringify([m.module, m.of]), had = stood.get(k) ?? new Map<ID, ThingsNow>(); if (!stood.has(k)) agreedThings(db, jobId, m.module, m.of, stood.set(k, had).get(k)); return had; };
  const nowOf = (m: Of): ThingsNow => { const x = agreedThings(db, jobId, m.module, m.of); return { in: new Set([...x.in, ...x.other]), out: new Set([...x.out, ...x.other]) }; };
  const beforeOf = (since: ReturnType<typeof sinceOf>) => since.map((l) => ({
    quantity: l.item?.out || l.unitPriceCents < 0 || (isPart(l.made) && l.made.off) ? dec(l.quantity).neg().toString() : l.quantity, unitPriceCents: Math.abs(l.unitPriceCents), doc: l.doc,
    ...(isPart(l.made) ? { ...(l.made.line ? { id: l.made.line } : {}), ...(l.made.back ? { back: true } : {}), ...(l.made.own ? { things: l.made.own } : {}), still: stillOf(l.made).get(l.doc)! } : {}) }));

  // what the agreed changes kept for the materials, and how much of what they took off is back
  const keepOf = (c: ChangeOrder, sign: 1 | -1) => c.lines.filter((l) => l.made?.role === "keep" && l.unitPriceCents * sign > 0).reduce((a, l) => {
    const cents = lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents }) * sign;
    return l.taxable ? { ...a, taxable: a.taxable + cents } : { ...a, untaxed: a.untaxed + cents };
  }, { taxable: 0, untaxed: 0 });
  const kept = new Map(agreed.map((c) => [c.id, { kept: keepOf(c, 1), off: dec(0), back: dec(0) }] as [ID, { kept: { taxable: number; untaxed: number }; off: ReturnType<typeof dec>; back: ReturnType<typeof dec> }]).filter(([, x]) => x.kept.taxable + x.kept.untaxed > 0));
  const moved = (now: boolean): Moved => (m) => { const x = kept.get(m.doc); if (x && m.now === now) x[m.how] = x[m.how].plus(m.worth); };
  if (kept.size) for (const p of new Map(agreed.flatMap((c) => c.lines).flatMap((l) => (isPart(l.made) ? [[JSON.stringify([l.made.module, l.made.of, l.made.key]), l.made] as const] : []))).values()) partChange(lotsOf(linesOf(p)), beforeOf(sinceOf(p)), "0", { moved: moved(false), still: nowOf(p) });

  for (const p of edit.parts) {
    const mine = linesOf(p), since = sinceOf(p);
    const name = coNameOf(mine[0]?.name ?? since.at(-1)?.name ?? p.fresh?.name ?? "");
    const say = (why: SignedLeft["why"]) => { if (p.change === "all" || !dec(p.change).isZero()) left.push({ name, key: p.key, why }); };
    // hidden from the client: always $0, never in his document (what is bought follows the drawing)
    if (mine.length && mine.every((l) => l.clientVisible === false && l.unitPriceCents === 0)) continue;
    const signed = mine.filter((l) => taken(l) && Number(l.quantity) > 0);
    if (signed.some((l) => { const u = madeOf(l)?.unit; return u !== undefined && u !== l.unit; })) { say("unit"); continue; }
    if (!signed.length && !since.length && (mine.length || p.had || !p.fresh)) { say(mine.some((l) => !taken(l)) ? "not_taken" : "no_line"); continue; }
    const of = signed[0] ?? mine[0], group = of?.group ?? p.fresh?.group ?? "material";
    const unit = of?.unit ?? since.at(-1)?.item?.unit ?? since.at(-1)?.unit ?? p.fresh?.unit ?? "";
    const itemId = of?.catalogItemId ?? since.at(-1)?.item?.id ?? p.fresh?.catalogItemId;
    const cost = of ? of.unitCostCents : p.fresh?.unitCostCents;
    // its own line of the estimate says what is taxed: a copy of a line may be of another kind; a part the estimate has no line of — as it was agreed
    const row = (c: PartChange, why: SignedCheck[]): Row => {
      const own = all.find((l) => l.id === c.id);
      return { p, c, name: coNameOf(own?.name ?? name), unit, taxable: own ? taxed(own.group) : of || !since.length ? taxed(group) : !!since.at(-1)!.taxable, ...(itemId ? { itemId } : {}), ...(cost !== undefined ? { cost } : {}), why };
    };
    const lots = lotsOf(mine), before = beforeOf(since);
    const today = !signed.length && !since.length;
    const got = partChange(lots, before, p.moves, { moved: moved(true), still: nowOf(p), ...(of ? {} : { addCents: p.fresh?.unitPriceCents ?? before.at(-1)?.unitPriceCents ?? 0 }) });
    const hand = byHand({ ...(itemId ? { catalogItemId: itemId } : {}), name });
    if (hand.gt(0)) {
      const k = itemId ?? name;
      if (!room.has(k)) {
        const his = all.filter((l) => taken(l) && (itemId ? l.catalogItemId === itemId : coNameOf(l.name) === name)).reduce((a, l) => a.plus(l.quantity), dec(0));
        const more = agreed.flatMap((c) => c.lines).filter((l) => isPart(l.made) && (itemId ? l.item?.id === itemId : coNameOf(l.name) === name)).reduce((a, l) => (l.item?.out || l.unitPriceCents < 0 ? a.minus(l.quantity) : a.plus(l.quantity)), dec(0));
        room.set(k, his.plus(more).minus(hand));
      }
    }
    for (const c of got) {
      const why: SignedCheck[] = [...(p.recounted && c.id !== undefined ? ["recounted" as const] : []), ...(hand.gt(0) ? ["by_hand" as const] : []), ...(today ? [p.fresh?.noPrice ? "no_price" as const : "today" as const] : []),
        ...(c.guess || (dec(c.quantity).gt(0) && c.things?.some((x) => edit.unknown?.includes(x))) ? ["how_it_went" as const] : [])];
      if (hand.gt(0) && dec(c.quantity).lt(0)) {
        const k = itemId ?? name, free = room.get(k)!, want = dec(c.quantity).neg(), q = free.lt(want) ? free : want;
        room.set(k, free.minus(want));
        if (!q.gt(0)) continue;
        rows.push(row({ ...c, quantity: q.neg().toString() }, why));
      } else rows.push(row(c, why));
    }
    // (no more of it than the client still owes for)
    const there = [...lots, ...before].reduce((a, l) => a.plus(l.quantity), dec(0)), same = p.swapped && there.lt(p.swapped) ? there : dec(p.swapped ?? 0);
    if (same.gt(0) && lots[0]) for (const [q, of] of [[same.neg(), edit.out], [same, edit.in]] as const) swaps.push(row({ quantity: q.toString(), unitPriceCents: lots[0].unitPriceCents, discounted: true, id: lots[0].id, things: ids(of, p.of) }, []));
  }
  // other things for the same money: the client sees what for what
  const said = rows.length ? rows : swaps;

  const lines: ChangeOrderLine[] = said.map(({ p, c, name, unit, taxable, itemId, cost }, i) => {
    const off = dec(c.quantity).lt(0), u = coUnitOf(unit), out = ids(edit.out, p.of), added = ids(edit.in, p.of);
    return {
      id: `p${i + 1}`, name, quantity: dec(c.quantity).abs().toString(), unitPriceCents: off ? 0 - c.unitPriceCents || 0 : c.unitPriceCents,
      ...(u ? { unit: u } : {}), taxable,
      ...(o.costs && cost !== undefined ? { unitCostCents: cost } : {}),
      ...(itemId ? { item: { id: itemId, unit, ...(off ? { out: true as const } : {}) } } : {}),
      made: { role: "part", module: p.module, of: p.of, key: p.key, ...(c.id !== undefined ? { line: c.id } : {}), ...(off ? { off: true as const } : c.discounted ? { back: true as const } : {}), ...(said === swaps ? { same: true as const } : {}), ...(c.things?.length ? { own: c.things } : {}), ...(out.length ? { out } : {}), ...(added.length ? { in: added } : {}) },
    };
  });
  const tax = changeOrderTax(db, jobId), discount = settings.discount ?? null;
  // …with what earlier changes gave back of it already
  const gave = agreed.map((c) => keepOf(c, -1)).reduce((a, x) => ({ taxable: a.taxable + x.taxable, untaxed: a.untaxed + x.untaxed }), { taxable: 0, untaxed: 0 });
  const sums = signedChangeTotals(said.map(({ c, taxable }) => ({ quantity: c.quantity, unitPriceCents: c.unitPriceCents, taxable, discounted: c.discounted })), tax, discount, o.keepCents ?? 0, keptBack([...kept.values()], gave));
  // the document's own lines of the discount and of what is kept: two where a part of the work is not taxed
  const extra = (role: "discount" | "keep", text: string, x: { taxable: number; untaxed: number }, id: string = role) => ([[x.taxable, true], [x.untaxed, false]] as const).filter(([cents]) => cents !== 0)
    .map(([cents, taxable]): ChangeOrderLine => ({ id: taxable ? id : `${id}0`, name: taxable || !x.taxable || !tax.enabled || !taxRatePpm(tax) ? text : t("chg.signed.untaxed", { name: text }), quantity: "1", unitPriceCents: cents, taxable, made: { role } }));
  const pct = discount?.kind === "pct" ? ppmToPctText(Math.round(dec(discount.value).mul(1_000_000).toNumber())) : "";
  const doc = [...lines, ...extra("discount", t("chg.signed.discount", { pct }), sums.discount), ...extra("keep", t("chg.signed.keepBack"), sums.back, "back"), ...extra("keep", t("chg.signed.keep"), sums.keep)];
  // the sum the phone says and the server checks is of the very lines
  const { amountCents, taxCents } = doc.length ? changeOrderCount(doc, tax) : { amountCents: 0, taxCents: 0 };
  const checks = said.flatMap((r, i) => r.why.map((why) => ({ lineId: `p${i + 1}`, why })));
  return { lines: doc, amountCents: amountCents || 0, taxCents: taxCents || 0, keepMaxCents: sums.keepMax, keptCents: sums.keep.taxable + sums.keep.untaxed, checks, left, ready: doc.length > 0 && !checks.some((c) => c.why === "no_price") };
}

/** what comes off is with the supplier already (question 51: the whole sum still comes off, a person is told): `rows` — the job's materials before the change */
export function boughtAlready(rows: readonly Pick<JobMaterialRow, "item" | "need" | "ordered">[], lines: readonly ChangeOrderLine[]): { itemId: ID; name: string; unit: string; qty: string }[] {
  const net = new Map<ID, ReturnType<typeof dec>>();
  for (const l of lines) if (l.item) net.set(l.item.id, (net.get(l.item.id) ?? dec(0))[l.item.out ? "plus" : "minus"](l.quantity));
  return [...net].flatMap(([id, off]) => {
    const of = rows.filter((r) => r.item.id === id);
    if (!of.length || !off.gt(0)) return [];
    const sum = (f: "need" | "ordered") => of.reduce((a, r) => a.plus(r[f]), dec(0));
    const extra = sum("ordered").minus(sum("need").minus(off));
    const qty = extra.gt(off) ? off : extra;
    return qty.gt(0) ? [{ itemId: id, name: of[0]!.item.name, unit: of[0]!.item.unit, qty: qty.toString() }] : [];
  });
}
/** the sum of a line as the document prints it */
export const signedLineCents = (l: Pick<ChangeOrderLine, "quantity" | "unitPriceCents">): number => lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents });
