/**
 * #5173 «Лист для бригады» (docs/specs/91): what the crew reads — where to go, how to get in, the notes, the plan, what comes off, what
 * goes up, what to take along, what to do before leaving. Whole feet with «≈»: the crew tapes on site before a cut.
 *
 * - who sees what — the work order's own rules (`workOrderData`: the job, the gate code by `canSeeGateCode`, the team's notes only);
 * - the drawings — the job's estimate's (`jobMeasurements`, as the supplier order), else the newest one of its address;
 * - what to take — the count of the supplier order: the engine's bought parts (`use: "purchase"`) and the parts the client pays for with
 *   the estimate's quantity (changed by hand — kept; a line taken out — not taken along); a splash guard bent of the coil is in the coil.
 *   Read from the drawing, never from the price list: a technician's phone has no price list, and his list is the same as the office's;
 * - NO money at all: no price, no cost, no sum is read here (test/gutterCrewSheet.test.ts).
 * `take` is a list of groups: today one, «Взять с собой»; the stock and the supplier (#5318) add theirs — `kind`, `contact`.
 * Pure: the screen (CrewScreen.tsx) and the paper (crewPdf.ts) only draw it. `t` — the reader's language.
 */
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { DB, ID, Job, Role } from "@/data/types";
import type { Mode } from "@/data/store";
import type { DictKey } from "@/i18n";
import { findJob } from "@/data/jobs";
import { workOrderData, type WorkOrder } from "@/features/workOrderPdf";
import { asGutterData, gutterData, latestFor, measurementOf, type GutterData } from "../data";
import { fromElements } from "../canvas/model";
import { dsLabelFt } from "../canvas/dsLength";
import { partNos } from "../canvas/partNo";
import { linesVersion } from "../estimateVersion";
import { findCorners, runEnds, runLengthIn, toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";
import { matchKey, partView } from "../prices";
import { jobMeasurements } from "../purchase";
import { readRules, rulesOfVersion, toRulesOverride } from "../settings";
import { sizeText } from "../sizeText";
import { wholeFt } from "./crewPlan";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

export interface CrewRow {
  id: string;
  /** what it is on the plan: «№ 1–4», «D1, D2», «G» */
  mark: string;
  text: string;
  value: string;
}
export interface TakeRow { id: string; title: string; note?: string; value: string }
export interface TakeGroup {
  key: string;
  /** own — the one list of today; stock / supplier — #5318 */
  kind: "own" | "stock" | "supplier";
  title: string;
  contact?: { name: string; address?: string; phone?: string };
  rows: TakeRow[];
}
export interface CrewHouse {
  id: string;
  /** its name — only when the job has several drawings */
  label?: string;
  drawing: Drawing;
  strip: CrewRow[];
  put: CrewRow[];
  /** the plan's signs in words */
  legend: string;
}
export interface CrewSheet {
  /** where, when, who, the access, the notes — as the work order lets this person see them (no lines, no checklist) */
  head: Omit<WorkOrder, "lines" | "checklist">;
  houses: CrewHouse[];
  take: TakeGroup[];
}

/* ---------- words ---------- */

/** «№ 1–8, 11» / «D1, D2, D5–D9» */
export function spans(ns: readonly number[], pre = ""): string {
  const s = [...new Set(ns)].sort((a, b) => a - b), out: string[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (s[j + 1] === s[j]! + 1) j++;
    if (j - i > 1) out.push(`${pre}${s[i]}–${pre}${s[j]}`);
    else for (let k = i; k <= j; k++) out.push(`${pre}${s[k]}`);
    i = j + 1;
  }
  return out.join(", ");
}
const groupBy = <T,>(xs: readonly T[], key: (x: T) => string): T[][] => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return [...m.values()];
};
const word = (t: Tr, key: string, raw: string | undefined) => {
  if (!raw) return "";
  const w = t(`${key}.${raw}` as DictKey);
  return w === `${key}.${raw}` ? raw : w;
};
/** #5333: what the drawing says is still to be chosen («profile size color»): the value under it only counts, it is not the choice */
const open = (a: object) => new Set(String((a as { tbd?: unknown }).tbd ?? "").split(/\s+/).filter(Boolean));
/** the engine's own mark of a colour still open (#5333) */
const OPEN_COLOR = "TBD";
export function colorText(t: Tr, a: { color?: string }): string {
  return !a.color?.trim() || a.color === OPEN_COLOR || open(a).has("color") ? t("mod.gutters.crew.noColor") : word(t, "mod.gutters.attr.c", a.color);
}
const pcs = (t: Tr, n: number) => t("mod.gutters.crew.pcs", { n });
const about = (inches: number) => `≈${Math.max(1, wholeFt(inches))}′`;

/* ---------- a drawing ---------- */

const storyOf = (r: DrawnRun) => Number(r.attrs.story) || 1;
const isNew = (r: DrawnRun) => r.attrs.install !== false;

function gutterText(t: Tr, r: DrawnRun): string {
  const o = open(r.attrs);
  const size = o.has("size") ? t("mod.gutters.crew.noSize") : sizeText(r.attrs.size);
  const prof = o.has("profile") ? t("mod.gutters.crew.noKind") : word(t, "mod.gutters.pr.prof", r.attrs.profile);
  return [`Gutter ${size} ${prof}`, word(t, "mod.gutters.attr.m", r.attrs.material), colorText(t, r.attrs)].filter(Boolean).join(", ");
}
function footText(t: Tr, b: DrawnDownspout["bottom"] | undefined): string {
  if (!b || b.kind === "none") return "";
  const w = b.kind === "lower_roof" ? t("mod.gutters.crew.foot.roof") : b.kind === "drain" ? t("mod.gutters.crew.foot.drain") : t("mod.gutters.crew.foot", { what: word(t, "mod.gutters.attr.b", b.kind).toLowerCase() });
  return b.lengthIn ? `${w} ${wholeFt(b.lengthIn)}′` : w;
}

export function crewHouse(t: Tr, d: Drawing, x: { id: string; label?: string; settings?: unknown; over?: ReturnType<typeof toRulesOverride> }): CrewHouse {
  const nos = partNos(d);
  const runs = d.runs.map((r) => ({ r, n: nos.run.get(r.id)! }));
  const runOf = new Map(d.runs.map((r) => [r.id, r]));
  const ds = d.downspouts.filter((z) => runOf.has(z.runId)).map((z) => ({ z, r: runOf.get(z.runId)!, n: (z.outletOnly ? nos.outlet : nos.ds).get(z.id)! }));
  const storeys = new Set(d.runs.map(storyOf)).size > 1;
  const at = (n: number) => (storeys ? `, ${t("mod.gutters.crew.storey", { n })}` : "");
  const no = (xs: { n: number }[]) => `№\u00a0${spans(xs.map((q) => q.n))}`;
  const dn = (xs: { n: number }[]) => spans(xs.map((q) => q.n), "D");
  const long = (xs: { r: DrawnRun }[]) => about(xs.reduce((s, q) => s + runLengthIn(q.r), 0));
  const row = (id: string, mark: string, text: string, value: string): CrewRow => ({ id, mark, text, value });

  /* what comes off: as the engine counts its work (a gutter that only comes off takes its downspouts along) */
  const strip: CrewRow[] = [];
  for (const g of groupBy(runs.filter((q) => isNew(q.r) && q.r.attrs.tearOff), (q) => String(storyOf(q.r)))) strip.push(row(`off-${storyOf(g[0]!.r)}`, no(g), t("mod.gutters.crew.oldGutters") + at(storyOf(g[0]!.r)), long(g)));
  const only = runs.filter((q) => !isNew(q.r));
  if (only.length) strip.push(row("off-only", no(only), t("mod.gutters.crew.onlyOff"), long(only)));
  const guards = runs.filter((q) => q.r.attrs.tearOffGuard);
  if (guards.length) strip.push(row("off-guard", no(guards), t("mod.gutters.crew.oldGuards"), long(guards)));
  const pipes = ds.filter((q) => !q.z.outletOnly);
  const gone = (q: (typeof ds)[number]) => q.z.install === false || !isNew(q.r);
  for (const chain of [false, true]) {
    const of = pipes.filter((q) => !!q.z.chain === chain);
    const both = of.filter((q) => q.z.tearOff && !gone(q)), off = of.filter(gone);
    if (both.length) strip.push(row(chain ? "off-chain" : "off-ds", dn(both), t(chain ? "mod.gutters.crew.oldChains" : "mod.gutters.crew.oldDs"), pcs(t, both.length)));
    if (off.length) strip.push(row(chain ? "off-chain-only" : "off-ds-only", dn(off), t("mod.gutters.crew.onlyOff"), pcs(t, off.length)));
  }

  /* what goes up */
  const put: CrewRow[] = [];
  const up = runs.filter((q) => isNew(q.r));
  groupBy(up, (q) => `${gutterText(t, q.r)}|${storyOf(q.r)}`).forEach((g, i) => put.push(row(`gutter-${i}`, no(g), gutterText(t, g[0]!.r) + at(storyOf(g[0]!.r)), long(g))));
  const guarded = up.filter((q) => (q.r.attrs.guardsIn ?? 0) > 0);
  groupBy(guarded, (q) => String(q.r.attrs.guardType ?? "")).forEach((g, i) => {
    const kind = word(t, "mod.gutters.pr.v.guard", g[0]!.r.attrs.guardType);
    put.push(row(`guard-${i}`, no(g), [t("mod.gutters.pr.p.guard"), kind].filter(Boolean).join(", "), about(g.reduce((s, q) => s + Math.min(q.r.attrs.guardsIn ?? 0, runLengthIn(q.r)), 0))));
  });
  const newDs = ds.filter((q) => !gone(q));
  const dsText = (q: (typeof ds)[number]) => {
    const o = open(q.z), ft = Math.round(dsLabelFt(q.z, q.r.attrs, x.over));
    const kind = o.has("kind") ? t("mod.gutters.crew.noKind") : q.z.shape === "round" ? t("mod.gutters.pr.dsKind.round") : "";
    const name = ["Downspout", o.has("size") ? t("mod.gutters.crew.noSize") : sizeText(q.z.size), kind].filter(Boolean).join(" ");
    const foot = footText(t, q.z.bottom);
    return [name, colorText(t, q.z), ft > 0 ? t("mod.gutters.crew.height", { ft }) : ""].filter(Boolean).join(", ") + (foot ? ` → ${foot}` : "");
  };
  groupBy(newDs.filter((q) => !q.z.outletOnly && !q.z.chain), (q) => `${dsText(q)}|${storyOf(q.r)}`).forEach((g, i) => put.push(row(`ds-${i}`, dn(g), dsText(g[0]!) + at(storyOf(g[0]!.r)), pcs(t, g.length))));
  const chains = newDs.filter((q) => q.z.chain);
  if (chains.length) put.push(row("chain", dn(chains), "Rain chain", pcs(t, chains.length)));
  const outlets = newDs.filter((q) => q.z.outletOnly);
  if (outlets.length) put.push(row("outlet", spans(outlets.map((q) => q.n), "O"), t("mod.gutters.crew.outletOnly"), pcs(t, outlets.length)));
  const found = findCorners(d), ends = runEnds(d, found);
  const capped = up.map((q) => ({ n: q.n, caps: (ends[q.r.id] ?? []).filter((e) => e?.kind === "cap").length })).filter((q) => q.caps > 0);
  const caps = capped.reduce((n, q) => n + q.caps, 0);
  if (caps) put.push(row("cap", "E", t("mod.gutters.crew.caps", { list: spans(capped.map((q) => q.n)) }), pcs(t, caps)));
  const corners = toMeasurement(d, { method: readRules(x.settings).corner }).corners;
  const splash = corners.filter((c) => c.splashGuard).length;
  if (splash) put.push(row("splash", "G", t("mod.gutters.crew.splash"), pcs(t, splash)));
  for (const m of ["cut", "strip", "prefab"] as const) {
    const n = corners.filter((c) => c.method === m).length;
    if (n) put.push(row(`miter-${m}`, t("mod.gutters.crew.corners"), t(`mod.gutters.crew.miter.${m}` as DictKey), pcs(t, n)));
  }

  const storey = Math.max(...d.runs.map(storyOf), 1);
  const legend = [
    t("mod.gutters.crew.leg.no"),
    pipes.length ? "D — downspout" : "",
    outlets.length ? "O — outlet" : "",
    caps ? "E — end cap" : "",
    splash ? "G — splash guard" : "",
    storeys ? t(storey > 2 ? "mod.gutters.crew.leg.upper" : "mod.gutters.crew.leg.second") : "",
    only.length ? t("mod.gutters.crew.leg.dash") : "",
    pipes.some((q) => gone(q) && isNew(q.r)) ? t("mod.gutters.crew.leg.dsOff") : "",
  ].filter(Boolean).join(" · ");
  return { id: x.id, ...(x.label ? { label: x.label } : {}), drawing: d, strip, put, legend };
}

/* ---------- what to take ---------- */

interface Need { part: PartQty; qty: number; sides?: Record<string, number> }

/** one drawing's things to take along, by the price key (so «the same part» is the estimate's own notion) */
function needsOf(d: Drawing, id: string, db: DB, job: Job): Need[] {
  const settings = db.company?.modules?.gutters?.settings;
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const opt = est?.doc ? (est.doc.options.find((o) => o.id === est.approval?.optionId) ?? (est.doc.options.length === 1 ? est.doc.options[0] : undefined)) : undefined;
  const mine = (opt?.lines ?? []).filter((l) => {
    const s = l.source as { module?: unknown; measurementId?: unknown } | undefined;
    return s?.module === "gutters" && s.measurementId === id;
  });
  const over = mine.length ? rulesOfVersion(settings, linesVersion(est, id)) : toRulesOverride(settings);
  const parts = computeGutterParts(toMeasurement(d, { method: readRules(settings).corner }), over).parts.filter((p) => p.kind === "material" && p.use !== "estimate");
  const out = new Map<string, Need>();
  for (const p of parts) {
    if (p.attrs.part === "splash_guard" && (over.splashCoilIn ?? 0) > 0) continue;
    const key = `${p.use === "purchase" ? "buy" : "both"}|${p.use === "purchase" ? `${p.key.split(".")[0]}|` : ""}${matchKey(p)}`;
    const n = out.get(key) ?? { part: p, qty: 0 };
    n.qty += Number(p.qty) || 0;
    const side = p.attrs.part === "end_cap" ? p.attrs.side : undefined;
    if (side === "L" || side === "R") n.sides = { ...n.sides, [side]: (n.sides?.[side] ?? 0) + (Number(p.qty) || 0) };
    out.set(key, n);
  }
  if (mine.length)
    for (const [key, n] of out) {
      if (n.part.use === "purchase") continue;
      const own = mine.filter((l) => (l.source as { key?: string }).key === matchKey(n.part));
      const taken = own.filter((l) => !l.optional || l.selected);
      const qty = taken.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
      if (!(qty > 0)) out.delete(key);
      else if (Math.abs(qty - n.qty) > 1e-6) {
        n.qty = qty;
        delete n.sides; // changed by hand: which side is not said
      }
    }
  return [...out.values()].filter((n) => n.qty > 0);
}

const SECTION = ["gutter", "corners_caps", "downspouts", "adapters", "ds_bottom", "guards", "fasteners", "consumables"];
const sectionAt = (s: string) => (SECTION.indexOf(s) + 1 || SECTION.length + 1);

function takeRows(t: Tr, needs: readonly Need[]): TakeRow[] {
  const rows = [...needs].sort((a, b) => sectionAt(a.part.section) - sectionAt(b.part.section)).map((n) => {
    const v = partView(t, n.part);
    const color = n.part.attrs.color && v.props.length ? colorText(t, { color: n.part.attrs.color }) : "";
    const sides = n.sides && n.sides.L && n.sides.R ? n.sides : undefined;
    // a downspout is taken in sticks: how long one is
    const stick = n.part.key.startsWith("dsstick.") ? ` × ${wholeFt(Number(n.part.attrs.stickIn) || Number(n.part.why?.params?.stickIn) || 120)}′` : "";
    const unit = n.part.unit, q = Math.ceil(n.qty - 1e-6);
    return {
      id: `${n.part.use}:${n.part.key}`,
      title: [v.title + stick + (sides ? " L / R" : n.sides ? ` ${n.sides.L ? "L" : "R"}` : ""), color].filter(Boolean).join(", "),
      props: v.props.filter((p) => p !== color),
      value: unit === "ft" ? `${q}′` : sides ? `${Math.ceil(sides.L!)} / ${Math.ceil(sides.R!)}` : unit === "ea" ? pcs(t, q) : `${q} ${word(t, "mod.gutters.view.u", unit)}`,
    };
  });
  // two rows of one name are told apart by the rest of their properties
  return rows.map(({ props, ...r }) => (rows.filter((o) => o.title === r.title).length > 1 && props.length ? { ...r, note: props.join(", ") } : r));
}

/* ---------- the sheet ---------- */

/** the measurements of a job: its estimate's, else the newest of its address (a lead that got the address keeps its own) */
export function crewMeasurements(db: Pick<DB, "estimates" | "leads" | "moduleData">, job: Pick<Job, "estimateId" | "propertyId">): string[] {
  const g: GutterData = gutterData(db);
  const drawn = (id: string) => g.elements.some((e) => e.measurementId === id && e.kind === "run");
  const byEstimate = jobMeasurements(db, job).filter((id) => g.measurements.some((m) => m.id === id) && drawn(id));
  if (byEstimate.length) return byEstimate;
  if (!job.propertyId) return [];
  const leadIds = db.leads.filter((l) => l.propertyId === job.propertyId).map((l) => l.id);
  const m = latestFor(asGutterData({ ...g, measurements: g.measurements.filter((x) => drawn(x.id)) }), { propertyId: job.propertyId, leadIds });
  return m ? [m.id] : [];
}

/** the sheet as this person may see it; null — the job is not his (or gone) */
export function crewSheet(db: DB, jobId: ID, who: { role: Role; mode: Mode; me: ID; visitId?: ID }, t: Tr, now = Date.now()): CrewSheet | null {
  const w = workOrderData(db, jobId, who, now);
  const job = findJob(db, jobId);
  if (!w || !job) return null;
  const { lines, checklist: _c, ...head } = w;
  const settings = db.company?.modules?.gutters?.settings;
  const est = db.estimates.find((e) => e.id === job.estimateId);
  const ids = crewMeasurements(db, job);
  const g = gutterData(db);
  const houses: CrewHouse[] = [], needs = new Map<string, Need>();
  ids.forEach((id, i) => {
    const found = measurementOf(g, id);
    const d = fromElements(found?.elements ?? []);
    if (!found || !d.runs.length) return;
    const over = jobMeasurements(db, job).includes(id) ? rulesOfVersion(settings, linesVersion(est, id)) : toRulesOverride(settings);
    houses.push(crewHouse(t, d, { id, ...(ids.length > 1 ? { label: found.m.label?.trim() || `#${i + 1}` } : {}), settings, over }));
    for (const n of needsOf(d, id, db, job)) {
      const key = `${n.part.use}|${n.part.key.split(".")[0]}|${matchKey(n.part)}`, was = needs.get(key);
      if (!was) needs.set(key, n);
      else {
        const { sides: a, ...rest } = was;
        needs.set(key, { ...rest, qty: was.qty + n.qty, ...(a && n.sides ? { sides: { L: (a.L ?? 0) + (n.sides.L ?? 0), R: (a.R ?? 0) + (n.sides.R ?? 0) } } : {}) });
      }
    }
  });
  // the rest of the job's material a person wrote himself (a ladder, a downspout of another make): by the line's own words
  const ours = new Set<string>();
  for (const o of est?.doc?.options ?? []) for (const l of o.lines) {
    const s = l.source as { module?: unknown; name?: unknown } | undefined;
    if (s?.module !== "gutters") continue;
    ours.add(l.name);
    if (typeof s.name === "string") ours.add(s.name);
  }
  const rows = takeRows(t, [...needs.values()]);
  lines.filter((l) => l.material && !ours.has(l.name)).forEach((l, i) => rows.push({ id: `line:${i}:${l.name}`, title: l.name, value: l.unit === "ea" || !l.unit ? pcs(t, Number(l.qty) || 1) : `${l.qty} ${l.unit}` }));
  return { head, houses, take: rows.length ? [{ key: "own", kind: "own", title: t("mod.gutters.crew.take"), rows }] : [] };
}
