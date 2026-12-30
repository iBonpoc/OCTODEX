/**
 * #5522: a downspout (a gutter) taken off or put on in the drawing of a SIGNED estimate → what of each of its parts there is more or less of, by the
 * engine: the drawing is counted before the edit and after it, by the rules version the estimate's lines were written with. Unlike #5517 it is known which
 * one went, so nothing is guessed. The prices and the money are the core's (features/changeOrder/signedChange.ts). Pure: the drawing is not changed.
 */
import { computeGutterParts, dec } from "@octo/estimating-engine";
import type { DB, Estimate, ID } from "@/data/types";
import { docLanguageFor } from "@/data/people";
import { agreedThings, signedChangeDoc, type SignedChangeDoc, type SignedEdit, type SignedPart } from "@/features/changeOrder/signedChange";
import { tFor } from "@/i18n/translate";
import { drawingSigned } from "./canvas/readDrawing";
import { withChoiceOf } from "./canvas/undecided";
import type { GutterData } from "./data";
import { isRemovalKey, linesFromParts, linesOfAll, type LineSource } from "./estimate";
import { linesVersion } from "./estimateVersion";
import { toMeasurement, type Drawing } from "./geometry";
import { partName } from "./prices";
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
  let drifted = false;
  for (const { measurementId: of, before, now } of edits) {
    const version = linesVersion(written, of), over = rulesOfVersion(settings, version ?? 0), ver = String(version ?? 0);
    const partsOf = (d: Drawing) => (d.runs.length ? computeGutterParts(toMeasurement(d, { method }), over).parts : []);
    const count = (d: Drawing) => new Map(linesOfAll(partsOf(d), [], () => "", () => "", undefined, undefined, undefined, ver).map((l) => [l.source!.key, dec(l.quantity)]));
    const same = (a: ReturnType<typeof count>, b: ReturnType<typeof count>) => [...new Set([...a.keys(), ...b.keys()])].every((k) => (a.get(k) ?? dec(0)).eq(b.get(k) ?? 0));
    const was = new Set(idsOf(before)), is = new Set(idsOf(now));
    const out = [...was].filter((id) => !is.has(id)).sort(), added = [...is].filter((id) => !was.has(id)).sort();
    if (out.length) edit.out.push({ of, ids: out });
    if (added.length) edit.in.push({ of, ids: added });
    const agreed = agreedThings(db, jobId, KEY, of);
    const a = count(before), b = count(now);
    // what an earlier change put on comes off at its price
    const own = out.filter((id) => agreed.in.has(id)), c = own.length ? count(without(before, new Set(own))) : a;
    const off = out.length ? count(without(before, new Set(out))) : a;

    // the signed drawing: does it still give what was signed, and is the one before the edit still it
    const rev = signedRevision(g, written, of), signed = rev && withChoiceOf(drawingSigned(rev), before), s = signed && count(signed);
    if (signed) drifted ||= !same(count(without(before, agreed.in)), count(without(signed, agreed.out)));
    const lines = (est.doc?.options.find((x) => x.id === est.approval?.optionId) ?? est.doc!.options[0]!).lines;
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
      const had = a.get(key) ?? dec(0), left = b.get(key) ?? dec(0), by = left.minus(had), less = (c.get(key) ?? dec(0)).minus(had), swap = had.minus(off.get(key) ?? 0);
      const f = listed.get(key), here = wrote.has(key);
      // a work the company has no price of is in no estimate
      if (!here && by.gt(0) && !f) return [];
      if (by.isZero() && !swap.gt(0)) return [];
      return [{
        module: KEY, of, key, change: left.isZero() && had.gt(0) ? "all" : by.toString(), had: !!s?.get(key)?.gt(0),
        ...(less.lt(0) ? { ofAdded: less.toString() } : {}), ...(here && !repeats(key) ? { recounted: true as const } : {}),
        ...(by.isZero() ? { swapped: swap.toString() } : {}),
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
