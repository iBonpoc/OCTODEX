/**
 * The job's supplier order from the drawing (#4301, founder 13.12: «я покупаю катушку — мне нужна общая длина, а не каждый участок»;
 * spec 37 §3 S11g, the module's `purchaseLines`). The core makes the order from the estimate's material lines (the gutter as the client
 * pays for it — the drawn feet); the module knows what is bought: the engine's supplier-only parts (`use: "purchase"`).
 * - the gutter stock: the coil in feet (seamless) or the sections (a count of the company's length) — the drawn total, the corner
 *   allowances and the fixed waste of each stock (#1355), never pounds (the founder 13.12: the supplier converts); it is the same price
 *   item as the estimate's gutter line (`PART_BY_KEY`: coil / section → gutter), so it REPLACES that line (the core's rule);
 * - the downspout: the sticks (whole pieces of `dsStickIn`; 10 ft a storey, #5149; a job of an older estimate — by that estimate's rule, estimateVersion.ts) in feet of the same item as the estimate's downspout line;
 * - rivets, screws, paint and the rest bought only: their own items, when the price list has them.
 * Parts the client pays for (`both`) stay the estimate's lines (a hand-changed quantity is kept). A part without an item is left out,
 * as the core does. Each line notes where its number comes from, in the supplier's language (en, rule 7): the runs, the waste, the corners.
 */
import { computeGutterParts, type MeasurementInput, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate, Job } from "@/data/types";
import type { ModulePurchaseLine } from "@/features/purchaseOrders";
import { tFor } from "@/i18n/translate";
import { ABOUT, fmtLen } from "./canvas/format";
import { drawingOf, rowsIn } from "./canvas/readDrawing";
import { countable } from "./canvas/undecided";
import { linesFromParts, openKey, settleLots, waitedForChoice, type LineSource, type ModuleLine } from "./estimate";
import { deletedOf, ofMeasurement, withLots } from "./deletedLines";
import { countOfDrawing } from "./drawingCount";
import { toMeasurement } from "./geometry";
import { findPriced, matchKey, partView } from "./prices";
import { linesVersion } from "./estimateVersion";
import { readRules, rulesOfVersion } from "./settings";

const en = tFor("en");
/** the order's quantities: no float tails (12.000000001 ft) */
const q4 = (n: number) => String(Math.round(n * 10000) / 10000);
const len = (inches: number) => fmtLen(inches, "ftin");

/** the measurements behind the job: the ones whose lines are in its estimate (the approved option, or the only one) */
export function jobMeasurements(db: Pick<DB, "estimates">, job: Pick<Job, "estimateId">): string[] {
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const opt = est?.doc ? (est.doc.options.find((o) => o.id === est.approval?.optionId) ?? (est.doc.options.length === 1 ? est.doc.options[0] : undefined)) : undefined;
  const ids = new Set<string>();
  for (const l of opt?.lines ?? []) {
    const s = l.source as { module?: unknown; measurementId?: unknown } | undefined;
    if (s?.module === "gutters" && typeof s.measurementId === "string") ids.add(s.measurementId);
  }
  return [...ids];
}

/** the stock a run is made of — the engine's own grouping of a coil or section line */
const sameStock = (r: MeasurementInput["runs"][number], a: Record<string, string>) =>
  r.profile === a.profile && r.size === a.size && r.material === a.material && (r.gauge ?? "") === (a.gauge ?? "") && (r.color ?? "") === (a.color ?? "");

/**
 * The lines of one measurement's parts. `m` — the measurement as the engine reads it (its runs give the note's lengths); `catalog` —
 * the company's price list.
 */
export function purchaseLinesOf(parts: readonly PartQty[], m: MeasurementInput, catalog: DB["catalog"], splashEachIn = 0, /** #3557: the gutters read off a photo — «≈» and one line: what is ordered is not measured yet */ byPhoto: ReadonlySet<string> = new Set()): ModulePurchaseLine[] {
  const out: ModulePurchaseLine[] = [];
  for (const p of parts) {
    // #4305: a splash guard made of the coil is bought as coil — its estimate line goes from the order (0 replaces it; the core leaves a
    // line of 0 out); the client's estimate keeps it as a piece with its price
    if (splashEachIn > 0 && p.attrs.part === "splash_guard") {
      const { it, variant } = findPriced(catalog, p);
      if (it) out.push({ catalogItemId: it.id, qty: "0", ...(variant ? { variant } : {}) });
      continue;
    }
    if (p.use !== "purchase") continue;
    const head = p.key.split(".")[0];
    let lookup: PartQty = p;
    let qty = Number(p.qty);
    let note: string | undefined;
    if (head === "coil" || head === "section") {
      // the estimate's gutter item: the stock's properties without the buying ones
      const { buy: _b, lengthIn: secIn, ...attrs } = p.attrs;
      lookup = { ...p, key: `gutter.${p.key.slice(head.length + 1)}`, unit: "ft", attrs };
      const mine = m.runs.filter((r) => sameStock(r, p.attrs));
      const runs = mine.map((r) => `${byPhoto.has(r.id) ? ABOUT : ""}${len(r.lengthIn)}`);
      const b = p.coilBreakdown;
      const bits = [
        head === "coil" ? partView(en, p).title : en("mod.gutters.po.sections", { n: qty, len: len(Number(secIn) || 120) }),
        runs.length ? en("mod.gutters.po.runs", { list: runs.join(" · ") }) : "",
        b && b.wasteIn > 0 ? en("mod.gutters.po.waste", { len: len(b.wasteIn) }) : "",
        b && b.cornersIn > 0 ? en("mod.gutters.po.corner", { len: len(b.cornersIn) }) : "",
        b?.splashIn && splashEachIn > 0 ? en("mod.gutters.po.splash", { n: Math.round(b.splashIn / splashEachIn), len: len(splashEachIn) }) : "",
        mine.some((r) => byPhoto.has(r.id)) ? en("mod.gutters.pdf.byPhoto") : "",
      ].filter(Boolean);
      note = bits.join(" · ");
      if (head === "section") qty *= (Number(secIn) || 120) / 12;
    } else if (head === "dsstick") {
      // the estimate's downspout item; the sticks in its feet
      const stickIn = Number(p.attrs.stickIn) || Number(p.why?.params?.stickIn) || 120;
      const { stickIn: _s, ...attrs } = p.attrs;
      lookup = { ...p, key: `ds.${p.key.slice(head.length + 1)}`, unit: "ft", attrs };
      note = en("mod.gutters.po.pieces", { n: qty, len: len(stickIn) });
      qty *= stickIn / 12;
    }
    const { it, variant } = findPriced(catalog, lookup);
    if (!it || !(qty > 0)) continue;
    out.push({ catalogItemId: it.id, qty: q4(qty), ...(variant ? { variant } : {}), ...(note ? { note } : {}) });
  }
  return out;
}

/** S11g: the module's lines of a job's supplier order — every measurement in its estimate, the company's rules. `data` — the module's
 *  data (DB.moduleData.gutters); read here, not through data.ts (it pulls the cloud client: this stays pure for tests) */
export function gutterPurchaseLines(job: Job, db: DB, data: unknown): ModulePurchaseLine[] {
  const ids = jobMeasurements(db, job);
  if (!ids.length) return [];
  const g = rowsIn(data);
  const settings = db.company?.modules?.gutters?.settings;
  const method = readRules(settings).corner;
  const est = db.estimates.find((e) => e.id === job.estimateId);
  return ids.flatMap((id) => {
    const d = drawingOf(g, id);
    if (!d.runs.length) return [];
    const m = toMeasurement(d, { method });
    const over = rulesOfVersion(settings, linesVersion(est, id));
    // #5314: what waits for a choice is never bought (the order itself waits: `purchaseHold`)
    const parts = countable(computeGutterParts(m, over).parts).filter((p) => !openKey(matchKey(p)));
    return purchaseLinesOf(parts, m, db.catalog, over.splashCoilIn ?? 0, new Set(d.runs.filter((r) => r.byPhoto).map((r) => r.id)));
  });
}

/**
 * #5314: the job's estimate as its order reads it: the lines written while a choice was open — as chosen in the drawing since, by the very
 * count of «Обновить смету» (`settleLots`: from the drawing and the person's decisions, never a rule of its own). An extra the client took is
 * an obligatory line here, one they did not take stays apart and is not ordered; a deleted part stays deleted; a hand quantity stays where one
 * answer took the whole line. Every other line — as signed. The estimate itself is not changed.
 */
export function chosenEstimate(job: Pick<Job, "estimateId">, db: DB, e: Estimate): Estimate {
  if (!e.doc || !e.doc.options.some((o) => o.lines.some(waitedForChoice))) return e;
  const ids = jobMeasurements({ estimates: [e] }, job);
  const settings = db.company?.modules?.gutters?.settings;
  const g = rowsIn(db.moduleData?.gutters);
  const next = ids.map((id) => {
    const d = drawingOf(g, id);
    const over = rulesOfVersion(settings, linesVersion(e, id));
    const parts = d.runs.length ? computeGutterParts(toMeasurement(d, { method: readRules(settings).corner }), over).parts : [];
    return { id, lines: linesFromParts(parts, db.catalog, () => "", () => "", undefined, id) as Ours[], drawing: countOfDrawing(d, settings, over) };
  });
  const added = new Set(e.approval?.addonIds ?? []);
  const kept = (l: { source?: unknown }) => Array.isArray((l.source as LineSource | undefined)?.els);
  const options = e.doc.options.map((o0) => {
    const o = next.reduce((x, m) => withLots(x, m.id), o0);
    // taken or not is the client's decision on the line: a taken extra joins the obligatory lines of its part, never one not taken
    let lines = o.lines.map((l) => (l.optional && added.has(l.id) ? { ...l, optional: false } : l));
    for (const m of next) {
      const mine = lines.filter((l) => ofMeasurement(l, m.id)) as Ours[];
      const { lines: to } = settleLots(mine, m.lines, m.drawing, db.catalog, deletedOf(o, m.id, o0), lines.map((l) => l.id), true);
      // a line that never waited and took no other in is as signed (the drawing may have changed since: that is a change order's)
      lines = lines.flatMap((l) => {
        const now = to.get(l.id) as typeof lines | undefined;
        return !now || (!kept(l) && !waitedForChoice(l) && now.length === 1 && !kept(now[0]!)) ? [l] : now;
      });
    }
    // what still waits is not bought (the order itself waits: `purchaseHold`). A line that waited when nothing in its drawing waits any more,
    // and that no gutter could be told to be its (an older build wrote the estimate and the drawing changed since), stays as signed: seen
    // in the order, never dropped in silence
    const settled = new Set(next.filter((m) => !m.drawing?.open?.length).map((m) => m.id));
    return { ...o, lines: lines.filter((l) => !waitedForChoice(l) || settled.has(String((l.source as LineSource).measurementId))) };
  });
  return { ...e, doc: { ...e.doc, options } };
}
type Ours = ModuleLine & { source: LineSource };
