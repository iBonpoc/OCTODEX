/**
 * #5522: a downspout (a gutter) taken off or put on in the drawing of a SIGNED estimate → what of each of its parts there is more or less of, by the
 * engine: the drawing is counted before the edit and after it, by the rules version the estimate's lines were written with. Unlike #5517 it is known which
 * one went, so nothing is guessed. The prices and the money are the core's (features/changeOrder/signedChange.ts). Pure: the drawing is not changed.
 */
import { computeGutterParts, dec, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate, ID } from "@/data/types";
import { docLanguageFor } from "@/data/people";
import { agreedThings, signedChangeDoc, type SignedChangeDoc, type SignedEdit, type SignedPart } from "@/features/changeOrder/signedChange";
import { tFor } from "@/i18n/translate";
import { drawingSigned } from "./canvas/readDrawing";
import { dsOpen, runOpen, withChoiceOf } from "./canvas/undecided";
import type { GutterData } from "./data";
import { isRemovalKey, linesFromParts, linesOfAll, type LineSource } from "./estimate";
import { linesVersion } from "./estimateVersion";
import { toMeasurement, type Drawing } from "./geometry";
import { matchKey, partName } from "./prices";
import { chosenEstimate, signedRevision } from "./purchase";
import { readLenFormat, readRules, rulesOfVersion } from "./settings";
import { uuidV5 } from "./uuid5";

const KEY = "gutters";
/** one measurement: its drawing when «Изменить» was pressed (with the agreed changes in it) and now */
export interface DrawingEdit { measurementId: ID; before: Drawing; now: Drawing }
export interface GutterSignedChange extends SignedChangeDoc {
  /** the change order's id: the same edit made on two devices is one document, not two */
  id: ID;
  out: { of: ID; ids: ID[] }[];
  in: { of: ID; ids: ID[] }[];
  /** the drawing before the edit is not the signed one with the agreed changes: it was changed after the signature, without the client («сверьте с подписанным») */
  drifted: boolean;
}

const idsOf = (d: Drawing) => [...d.runs, ...d.downspouts].map((x) => x.id);
const without = (d: Drawing, ids: ReadonlySet<ID>): Drawing => ({ ...d, runs: d.runs.filter((r) => !ids.has(r.id)), downspouts: d.downspouts.filter((x) => !ids.has(x.id) && !ids.has(x.runId)) });
/**
 * #5701 (the founder 01.01: «цвет у гаттерса это спецификация только… у него цена одинаковая»): another colour of what the client signed is nothing to agree on, and
 * its money is the signed line's. Two steps, both only for the count — the drawing and what is ordered from the supplier are in the colours of now:
 * - a gutter or a downspout that was signed is counted in its signed colour (two colours may be signed at two prices);
 * - a part in a colour that is in no line of the estimate goes by the line of the same part in another colour (`asAgreed`): one drawn since, one signed
 *   while its colour was not chosen, and everything when the signed drawing is not on this phone.
 */
function inColoursOf(d: Drawing, was: Drawing | undefined): Drawing {
  if (!was) return d;
  type Paint = { material?: string; color?: string; finish?: string };
  const paint = new Map<ID, Paint>();
  for (const r of was.runs) if (!runOpen(r.attrs).includes("color")) paint.set(r.id, r.attrs);
  for (const x of was.downspouts) if (!dsOpen(x).includes("color")) paint.set(x.id, x);
  const as = <A extends Paint>(a: A, id: ID): A => {
    const p = paint.get(id);
    // (another metal is another part: its colour is its own)
    if (!p || p.material !== a.material || (p.color === a.color && p.finish === a.finish)) return a;
    const { color: _c, finish: _f, ...rest } = a;
    return { ...rest, ...(p.color !== undefined ? { color: p.color } : {}), ...(p.finish !== undefined ? { finish: p.finish } : {}) } as A;
  };
  return { ...d, runs: d.runs.map((r) => ({ ...r, attrs: as(r.attrs, r.id) })), downspouts: d.downspouts.map((x) => as(x, x.id)) };
}
const PAINT = ["color", "finish"];
const noPaint = (key: string) => key.split("|").filter((x) => !PAINT.some((k) => x.startsWith(`${k}=`))).join("|");
/** `keys` — the lines a part may go by, the first of its part wins. Bare metal («mill») is one of the colours a gutter is offered in: no other part either */
function asAgreed(parts: readonly PartQty[], keys: readonly string[]): PartQty[] {
  const has = new Set(keys), line = new Map<string, string>();
  for (const k of keys) if (!line.has(noPaint(k))) line.set(noPaint(k), k);
  return parts.map((p) => {
    const key = matchKey(p), to = has.has(key) ? undefined : line.get(noPaint(key));
    if (!to) return p;
    const { color: _c, finish: _f, ...attrs } = p.attrs;
    for (const x of to.split("|")) for (const k of PAINT) if (x.startsWith(`${k}=`)) attrs[k] = x.slice(k.length + 1);
    return { ...p, attrs };
  });
}
const NS = "0f0f3b0e-5522-4c51-9a51-000000005522";

/**
 * null — nothing to agree on (nothing was taken off or put on and no quantity changed: a gutter moved a little), or it cannot be counted: no signed estimate
 * of the job here, a price did not come.
 */
export function gutterSignedChange(db: DB, jobId: ID, edits: readonly DrawingEdit[], o: { keepCents?: number; costs?: boolean } = {}): GutterSignedChange | null {
  const job = db.jobs.find((j) => j.id === jobId), written = db.estimates.find((e) => e.id === job?.estimateId);
  if (!job || !written?.doc || written.status !== "approved") return null;
  const est: Estimate = chosenEstimate(job, db, written);
  const settings = db.company?.modules?.gutters?.settings, method = readRules(settings).corner;
  const t = tFor(docLanguageFor(db, { customerId: job.customerId })), fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  const g = (db.moduleData?.gutters as Partial<GutterData> | undefined) ?? {};
  const edit: SignedEdit = { module: KEY, parts: [], out: [], in: [] };
  const lines = (est.doc?.options.find((x) => x.id === est.approval?.optionId) ?? est.doc!.options[0]!).lines;
  let drifted = false;
  for (const { measurementId: of, before: before0, now: now0 } of edits) {
    const rev = signedRevision(g, written, of), signed0 = rev && drawingSigned(rev);
    const before = inColoursOf(before0, signed0), now = inColoursOf(now0, signed0);
    const version = linesVersion(written, of), over = rulesOfVersion(settings, version ?? 0), ver = String(version ?? 0);
    const counted = (d: Drawing) => (d.runs.length ? computeGutterParts(toMeasurement(d, { method }), over).parts : []);
    // the lines a part in a new colour may go by: what the client took, what he agreed to since, an extra he did not take, and a part that was drawn then and has no line
    const mine = (taken: boolean) => lines.filter((l) => taken === (!l.optional || (est.approval?.addonIds ?? []).includes(l.id))).map((l) => l.source as Partial<LineSource> | undefined)
      .flatMap((x) => (x?.module === KEY && x.measurementId === of && x.key && !x.gone ? [x.key] : []));
    const since = (db.changeOrders ?? []).filter((c) => c.jobId === jobId && c.status === "approved").flatMap((c) => c.lines).flatMap((l) => (l.made?.role === "part" && l.made.module === KEY && l.made.of === of ? [l.made.key] : []));
    const own = [...mine(true), ...since, ...mine(false)], parts0 = new Set(own.map(noPaint));
    const keys = [...own, ...(signed0 ? counted(withChoiceOf(signed0, now)).map(matchKey).filter((k) => !parts0.has(noPaint(k))) : [])];
    const partsOf = (d: Drawing) => asAgreed(counted(d), keys);
    const count = (d: Drawing) => new Map(linesOfAll(partsOf(d), [], () => "", () => "", undefined, undefined, undefined, ver).map((l) => [l.source!.key, dec(l.quantity)]));
    const same = (a: ReturnType<typeof count>, b: ReturnType<typeof count>) => [...new Set([...a.keys(), ...b.keys()])].every((k) => (a.get(k) ?? dec(0)).eq(b.get(k) ?? 0));
    const was = new Set(idsOf(before)), is = new Set(idsOf(now));
    const out = [...was].filter((id) => !is.has(id)).sort(), added = [...is].filter((id) => !was.has(id)).sort();
    if (out.length) edit.out.push({ of, ids: out });
    if (added.length) edit.in.push({ of, ids: added });
    const agreed = agreedThings(db, jobId, KEY, of);
    const a = count(before), b = count(now);

    // the signed drawing: does it still give what was signed, and is the one before the edit still it
    const signed = signed0 && withChoiceOf(signed0, before), s = signed && count(signed);
    if (signed) drifted ||= !same(count(without(before, agreed.in)), count(without(signed, agreed.out)));

    // whose the difference is, one after another: added things go, signed ones go, what stays is changed, signed ones come back, added ones come back, new ones come
    const known = new Set([...agreed.in, ...agreed.out, ...agreedOnce(db, jobId, of)]), was0 = new Set(signed ? idsOf(signed) : []);
    const gone = { added: out.filter((id) => agreed.in.has(id)), signed: out.filter((id) => !agreed.in.has(id)) };
    const strange = added.filter((id) => was0.has(id) && !agreed.out.has(id));
    const come = { back: added.filter((id) => agreed.out.has(id) || was0.has(id)), again: [] as ID[], fresh: [] as ID[] };
    for (const id of added) if (!come.back.includes(id)) (known.has(id) ? come.again : come.fresh).push(id);
    if (strange.length) edit.unknown = [...(edit.unknown ?? []), ...strange];
    const step = (d: Drawing, ids: ID[], to: typeof a) => (ids.length ? count(without(d, new Set(ids))) : to);
    const c1 = step(before, gone.added, a), off = step(before, out, a);
    const n3 = step(now, [...come.again, ...come.fresh], b), n4 = step(now, come.fresh, b), n2 = step(now, added, b);
    const aIn = step(before, [...agreed.in], a);
    const nowSigned = step(now, [...agreed.in, ...added.filter((id) => !come.back.includes(id))], b);
    const still = { in: new Set([...agreed.in].filter((id) => !out.includes(id))), out: new Set([...agreed.out].filter((id) => !added.includes(id))) };
    for (const id of gone.signed) still.out.add(id);
    for (const id of [...come.again, ...come.fresh]) still.in.add(id);
    const asSigned = !still.in.size && !still.out.size;
    const wrote = new Map<string, Map<string, ReturnType<typeof dec>>>();
    // (a copy of a line has the same `source`: the part was counted once)
    for (const l of lines) {
      const x = l.source as Partial<LineSource> | undefined;
      if (x?.module === KEY && x.measurementId === of && x.key && !x.gone) wrote.set(x.key, (wrote.get(x.key) ?? new Map()).set(JSON.stringify([x.els ?? null, x.qty]), dec(x.qty ?? 0)));
    }
    const repeats = (key: string) => !!s && [...(wrote.get(key)?.values() ?? [])].reduce((x, q) => x.plus(q), dec(0)).eq(s.get(key) ?? 0);

    const listed = new Map(linesFromParts(partsOf(now), db.catalog, (p) => partName(t, p, fmt), () => "", undefined, of, undefined, ver).map((l) => [l.source!.key, l]));
    const parts = [...new Set([...a.keys(), ...b.keys()])].flatMap((key): SignedPart[] => {
      // one service a job, whatever it is of
      if (isRemovalKey(key)) return [];
      const had = a.get(key) ?? dec(0), left = b.get(key) ?? dec(0), by = left.minus(had), swap = had.minus(off.get(key) ?? 0);
      const by2 = (x: typeof a, y: typeof a) => (y.get(key) ?? dec(0)).minus(x.get(key) ?? 0);
      const f = listed.get(key), here = wrote.has(key);
      // a work the company has no price of is in no estimate
      if (!here && by.gt(0) && !f) return [];
      if (by.isZero() && !swap.gt(0) && !asSigned) return [];
      return [{
        module: KEY, of, key, change: left.isZero() && had.gt(0) ? "all" : by.toString(), had: !!s?.get(key)?.gt(0),
        moves: {
          added: { q: by2(a, c1), things: gone.added }, signed: { q: by2(c1, off), things: gone.signed }, rest: by2(off, n2),
          back: { q: by2(n2, n3), things: come.back }, again: { q: by2(n3, n4), things: come.again }, fresh: { q: by2(n4, b), things: come.fresh },
          none: left.isZero() && had.gt(0), still, ofAdded: by2(aIn, a), ...(s ? { over: had.minus(s.get(key) ?? 0), asSigned: asSigned && left.eq(s.get(key) ?? 0), ...((nowSigned.get(key) ?? dec(0)).eq(s.get(key) ?? 0) ? { overNow: left.minus(s.get(key) ?? 0) } : {}) } : {}),
        },
        ...(here && !repeats(key) ? { recounted: true as const } : {}),
        ...(by.isZero() && swap.gt(0) ? { swapped: swap.toString() } : {}),
        ...(f ? { fresh: { name: f.name, unit: f.unit, group: f.group, unitPriceCents: f.unitPriceCents, ...(f.source!.noPrice ? { noPrice: true as const } : {}), ...(f.unitCostCents !== undefined ? { unitCostCents: f.unitCostCents } : {}), ...(f.catalogItemId ? { catalogItemId: f.catalogItemId } : {}) } } : {}),
      }];
    });
    // (the estimate's own order)
    const at = (p: SignedPart) => { const i = lines.findIndex((l) => { const x = l.source as Partial<LineSource> | undefined; return x?.key === p.key && x.measurementId === of; }); return i < 0 ? lines.length : i; };
    edit.parts.push(...parts.sort((x, y) => at(x) - at(y)));
  }
  if (!edit.out.length && !edit.in.length && edit.parts.every((p) => p.change !== "all" && dec(p.change).isZero())) return null;
  const doc = signedChangeDoc(db, jobId, est, edit, o);
  if (!doc) return null;
  return { ...doc, id: changeId(db, jobId, edits, edit), out: edit.out, in: edit.in, drifted };
}

/** every thing an approved change of the job ever put on or took off */
const agreedOnce = (db: Pick<DB, "changeOrders">, jobId: ID, of: ID): ID[] => (db.changeOrders ?? []).filter((c) => c.jobId === jobId && c.status === "approved")
  .flatMap((c) => c.lines).flatMap((l) => (l.made?.role === "part" && l.made.module === KEY && l.made.of === of ? [...(l.made.out ?? []), ...(l.made.in ?? [])] : []));

/** of the job and what is taken off and put on. The same edit agreed or declined before (taken off, put back, taken off again) is another document */
function changeId(db: Pick<DB, "changeOrders">, jobId: ID, edits: readonly DrawingEdit[], edit: SignedEdit): ID {
  const list = (x: SignedEdit["out"]) => [...x].sort((a, b) => (a.of < b.of ? -1 : 1)).map((y) => [y.of, y.ids]);
  // nothing taken off or put on (a gutter made longer): what it is now
  const what = edit.out.length || edit.in.length ? null : [...edits].sort((a, b) => (a.measurementId < b.measurementId ? -1 : 1)).map((e) => [e.measurementId, edit.parts.filter((p) => p.of === e.measurementId).map((p) => [p.key, p.change])]);
  for (let n = 0; ; n++) {
    const id = uuidV5(NS, JSON.stringify([jobId, list(edit.out), list(edit.in), what, n]));
    const had = (db.changeOrders ?? []).find((c) => c.id === id);
    if (!had || had.status === "draft") return id;
  }
}
