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
import type { DB, Job } from "@/data/types";
import type { ModulePurchaseLine } from "@/features/purchaseOrders";
import { tFor } from "@/i18n/translate";
import { fmtLen } from "./canvas/format";
import { countable } from "./canvas/undecided";
import { openKey, waitedForChoice } from "./estimate";
import { fromElements, type ElementRow } from "./canvas/model";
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

/** #5314: the keys the job's estimate has of this measurement, when some of them were written while a choice was open; none — empty */
function writtenOpen(db: Pick<DB, "estimates">, job: Pick<Job, "estimateId">, measurementId: string): Set<string> {
  const lines = (db.estimates.find((e) => e.id === job.estimateId)?.doc?.options ?? []).flatMap((o) => o.lines);
  const own = lines.filter((l) => (l.source as { measurementId?: string } | undefined)?.measurementId === measurementId);
  return own.some(waitedForChoice) ? new Set(own.map((l) => String((l.source as { key?: string }).key))) : new Set();
}

/** the stock a run is made of — the engine's own grouping of a coil or section line */
const sameStock = (r: MeasurementInput["runs"][number], a: Record<string, string>) =>
  r.profile === a.profile && r.size === a.size && r.material === a.material && (r.gauge ?? "") === (a.gauge ?? "") && (r.color ?? "") === (a.color ?? "");

/**
 * The lines of one measurement's parts. `m` — the measurement as the engine reads it (its runs give the note's lengths); `catalog` —
 * the company's price list.
 */
export function purchaseLinesOf(parts: readonly PartQty[], m: MeasurementInput, catalog: DB["catalog"], splashEachIn = 0): ModulePurchaseLine[] {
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
      const runs = m.runs.filter((r) => sameStock(r, p.attrs)).map((r) => len(r.lengthIn));
      const b = p.coilBreakdown;
      const bits = [
        head === "coil" ? partView(en, p).title : en("mod.gutters.po.sections", { n: qty, len: len(Number(secIn) || 120) }),
        runs.length ? en("mod.gutters.po.runs", { list: runs.join(" · ") }) : "",
        b && b.wasteIn > 0 ? en("mod.gutters.po.waste", { len: len(b.wasteIn) }) : "",
        b && b.cornersIn > 0 ? en("mod.gutters.po.corner", { len: len(b.cornersIn) }) : "",
        b?.splashIn && splashEachIn > 0 ? en("mod.gutters.po.splash", { n: Math.round(b.splashIn / splashEachIn), len: len(splashEachIn) }) : "",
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
  const all = (data as { elements?: unknown } | undefined)?.elements;
  const g = { elements: (Array.isArray(all) ? all : []) as ElementRow[] };
  const settings = db.company?.modules?.gutters?.settings;
  const method = readRules(settings).corner;
  const est = db.estimates.find((e) => e.id === job.estimateId);
  return ids.flatMap((id) => {
    const d = fromElements(g.elements.filter((e) => e.measurementId === id));
    if (!d.runs.length) return [];
    const m = toMeasurement(d, { method });
    const over = rulesOfVersion(settings, linesVersion(est, id));
    // #5314: what waits for a choice is not ordered (nor what is counted by it); the rest of the drawing is
    const parts = countable(computeGutterParts(m, over).parts).filter((p) => !openKey(matchKey(p)));
    // the client pays for these, but the estimate wrote them while the choice was open (its lines are not ordered, `purchaseWaits`): they
    // come from the drawing, chosen now
    const waited = writtenOpen(db, job, id);
    const chosen = waited.size ? parts.filter((p) => p.use === "both" && p.kind !== "labor" && !waited.has(matchKey(p))) : [];
    return [...purchaseLinesOf(parts, m, db.catalog, over.splashCoilIn ?? 0), ...chosen.flatMap((p) => {
      const { it, variant } = findPriced(db.catalog, p);
      return it && Number(p.qty) > 0 ? [{ catalogItemId: it.id, qty: q4(Number(p.qty)), ...(variant ? { variant } : {}) }] : [];
    })];
  });
}
