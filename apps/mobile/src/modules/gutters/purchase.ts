/**
 * The job's supplier order from the drawing (#4301, founder 13.12: «я покупаю катушку — мне нужна общая длина, а не каждый участок»;
 * spec 37 §3 S11g, the module's `purchaseLines`). The core makes the order from the estimate's material lines (the gutter as the client
 * pays for it — the drawn feet); the module knows what is bought: the engine's supplier-only parts (`use: "purchase"`).
 * - the gutter stock: the coil in feet (seamless) or the sections (a count of the company's length) — the drawn total, the corner
 *   allowances and the fixed waste of each stock (#1355), never pounds (the founder 13.12: the supplier converts); it is the same price
 *   item as the estimate's gutter line (`PART_BY_KEY`: coil / section → gutter), so it REPLACES that line (the core's rule);
 * - the downspout: the sticks (whole pieces of `dsStickIn`; 10 ft a storey, #5149; a job of an older estimate — by that estimate's rule, estimateVersion.ts) in feet of the same item as the estimate's downspout line;
 * - rivets, screws, paint and the rest bought only: their own items, when the price list has them.
 * - what the crew makes itself (a strap of the coil, the pipe of an extension, #5445, #5457): the client pays for it by the piece (`use:
 *   "estimate"`, `made`), the order has it in the coil and the sticks — so the job's need of its item is the estimate's lines less the made pieces (`lessMade`).
 * Parts the client pays for (`both`) stay the estimate's lines (a hand-changed quantity is kept) while the drawing is as signed. Changed since
 * (#5318) — the difference goes on top of them (`grownSince`): the hangers and the end caps are counted by the same drawing as the coil; the
 * signed estimate and what the client pays do not change. «Changed» is about the drawing only: it is compared with the one that was signed (the
 * revision its lines name), both counted by the rules of now — a setting changed since recounts nothing that is signed (`boughtParts`). A part without an item is left out,
 * as the core does. Each line notes where its number comes from, in the supplier's language (en, rule 7): the runs, the waste, the corners.
 */
import { computeGutterParts, dec, type GutterRulesOverride, type MeasurementInput, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate, Job } from "@/data/types";
import { resolveMerged } from "@/features/catalogMatch";
import { needKey, normVariant } from "@/features/jobMaterialRecord";
import type { ModulePurchaseLine } from "@/features/purchaseOrders";
import { tFor } from "@/i18n/translate";
import { ABOUT, fmtLen } from "./canvas/format";
import { drawingOf, drawingSigned, rowsIn } from "./canvas/readDrawing";
import { anyOpen, countable, openInSize, openOf, openWord, withChoiceOf } from "./canvas/undecided";
import { billQty, handChanges, kindOfKey, linesFromParts, openKey, settleLots, waitedForChoice, type DrawingCount, type LineSource, type LotMemo, type ModuleLine } from "./estimate";
import { nameKey } from "@/features/itemName";
import { autoItemNames } from "./autoNames";
import { deletedOf, ofMeasurement, withLots } from "./deletedLines";
import { countOfDrawing } from "./drawingCount";
import type { GutterData, RevisionRow } from "./data";
import { toMeasurement, type Drawing } from "./geometry";
import { bandKeyOf, coilWidth, findPriced, matchKey, partName, partView } from "./prices";
import { linesVersion } from "./estimateVersion";
import { BOUGHT_SINCE, readRules, rulesOfVersion, wholeFeet } from "./settings";

const en = tFor("en");
/** the order's quantities: no float tails (12.000000001 ft) */
const q4 = (n: number) => String(Math.round(n * 10000) / 10000);
const len = (inches: number) => fmtLen(inches, "ftin");

export const signedOption = (est: Estimate | undefined) =>
  est?.doc ? (est.doc.options.find((o) => o.id === est.approval?.optionId) ?? (est.doc.options.length === 1 ? est.doc.options[0] : undefined)) : undefined;
/** the measurements behind the job: the ones whose lines are in its estimate (the approved option, or the only one) */
export function jobMeasurements(db: Pick<DB, "estimates">, job: Pick<Job, "estimateId">): string[] {
  const opt = signedOption(job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined);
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
export function purchaseLinesOf(parts: readonly PartQty[], m: MeasurementInput, catalog: DB["catalog"], splashEachIn = 0, /** #3557: the gutters read off a photo — «≈» and one line: what is ordered is not measured yet */ byPhoto: ReadonlySet<string> = new Set(), /** the counts of version 17: the coil says what every foot of it is for */ v17 = false): ModulePurchaseLine[] {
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
    // «Coil 5″ K-Style» is true for any part of it, the runs and the pieces — for the whole only
    let noteAny: string | undefined;
    // #5483: the supplier reads what he sells — the coil, never the gutter made of it (an item a person named himself keeps his name)
    let called: string | undefined;
    /** …and of such an item the note says the coil */
    let noteOwn: string | undefined;
    if (head === "coil" || head === "section") {
      // the estimate's gutter item: the stock's properties without the buying ones
      const { buy: _b, lengthIn: secIn, ...attrs } = p.attrs;
      lookup = { ...p, key: `gutter.${p.key.slice(head.length + 1)}`, unit: "ft", attrs };
      const mine = m.runs.filter((r) => sameStock(r, p.attrs));
      const runs = mine.map((r) => `${byPhoto.has(r.id) ? ABOUT : ""}${len(r.lengthIn)}`);
      const b = p.coilBreakdown;
      const bits = [
        head === "coil" ? (coilWidth(p.attrs.size) ? en("mod.gutters.po.coilFor", { size: partView(en, { ...p, attrs: attrs }).props[0] ?? "" }) : partView(en, p).short) : en("mod.gutters.po.sections", { n: qty, len: len(Number(secIn) || 120) }),
        runs.length ? en("mod.gutters.po.runs", { list: runs.join(" · ") }) : "",
        ...(v17 ? coilFor(p) : [
          b && b.wasteIn > 0 ? en("mod.gutters.po.waste", { len: len(b.wasteIn) }) : "",
          b && b.cornersIn > 0 ? en("mod.gutters.po.corner", { len: len(b.cornersIn) }) : "",
        ]),
        b?.splashIn && splashEachIn > 0 ? en("mod.gutters.po.splash", { n: Math.round(b.splashIn / splashEachIn), len: len(splashEachIn) }) : "",
        mine.some((r) => byPhoto.has(r.id)) ? en("mod.gutters.pdf.byPhoto") : "",
      ].filter(Boolean);
      note = bits.join(" · ");
      if (head === "coil") {
        noteAny = bits[0];
        called = partName(en, p, "ftin", { width: true });
        noteOwn = coilWidth(p.attrs.size) ? `${partView(en, p, "ftin", { width: true }).short} ` : "";
      }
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
    const own = called !== undefined && !autoItemNames(it).some((n) => nameKey(n) === nameKey(it.name));
    if (own) { note = `${noteOwn}${note}`; noteAny = `${noteOwn}${noteAny}`; }
    out.push({ catalogItemId: it.id, qty: q4(qty), ...(variant ? { variant } : {}), ...(called && !own ? { name: called } : {}), ...(note ? { note } : {}), ...(noteAny ? { noteAny } : {}) });
  }
  return out;
}

/** #5445: what the coil is for besides the gutters drawn: «corners 14″ × 4 · trimming 3′» */
function coilFor(p: PartQty): string[] {
  const c = p.why?.also?.find((w) => w.rule === "corner_allowance")?.params;
  const of = (n: unknown, each: unknown) => (Number(n) > 0 && Number(each) > 0 ? `${len(Number(each))} × ${Number(n)}` : "");
  const corners = [of(c?.outCount, c?.outIn), of(c?.inCount, c?.inIn)].filter(Boolean).join(", ");
  const b = p.coilBreakdown;
  return [
    corners ? en("mod.gutters.c17.corners", { list: corners }) : b && b.cornersIn > 0 ? en("mod.gutters.po.corner", { len: len(b.cornersIn) }) : "",
    b && b.wasteIn > 0 ? en("mod.gutters.c17.trim", { len: len(b.wasteIn) }) : "",
  ];
}

/** a job's estimate lines the supplier's order starts from: materials of the price list, an extra only when the client took it — as the core reads them */
const takenLines = (est: Estimate | undefined) => (signedOption(est)?.lines ?? []).filter((l) => l.group === "material" && !!l.catalogItemId && (!l.optional || (est?.approval?.addonIds ?? []).includes(l.id)));
type EstLine = ReturnType<typeof takenLines>[number];
const qtyByKey = (ps: readonly PartQty[], what: (p: PartQty) => boolean) => {
  const out = new Map<string, number>();
  for (const p of ps) if (what(p)) out.set(matchKey(p), (out.get(matchKey(p)) ?? 0) + Number(p.qty));
  return out;
};
const isMade = (p: PartQty) => !!p.made;
/**
 * #5445, #5457: how much of this measurement's lines the crew makes itself, by line: that much of the line is not bought. `then` — the parts as
 * signed; none — the parts of now stand for them. A line of made pieces alone is made whole, whatever quantity a person put; one that has bought
 * pieces of the same item too (an extension with no length) — the counted made ones, once (a copy of the line is the person's own).
 */
function madeOf(lines: readonly EstLine[], id: string, then: readonly PartQty[]): Map<string, number> {
  const made = qtyByKey(then, isMade), ready = qtyByKey(then, (p) => p.use === "both");
  const out = new Map<string, number>();
  for (const l of lines) {
    const s = l.source as Src | undefined;
    if (s?.module !== "gutters" || s.measurementId !== id || typeof s.key !== "string") continue;
    const q = Number(l.quantity), left = made.get(s.key) ?? 0;
    // a strap of the coil is made whatever the drawing says now (erased since, or not on the phone)
    if (bandKeyOf(s.key) || (left > 0 && !ready.has(s.key))) out.set(l.id, q);
    else if (left > 0) {
      out.set(l.id, Math.min(q, left));
      made.set(s.key, 0);
    }
  }
  return out;
}
/**
 * The whole job's order of the items with a made piece among them: ALL the estimate's lines of the item — of every measurement, of any version, and a
 * person's own — less what is made, and what the drawings changed since the signing on top (`adds`). One line for the item, in place of the core's sum.
 */
function lessMade(lines: ModulePurchaseLine[], est: Estimate | undefined, made: ReadonlyMap<string, number>, catalog: DB["catalog"]): ModulePurchaseLine[] {
  if (!made.size) return lines;
  const at = (itemId: string, v: ModulePurchaseLine["variant"]) => {
    const it = catalog.find((c) => c.id === itemId);
    const r = it && resolveMerged(catalog, it);
    const variant = normVariant(v) ?? r?.variant;
    return r?.item.kind === "material" ? { k: needKey(r.item.id, variant), of: { catalogItemId: r.item.id, ...(variant ? { variant } : {}) } } : undefined;
  };
  const sum = new Map<string, { of: Pick<ModulePurchaseLine, "catalogItemId" | "variant">; buy: number; made: boolean }>();
  for (const l of takenLines(est)) {
    const x = at(l.catalogItemId!, l.source?.variant as ModulePurchaseLine["variant"]);
    if (!x) continue;
    const had = sum.get(x.k);
    sum.set(x.k, { of: x.of, buy: (had?.buy ?? 0) + Number(l.quantity) - (made.get(l.id) ?? 0), made: !!had?.made || made.has(l.id) });
  }
  // a quantity that can not be read is the core's to say: nothing stands in its place
  const mine = new Map([...sum].filter(([, x]) => x.made && Number.isFinite(x.buy)));
  const rest: ModulePurchaseLine[] = [], grown = new Map<string, { by: number; unsure: boolean }>();
  for (const l of lines) {
    const k = l.adds ? at(l.catalogItemId, l.variant)?.k : undefined;
    if (!k || !mine.has(k)) rest.push(l);
    else grown.set(k, { by: (grown.get(k)?.by ?? 0) + Number(l.qty), unsure: !!grown.get(k)?.unsure || !!l.unsure });
  }
  return [...rest, ...[...mine].map(([k, { of, buy }]): ModulePurchaseLine => {
    const g = grown.get(k);
    return { ...of, qty: q4(Math.max(0, buy + (g?.by ?? 0))), grown: q4(g?.by ?? 0), signed: q4(Math.max(0, buy)), ...(g?.unsure ? { unsure: true as const } : {}) };
  })];
}

type Src = Partial<LineSource>;
/** the drawing the lines were made from: the revision they name (the one written last). None — it is not on the phone */
function lastSource(est: Estimate | undefined, id: string): Src | undefined {
  let last: Src | undefined;
  for (const l of signedOption(est)?.lines ?? []) {
    const s = l.source as Src | undefined;
    if (s?.module === "gutters" && s.measurementId === id && s.revisionId && !s.gone && (!last || (s.at ?? "") > (last.at ?? ""))) last = s;
  }
  return last;
}
export function signedRevision(g: Pick<GutterData, "revisions">, est: Estimate | undefined, id: string): RevisionRow | undefined {
  const last = lastSource(est, id);
  return last && (Array.isArray(g.revisions) ? g.revisions : []).find((r) => r.id === last.revisionId && r.measurementId === id);
}

/** a line's key names its part (prices.ts matchKey). A gutter and a downspout are bought by the drawing's own number (coil, sections, sticks): their
 *  line of the estimate is replaced, not added to */
const isPart = (key: string, ...parts: string[]) => key.split("|").some((x) => parts.some((p) => x === `part=${p}`));
interface Grown { line: ModulePurchaseLine; instead: boolean }
/**
 * #5318: how much more (or less) of each price-list item the drawing has now than when the estimate was signed. `then` — the signed drawing's
 * parts by the rules of now; none — the signed drawing is not known: the estimate's own quantities stand for it and the difference is `unsure`
 * (a setting may have changed, not the drawing — a person says which number is right). A person's own quantity stays under the difference. As
 * the signed estimate has it:
 * - an extra the client did not take, a line kept after its part was gone, a line on no item — nothing is counted for them;
 * - a part with no line in it: new in the drawing — whole; one the signed drawing had is one a person took out, and stays out, whatever else
 *   changed; so does one he has a line of his own for.
 */
function grownSince(est: Estimate | undefined, id: string, parts: readonly PartQty[], then: readonly PartQty[] | undefined, catalog: DB["catalog"], /** what the lines were written by: their feet are rounded so (#5457) */ version: unknown): Map<string, Grown> {
  const lines = signedOption(est)?.lines ?? [];
  const taken = (l: (typeof lines)[number]) => !l.optional || (est?.approval?.addonIds ?? []).includes(l.id);
  const src = (l: (typeof lines)[number]) => { const s = l.source as Src | undefined; return s?.module === "gutters" ? s : undefined; };
  const mine = lines.filter((l) => src(l)?.measurementId === id && src(l)!.key);
  const signed = new Map<string, (typeof lines)[number]>();
  // a copy of a line has the same `source`: the part was counted once
  for (const l of mine) if (taken(l) && !src(l)!.gone && l.catalogItemId && l.group === "material" && !signed.has(src(l)!.key!)) signed.set(src(l)!.key!, l);
  const whole = wholeFeet(version ?? 0);
  const byKey = (ps: readonly PartQty[], asDrawn = false) => new Map(linesFromParts(ps.filter((p) => !isMade(p)), catalog, () => "", () => "", undefined, undefined, undefined, String(version ?? 0), undefined, undefined, asDrawn).filter((l) => l.group === "material").map((l) => [l.source!.key, l]));
  const now = byKey(parts), was = then && byKey(then);
  // #5457: the lines are whole feet, and how much the drawing grew is said in its own feet: 20′ 2″ drawn for the 20 ft of a change is that change,
  // though the sum went from 81 to 102
  const drawn = whole ? byKey(parts, true) : now, drawnThen = whole && then ? byKey(then, true) : was;
  const out = new Map<string, Grown>();
  const add = (itemId: string, variant: ModulePurchaseLine["variant"], by: number, unsure: boolean, instead: boolean, grew = by) => {
    const k = needKey(itemId, variant);
    const had = out.get(k);
    out.set(k, {
      line: { catalogItemId: itemId, ...(variant ? { variant } : {}), qty: q4(Number(had?.line.qty ?? 0) + by), adds: true, grown: q4(Number(had?.line.grown ?? 0) + grew), ...(whole ? { whole: true as const } : {}), ...(unsure || had?.line.unsure ? { unsure: true } : {}) },
      instead: instead && (had?.instead ?? true),
    });
  };
  // a piece the crew makes is never bought: only the ready ones of its item are compared (`lessMade` takes the made ones off)
  const made = qtyByKey(parts, isMade), madeThen = qtyByKey(then ?? [], isMade);
  let changed = false;
  for (const [key, l] of signed) {
    if (bandKeyOf(key) || (made.has(key) && !was)) {
      // …but the drawing did change, when there are more or fewer of them
      if (!was && (made.get(key) ?? 0) + Number(now.get(key)?.quantity ?? 0) !== Number(src(l)!.qty)) changed = true;
      continue;
    }
    const q = Number(now.get(key)?.quantity ?? 0), counted = Number(src(l)!.qty);
    const before = was ? Number(was.get(key)?.quantity ?? 0) : counted;
    // the part is gone from the drawing: all that was counted for it goes, by whatever rule it was; zeroed by a person — not needed anyway
    const by = Number(l.quantity) === 0 ? 0 : q === 0 && before > 0 && !made.has(key) && !madeThen.has(key) ? -counted : q - before;
    // (by the drawing's own feet only where both drawings are known: the estimate's number is rounded already)
    const grew = whole && drawnThen && by === q - before ? Number(drawn.get(key)?.quantity ?? 0) - Number(drawnThen.get(key)?.quantity ?? 0) : by;
    if (!Number.isFinite(by) || (Math.abs(by) < 0.0001 && Math.abs(grew) < 0.0001)) continue;
    changed = true;
    // the drawn feet of a gutter come from the drawing alone: no setting changes them
    add(l.catalogItemId!, src(l)!.variant, by, !was && parts.length > 0 && !isPart(key, "gutter"), q === 0 && isPart(key, "gutter", "downspout"), grew);
  }
  const has = new Set(mine.map((l) => src(l)!.key!));
  const own = new Set(lines.filter((l) => !src(l) && l.catalogItemId).map((l) => l.catalogItemId!));
  for (const [key, l] of now) {
    if (has.has(key) || !l.catalogItemId || own.has(l.catalogItemId) || (was ? was.has(key) : !changed)) continue;
    add(l.catalogItemId, l.source!.variant, Number(l.quantity), !was, false, Number(drawn.get(key)?.quantity ?? l.quantity));
  }
  return out;
}

/**
 * #5318: the parts bought by the drawing's number, for a signed job: what was counted at the signing (the revision keeps it) and the difference
 * the drawing made since, both of its counts by the rules of now. The drawing as signed — exactly as signed, whatever the settings are now.
 * Without the signed count (an older revision has no such part) — as the drawing is counted now. `kept` — the signed count.
 */
function boughtParts(now: readonly PartQty[], then: readonly PartQty[] | undefined, kept: readonly PartQty[] | undefined, sameRule: boolean): PartQty[] {
  const bought = (ps: readonly PartQty[]) => new Map(ps.filter((p) => p.use === "purchase").map((p) => [p.key, p]));
  const signed = bought(kept ?? []);
  if (!then || !signed.size) return [...now];
  const was = bought(then), is = bought(now);
  const head = (k: string) => k.split(".")[0];
  const heads = new Set([...signed.keys()].map(head));
  const out = now.flatMap((p): PartQty[] => {
    if (p.use !== "purchase" || (!sameRule && !heads.has(head(p.key)))) return [p];
    const qty = q4(Number(signed.get(p.key)?.qty ?? 0) + Number(p.qty) - Number(was.get(p.key)?.qty ?? 0));
    if (Number(qty) === Number(p.qty)) return [p];
    // the waste and the corners of the note are of the count by the rules of now
    const { coilBreakdown: _b, ...rest } = p;
    return Number(qty) > 0 ? [{ ...rest, qty }] : [];
  });
  // the same stock bought another way now (sections, not a coil): as it was signed
  return [...out, ...[...signed].filter(([k]) => !is.has(k) && !was.has(k)).map(([, p]) => p)];
}

type Counted = { m: MeasurementInput; parts: PartQty[] };
/** #5314: what waits for a choice is never bought (the order itself waits: `purchaseHold`) */
const count = (d: Drawing, method: Method, over: GutterRulesOverride): Counted => {
  const m = toMeasurement(d, { method });
  return { m, parts: d.runs.length ? countable(computeGutterParts(m, over).parts).filter((p) => !openKey(matchKey(p))) : [] };
};
type Method = ReturnType<typeof readRules>["corner"];
/**
 * The drawing as signed, counted by the rules of now — with what was chosen since (#5318): both sides of every comparison have the same choice, so
 * a colour picked after the signature is no change of the drawing. `kept` — the count the revision has; of what the choice touched it has
 * none, there it is as chosen now. A revision never changes: counted once for the rules and the choices there are (the screens ask many times).
 */
type Signed = Counted & { kept: PartQty[] };
const signedCounts = new WeakMap<RevisionRow, { of: string; signed: Signed }>();
function countSigned(rev: RevisionRow, now: Drawing, over: GutterRulesOverride, method: Method): Signed | undefined {
  const then = drawingSigned(rev);
  if (!then.runs.length) return undefined;
  const d = withChoiceOf(then, now);
  const of = JSON.stringify([method, over, d === then ? null : d]);
  const had = signedCounts.get(rev);
  if (had?.of === of) return had.signed;
  const x = count(d, method, over);
  let kept = rev.parts;
  if (d !== then) {
    const qty = (ps: readonly PartQty[]) => new Map(ps.map((p) => [p.key, Number(p.qty)]));
    const open = qty(count(then, method, over).parts), chosen = qty(x.parts);
    const same = (k: string) => open.get(k) === chosen.get(k);
    kept = [...rev.parts.filter((p) => same(p.key) && !openKey(matchKey(p))), ...x.parts.filter((p) => !same(p.key))];
  }
  const signed = { ...x, kept };
  signedCounts.set(rev, { of, signed });
  return signed;
}

/** S11g: the module's lines of a job's supplier order — every measurement in its estimate, the company's rules. `data` — the module's
 *  data (DB.moduleData.gutters); read here, not through data.ts (it pulls the cloud client: this stays pure for tests) */
export function gutterPurchaseLines(job: Job, db: DB, data: unknown): ModulePurchaseLine[] {
  const ids = jobMeasurements(db, job);
  if (!ids.length) return [];
  const all = (data as Partial<GutterData> | undefined) ?? {};
  const g = rowsIn(data);
  const settings = db.company?.modules?.gutters?.settings;
  const method = readRules(settings).corner;
  const written = db.estimates.find((e) => e.id === job.estimateId);
  // the estimate as its order reads it, whoever asks
  const est = written && chosenEstimate(job, db, written);
  const drawings = ids.map((id) => {
    const over = rulesOfVersion(settings, linesVersion(written, id));
    const d = drawingOf(g, id);
    return { id, over, d, now: d.runs.length ? count(d, method, over) : undefined };
  });
  // no drawing of the job is left: nothing to count by — the estimate as signed
  if (!drawings.some((x) => x.now)) return [];
  const taken = takenLines(est);
  const made = new Map<string, number>();
  const lines = drawings.flatMap(({ id, over, d, now }) => {
    const rev = signedRevision(all, written, id);
    const was = rev && countSigned(rev, d, over, method);
    const then = was?.parts;
    const sameRule = Number(linesVersion(written, id)) >= BOUGHT_SINCE;
    const near = new Set(d.runs.filter((r) => r.byPhoto).map((r) => r.id));
    const v17 = over.counts17 !== false;
    const bought = (x: Counted) => purchaseLinesOf(boughtParts(x.parts, then, was?.kept, sameRule), x.m, db.catalog, over.splashCoilIn ?? 0, near, v17);
    if (v17) for (const [lineId, q] of madeOf(taken, id, then ?? now?.parts ?? [])) made.set(lineId, q);
    const signed = new Map<string, number>();
    for (const l of was ? bought(was) : []) signed.set(needKey(l.catalogItemId, l.variant), (signed.get(needKey(l.catalogItemId, l.variant)) ?? 0) + Number(l.qty));
    const parts = now?.parts ?? [];
    const grown = grownSince(est, id, parts, then, db.catalog, linesVersion(written, id));
    const said = new Set<string>();
    // what is bought by the drawing's number says how much of it is new; the rest goes on top of the estimate's own lines
    const lines = !now ? [] : bought(now).map((l) => {
      const k = needKey(l.catalogItemId, l.variant);
      const first = !said.has(k);
      const g = said.has(k) ? undefined : grown.get(k)?.line;
      const whole = wholeFeet(linesVersion(written, id) ?? 0);
      said.add(k);
      return { ...l, grown: g?.grown ?? "0", ...(whole ? { whole: true as const } : {}), ...(was ? { signed: first ? q4(signed.get(k) ?? 0) : "0" } : {}), ...(g?.unsure ? { unsure: true as const } : {}) };
    });
    return [...lines, ...[...grown].filter(([k]) => !said.has(k)).map(([k, { line, instead }]): ModulePurchaseLine => {
      if (!instead) return line;
      // a gutter that is gone from this drawing: none of it is bought, and that is said — another drawing may have the same one
      const { adds: _a, ...of } = line;
      return { ...of, qty: "0", ...(was ? { signed: q4(signed.get(k) ?? 0) } : {}) };
    })];
  });
  return lessMade(lines, est, made, db.catalog);
}

/**
 * #5314: the job's estimate as its order reads it: the lines written while a choice was open — as chosen in the drawing since, by the very
 * count of «Обновить смету» (`settleLots`: from the drawing and the person's decisions, never a rule of its own). An extra the client took is
 * an obligatory line here, one they did not take stays apart and is not ordered; a deleted part stays deleted; a hand quantity stays where one
 * answer took the whole line. Every other line — as signed. The estimate itself is not changed.
 * #5318: it is counted from the drawing that was SIGNED with the choices made since (`withChoiceOf`): what is drawn or erased after the signature
 * comes on top of it (`grownSince`), once. The snapshot is not on the phone — from the drawing now. The pieces of what waited are counted
 * whole (`withPieces`).
 */
export function chosenEstimate(job: Pick<Job, "estimateId">, db: DB, e: Estimate): Estimate {
  if (!e.doc || asOrdered.has(e) || !e.doc.options.some((o) => o.lines.some(waitedForChoice))) return e;
  const data = db.moduleData?.gutters, settings = db.company?.modules?.gutters?.settings;
  const had = orderReads.get(e);
  if (had && had.data === data && had.settings === settings && had.catalog === db.catalog) return had.e;
  const out = settledEstimate(job, db, e);
  asOrdered.add(out);
  orderReads.set(e, { data, settings, catalog: db.catalog, e: out });
  return out;
}
/** the estimates made here: read again as they are */
const asOrdered = new WeakSet<Estimate>();
const orderReads = new WeakMap<Estimate, { data: unknown; settings: unknown; catalog: unknown; e: Estimate }>();

function settledEstimate(job: Pick<Job, "estimateId">, db: DB, e: Estimate): Estimate {
  if (!e.doc) return e;
  const ids = jobMeasurements({ estimates: [e] }, job);
  const settings = db.company?.modules?.gutters?.settings;
  const g = (db.moduleData?.gutters as Partial<GutterData> | undefined) ?? {};
  const rows = rowsIn(g);
  const next = ids.map((id) => {
    const now = drawingOf(rows, id);
    const rev = signedRevision(g, e, id);
    const then = rev && drawingSigned(rev);
    const signed = then && anyOpen(openOf(then)) ? then : undefined;
    const d = signed ? withChoiceOf(signed, now) : now;
    const src = lastSource(e, id);
    const over = rulesOfVersion(settings, linesVersion(e, id));
    const parts = d.runs.length ? computeGutterParts(toMeasurement(d, { method: readRules(settings).corner }), over).parts : [];
    return { id, lines: linesFromParts(parts, db.catalog, () => "", () => "", src?.revisionId, id, src?.at, String(linesVersion(e, id) ?? 0)) as Ours[], d, signed, drawing: countOfDrawing(d, settings, over), count: (x: Drawing) => countOfDrawing(x, settings, over) };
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
      lines = withPieces(lines, mine, m, deletedOf(o, m.id, o0)) as typeof lines;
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

/**
 * The pieces of the gutters and downspouts that waited (caps, brackets, screws, sealant). `settleLots` tells the feet of a line apart by its
 * gutters, but a piece may belong to two of them (one corner has no caps of its own), and what depends on a size not chosen was in no line at all
 * (`countable`: it comes with the choice). So a part of the job is counted here whole: what its lines had, and what the choice alone made more or less in
 * the drawing (`now` − `then`). Where a person said something of it — an extra, a quantity, a line deleted — `settleLots` keeps to that.
 */
function withPieces(lines: readonly { id: string; source?: unknown }[], was: readonly Ours[], m: { id: string; lines: Ours[]; d: Drawing; signed?: Drawing; drawing: DrawingCount; count: (d: Drawing) => DrawingCount }, memo: LotMemo): typeof lines {
  const live = was.filter((l) => !l.source.gone);
  const waited = live.filter(waitedForChoice);
  const feet = waited.filter((l) => isStock(l.source.key));
  let before = m.signed;
  if (!before) {
    // the snapshot is not on the phone: the drawing now with open what the lines say was
    const words = new Map<string, Set<string>>();
    for (const l of waited) for (const e of l.source.els ?? []) words.set(e, new Set([...(words.get(e) ?? []), ...openInSize(/\|size=([^|]*)/.exec(l.source.key)?.[1]), ...(/\|color=TBD(\||$)/.test(l.source.key) ? ["color"] : [])]));
    const open = <A extends { tbd?: string }>(id: string, a: A): A => (words.has(id) ? { ...a, tbd: openWord([...words.get(id)!]) } : a);
    before = { ...m.d, runs: m.d.runs.map((r) => ({ ...r, attrs: open(r.id, r.attrs) })), downspouts: m.d.downspouts.map((x) => open(x.id, x)) };
  }
  // the gutters whose own feet the client did not take, or a person deleted: nothing comes for them
  const not = [...feet.filter((l) => l.optional).flatMap((l) => l.source.els ?? []), ...memo.gone.filter((x) => isStock(x.k)).flatMap((x) => x.e)];
  // (rounded as the lines are, #5457: what is added to a line of whole feet is whole feet)
  const asLines = (q: ReadonlyMap<string, string>) => new Map([...q].map(([k, x]) => [k, billQty(x, k.split("|")[0]!, m.lines[0]?.source.engineVersion)]));
  const now = asLines(m.drawing.without(not)), then = asLines(m.count(before).without(not));
  const kinds = new Map<string, Ours[]>();
  for (const n of m.lines) if (!isStock(n.source.key)) kinds.set(kindOfKey(n.source.key), [...(kinds.get(kindOfKey(n.source.key)) ?? []), n]);
  let out = [...lines] as Ours[];
  const mine = (l: Ours) => ofMeasurement(l, m.id) && !l.source.gone;
  for (const [kind, of] of kinds) {
    const its = live.filter((l) => kindOfKey(l.source.key) === kind), its0 = its.filter(waitedForChoice);
    const open = [...then.keys()].filter((k) => openKey(k) && kindOfKey(k) === kind);
    if (its.some((l) => l.optional) || its0.some((l) => handChanges(l).qty) || open.some((k) => !its0.some((l) => l.source.key === k)) || its0.some((l) => !open.includes(l.source.key))) continue;
    const sum = (ls: readonly Ours[], key: string) => ls.filter((l) => l.source.key === key).reduce((q, l) => q.plus(l.source.qty), dec(0));
    for (const n of of) {
      const key = n.source.key;
      const had = sum(its, key), more = dec(now.get(key) ?? 0).minus(dec(then.get(key) ?? 0));
      // a person took this part out: it stays out
      if (openKey(key) || memo.is(key) || (had.isZero() && then.has(key))) continue;
      const by = had.plus(more).minus(sum(out.filter(mine), key));
      if (by.isZero()) continue;
      const i = out.findIndex((l) => mine(l) && l.source.key === key);
      const plus = (q: Parameters<typeof dec>[0]) => { const x = dec(q).plus(by); return billQty((x.lt(0) ? dec(0) : x).toString(), n.unit, n.source.engineVersion); };
      if (i >= 0) out[i] = { ...out[i]!, quantity: plus(out[i]!.quantity), source: { ...out[i]!.source, qty: plus(out[i]!.source.qty) } };
      else if (by.gt(0)) out.push({ ...n, id: `late:${m.id}:${key}`, quantity: plus(0), source: { ...n.source, qty: plus(0) } });
    }
    // counted whole: what still says «not chosen» of a gutter that is chosen is these very pieces
    out = out.filter((l) => !(mine(l) && kindOfKey(l.source.key) === kind && waitedForChoice(l) && !now.has(l.source.key)));
  }
  return out;
}
const isStock = (key: string) => isPart(key, "gutter", "downspout");
