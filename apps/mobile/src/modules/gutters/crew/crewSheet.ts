/**
 * #5173 «Лист для бригады» (docs/specs/91): what the crew reads — where to go, how to get in, the approved changes, the notes, the plan, what
 * comes off, what goes up, what to take along. Whole feet with «≈»: the crew tapes on site before a cut.
 *
 * - who sees what — the work order's own rules (`workOrderData`: the job, the gate code by `canSeeGateCode`, the team's notes only);
 * - there is a sheet only for a job whose estimate is made of a drawing (`crewMeasurements`): a drawing that merely stands on the same address
 *   is another job's — the crew that came to fix a tap is never told to take the gutters off;
 * - the crew does what is SOLD: the signed option with the add-ons the client took (`soldLines`, the supplier order's own rule); the drawing
 *   says where. The two cannot be told together (soldDrawing.ts `differs`) — the estimate's own lines stand here, `byEstimate`;
 * - what to take — the count of the supplier order; the estimate's quantity where the client pays by the piece; a person's own lines — always.
 *   Read from the drawing and the estimate, never from the price list: a technician's phone has none, and his list is the office's;
 * - NO money at all: no price, no cost, no sum is read here (test/gutterCrewSheet.test.ts).
 * `take` is a list of groups: today one, «Взять с собой»; the stock and the supplier (#5318) add theirs — `kind`, `contact`.
 * Pure: the screen (CrewScreen.tsx) and the paper (crewPdf.ts) only draw it. `t` — the reader's language.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { DB, Estimate, ID, Job, Role } from "@/data/types";
import type { Mode } from "@/data/store";
import type { DictKey } from "@/i18n";
import { findJob } from "@/data/jobs";
import { changeOrdersOf } from "@/features/changeOrder/changeOrderSheetRule";
import { linesOf, shownLineQty } from "@/features/jobLines";
import { isSold, soldLines, soldOption } from "@/features/soldLines";
import { workOrderData, type WorkOrder } from "@/features/workOrderPdf";
import { gutterData, measurementOf } from "../data";
import { drawingOf } from "../canvas/readDrawing";
import { aboutOf } from "../photoParts";
import { ABOUT } from "../canvas/format";
import { dsLabelFt } from "../canvas/dsLength";
import { partNos, type PartNos } from "../canvas/partNo";
import { linesVersion } from "../estimateVersion";
import { findCorners, runEnds, runLengthIn, toMeasurement, withoutDuplicates, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";
import { matchKey, partView } from "../prices";
import { anyOpen, openInSize, openOf as openInDrawing } from "../canvas/undecided";
import { chosenEstimate, jobMeasurements } from "../purchase";
import { readRules, rulesOfVersion, toRulesOverride } from "../settings";
import { sizeText } from "../sizeText";
import { wholeFt } from "./crewPlan";
import { likeGutters } from "./ownWork";
import { drawnOnly, OPEN_COLOR, openOf, soldDrawing, toldLine, withOpenColors, type Need, type SoldDrawing } from "./soldDrawing";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

export interface CrewRow {
  id: string;
  /** what it is on the plan: «№ 1–4», «D1, D2», «G» */
  mark: string;
  text: string;
  /** the words of `text` the paper prints bold: the size, the colour, «only comes off» */
  strong?: string[];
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
  /** the numbers of the whole drawing: a part that is not sold leaves the plan, the others keep theirs */
  nos: PartNos;
  idle: ReadonlySet<string>;
  splash: boolean;
  caps: boolean;
  strip: CrewRow[];
  put: CrewRow[];
  /** the plan's signs in words */
  legend: string;
}
export interface CrewSheet {
  /** where, when, who, the access, the notes — as the work order lets this person see them (no lines, no checklist) */
  head: Omit<WorkOrder, "lines" | "checklist">;
  /** no sheet for this job, and why: its estimate is not on this phone (a technician's — only while he has a visit there) / it has no drawing */
  none?: "estimate" | "drawing";
  /** nobody signed the estimate yet */
  unsigned: boolean;
  /** #3557: the gutters whose length is read off a photo («№ 1–4»): farther off than a tape's ±1′ — said before anything is cut */
  byPhoto?: string;
  /** the approved change orders' lines */
  changes: CrewRow[];
  /** a change order came without its prices (a technician's): whether a line is added or taken out is not known here — the office says */
  changesAsk?: true;
  /** the signed estimate and the drawing do not tell the same: the estimate's own lines — what to do */
  byEstimate?: CrewRow[];
  /** works of the estimate with no row on the sheet, as they are written: a person's own that are not about the gutters (a permit, a dumpster),
   *  the module's under another name («Hang new gutters») */
  also: CrewRow[];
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
/** the colour in words: one still open is said so; bare copper and zinc have none */
export function colorText(t: Tr, a: { color?: string }): string {
  if (a.color === OPEN_COLOR || openOf(a).has("color")) return t("mod.gutters.crew.noColor");
  return a.color?.trim() ? word(t, "mod.gutters.attr.c", a.color) : "";
}
const pcs = (t: Tr, n: number) => t(n === 1 ? "mod.gutters.crew.pc" : "mod.gutters.crew.pcs", { n });
const feetOf = (inches: number) => Math.max(1, wholeFt(inches));
/** a quantity as the crew counts it: «145′», «4 pcs», «20 sq ft» */
const amount = (t: Tr, q: number, unit: string | undefined) => (unit === "ft" ? `${q}′` : !unit || unit === "ea" ? pcs(t, q) : `${q} ${word(t, "mod.gutters.view.u", unit)}`);
const qtyOf = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

/* ---------- a drawing ---------- */

const storyOf = (r: DrawnRun) => Number(r.attrs.story) || 1;
const isNew = (r: DrawnRun) => r.attrs.install !== false;

/** «5″ K-Style» */
function gutterKind(t: Tr, r: DrawnRun): string {
  const o = openOf(r.attrs);
  const size = o.has("size") ? t("mod.gutters.crew.noSize") : sizeText(r.attrs.size);
  const prof = o.has("profile") ? t("mod.gutters.crew.noKind") : word(t, "mod.gutters.pr.prof", r.attrs.profile);
  return `${size} ${prof}`;
}
function gutterText(t: Tr, r: DrawnRun): string {
  return [`Gutter ${gutterKind(t, r)}`, word(t, "mod.gutters.attr.m", r.attrs.material), colorText(t, r.attrs)].filter(Boolean).join(", ");
}
function footText(t: Tr, b: DrawnDownspout["bottom"] | undefined): string {
  if (!b || b.kind === "none") return "";
  const w = b.kind === "lower_roof" ? t("mod.gutters.crew.foot.roof") : b.kind === "drain" ? t("mod.gutters.crew.foot.drain") : t("mod.gutters.crew.foot", { what: word(t, "mod.gutters.attr.b", b.kind).toLowerCase() });
  return b.lengthIn ? `${w} ${wholeFt(b.lengthIn)}′` : w;
}

export function crewHouse(t: Tr, sold: Pick<SoldDrawing, "d" | "idle" | "splash" | "caps" | "words">, x: { id: string; label?: string; settings?: unknown; over?: ReturnType<typeof toRulesOverride>; nos: PartNos }): CrewHouse {
  const { d, idle } = sold, { nos } = x;
  // a gutter nobody works on is the house's outline: no number, no row
  const runs = d.runs.filter((r) => !idle.has(r.id)).map((r) => ({ r, n: nos.run.get(r.id)! }));
  const runOf = new Map(d.runs.map((r) => [r.id, r]));
  const ds = d.downspouts.filter((z) => runOf.has(z.runId)).map((z) => ({ z, r: runOf.get(z.runId)!, n: (z.outletOnly ? nos.outlet : nos.ds).get(z.id)! }));
  const storeys = new Set(d.runs.map(storyOf)).size > 1;
  const at = (n: number) => (storeys ? `, ${t("mod.gutters.crew.storey", { n })}` : "");
  const no = (xs: { n: number }[]) => `№\u00a0${spans(xs.map((q) => q.n))}`;
  const dn = (xs: { n: number }[]) => spans(xs.map((q) => q.n), "D");
  // the sum of the feet written on the plan: the crew adds them up and gets the same
  const long = (xs: { r: DrawnRun }[]) => `≈${xs.reduce((s, q) => s + feetOf(runLengthIn(q.r)), 0)}′`;
  const row = (id: string, mark: string, text: string, value: string, strong: (string | false | undefined)[] = []): CrewRow => {
    const bold = strong.filter((w): w is string => !!w);
    return { id, mark, text, value, ...(bold.length ? { strong: bold } : {}) };
  };

  /** the estimate's own name for the thing, when it is not the module's: said instead of the sheet's words */
  const by = (...ids: string[]) => [...new Set(ids.flatMap((id) => sold.words.get(id) ?? []))].join(", ");
  const ofRuns = (pre: string, xs: { r: DrawnRun }[]) => by(...xs.map((q) => `${pre}:${q.r.id}`));
  const ofDs = (pre: string, xs: { z: DrawnDownspout }[]) => by(...xs.map((q) => `${pre}:${q.z.id}`));

  /* what comes off: as the engine counts its work (a gutter that only comes off takes its downspouts along) */
  const strip: CrewRow[] = [];
  for (const g of groupBy(runs.filter((q) => isNew(q.r) && q.r.attrs.tearOff), (q) => String(storyOf(q.r)))) strip.push(row(`off-${storyOf(g[0]!.r)}`, no(g), (ofRuns("off", g) || t("mod.gutters.crew.oldGutters")) + at(storyOf(g[0]!.r)), long(g)));
  const only = runs.filter((q) => !isNew(q.r));
  if (only.length) strip.push(row("off-only", no(only), ofRuns("off", only) || t("mod.gutters.crew.onlyOff"), long(only), [t("mod.gutters.crew.onlyOffWord")]));
  const guards = runs.filter((q) => q.r.attrs.tearOffGuard);
  if (guards.length) strip.push(row("off-guard", no(guards), ofRuns("goff", guards) || t("mod.gutters.crew.oldGuards"), long(guards)));
  const pipes = ds.filter((q) => !q.z.outletOnly);
  const gone = (q: (typeof ds)[number]) => q.z.install === false || !isNew(q.r);
  for (const chain of [false, true]) {
    const of = pipes.filter((q) => !!q.z.chain === chain);
    const both = of.filter((q) => q.z.tearOff && !gone(q)), off = of.filter(gone);
    if (both.length) strip.push(row(chain ? "off-chain" : "off-ds", dn(both), ofDs("dsoff", both) || t(chain ? "mod.gutters.crew.oldChains" : "mod.gutters.crew.oldDs"), pcs(t, both.length)));
    if (off.length) strip.push(row(chain ? "off-chain-only" : "off-ds-only", dn(off), ofDs("dsoff", off) || t("mod.gutters.crew.onlyOff"), pcs(t, off.length), [t("mod.gutters.crew.onlyOffWord")]));
  }


  /* what goes up */
  const put: CrewRow[] = [];
  const up = runs.filter((q) => isNew(q.r));
  groupBy(up, (q) => `${ofRuns("up", [q]) || gutterText(t, q.r)}|${storyOf(q.r)}`).forEach((g, i) => {
    const name = ofRuns("up", [g[0]!]);
    put.push(row(`gutter-${i}`, no(g), (name || gutterText(t, g[0]!.r)) + at(storyOf(g[0]!.r)), long(g), name ? [name] : [gutterKind(t, g[0]!.r), colorText(t, g[0]!.r.attrs)]));
  });
  const guarded = up.filter((q) => (q.r.attrs.guardsIn ?? 0) > 0);
  groupBy(guarded, (q) => ofRuns("guard", [q]) || String(q.r.attrs.guardType ?? "")).forEach((g, i) => {
    const kind = word(t, "mod.gutters.pr.v.guard", g[0]!.r.attrs.guardType);
    put.push(row(`guard-${i}`, no(g), ofRuns("guard", g) || [t("mod.gutters.pr.p.guard"), kind].filter(Boolean).join(", "), `≈${g.reduce((s, q) => s + feetOf(Math.min(q.r.attrs.guardsIn ?? 0, runLengthIn(q.r))), 0)}′`));
  });
  const newDs = ds.filter((q) => !gone(q));
  const dsText = (q: (typeof ds)[number]) => {
    const o = openOf(q.z), ft = Math.round(dsLabelFt(q.z, q.r.attrs, x.over));
    const kind = o.has("kind") ? t("mod.gutters.crew.noKind") : q.z.shape === "round" ? t("mod.gutters.pr.dsKind.round") : "";
    const name = ["Downspout", o.has("size") ? t("mod.gutters.crew.noSize") : sizeText(q.z.size), kind].filter(Boolean).join(" ");
    // the foot's own line may be called otherwise too: then no size of ours (an extension's length)
    const its = q.z.bottom?.kind === "splash_block" || q.z.bottom?.kind === "extension" ? by(q.z.bottom.kind) : "";
    const foot = its ? t("mod.gutters.crew.foot", { what: its }) : footText(t, q.z.bottom);
    const said = ofDs("ds", [q]);
    if (said) return [said, ft > 0 ? t("mod.gutters.crew.height", { ft }) : ""].filter(Boolean).join(", ") + (foot ? ` → ${foot}` : "");
    return [name, colorText(t, q.z), ft > 0 ? t("mod.gutters.crew.height", { ft }) : ""].filter(Boolean).join(", ") + (foot ? ` → ${foot}` : "");
  };
  groupBy(newDs.filter((q) => !q.z.outletOnly && !q.z.chain), (q) => `${dsText(q)}|${storyOf(q.r)}`).forEach((g, i) => put.push(row(`ds-${i}`, dn(g), dsText(g[0]!) + at(storyOf(g[0]!.r)), pcs(t, g.length), ofDs("ds", [g[0]!]) ? [ofDs("ds", [g[0]!])] : [openOf(g[0]!.z).has("size") ? "" : sizeText(g[0]!.z.size), colorText(t, g[0]!.z)])));
  const chains = newDs.filter((q) => q.z.chain);
  if (chains.length) put.push(row("chain", dn(chains), ofDs("ds", chains) || "Rain chain", pcs(t, chains.length)));
  const outlets = newDs.filter((q) => q.z.outletOnly);
  if (outlets.length) put.push(row("outlet", spans(outlets.map((q) => q.n), "O"), ofDs("ds", outlets) || t("mod.gutters.crew.outletOnly"), pcs(t, outlets.length)));
  const found = findCorners(d), ends = runEnds(d, found);
  const capped = up.map((q) => ({ n: q.n, caps: (ends[q.r.id] ?? []).filter((e) => e?.kind === "cap").length })).filter((q) => q.caps > 0);
  // the number is the list's «to take» one: the two never tell two things
  const caps = capped.length ? Math.ceil(sold.caps - 1e-6) : 0;
  if (caps) put.push(row("cap", "E", by("end_cap") || t("mod.gutters.crew.caps", { list: spans(capped.map((q) => q.n)) }), pcs(t, caps)));
  const corners = toMeasurement({ ...d, runs: d.runs.filter((r) => !idle.has(r.id)) }, { method: readRules(x.settings).corner }).corners;
  const splash = Math.ceil(sold.splash - 1e-6);
  if (splash) put.push(row("splash", "G", by("splash_guard") || t("mod.gutters.crew.splash"), pcs(t, splash)));
  for (const m of ["cut", "strip", "prefab"] as const) {
    const n = corners.filter((c) => c.method === m).length;
    if (n) put.push(row(`miter-${m}`, t("mod.gutters.crew.corners"), (m === "cut" && by("corner")) || t(`mod.gutters.crew.miter.${m}` as DictKey), pcs(t, n)));
  }

  const storey = Math.max(...d.runs.map(storyOf), 1);
  const legend = [
    runs.length ? t("mod.gutters.crew.leg.no") : "",
    pipes.length ? "D — downspout" : "",
    outlets.length ? "O — outlet" : "",
    caps ? "E — end cap" : "",
    splash ? "G — splash guard" : "",
    storeys ? t(storey > 2 ? "mod.gutters.crew.leg.upper" : "mod.gutters.crew.leg.second") : "",
    only.length ? t("mod.gutters.crew.leg.dash") : "",
    pipes.some((q) => gone(q) && isNew(q.r)) ? t("mod.gutters.crew.leg.dsOff") : "",
    idle.size ? t("mod.gutters.crew.leg.idle") : "",
  ].filter(Boolean).join(" · ");
  return { id: x.id, ...(x.label ? { label: x.label } : {}), drawing: d, nos, idle, splash: splash > 0, caps: caps > 0, strip, put, legend };
}

/* ---------- what to take ---------- */

const SECTION = ["gutter", "corners_caps", "downspouts", "adapters", "ds_bottom", "guards", "fasteners", "consumables"];
const sectionAt = (s: string) => (SECTION.indexOf(s) + 1 || SECTION.length + 1);
/** a row before its words are final: rows of the same thing are added up first */
interface Item { id: string; title: string; props: string[]; unit: string | undefined; qty: number; sides?: Record<string, number>; names: string[]; /** its feet are of a gutter read off a photo */ about?: boolean }

function partItem(t: Tr, n: Need, about = false): Item {
  const { color: raw, ...attrs } = n.part.attrs;
  const v = partView(t, { ...n.part, attrs });
  const color = raw ? colorText(t, { color: raw }) : "";
  // a downspout is taken in sticks: how long one is
  const stick = n.part.key.startsWith("dsstick.") ? ` × ${wholeFt(Number(n.part.attrs.stickIn) || Number(n.part.why?.params?.stickIn) || 120)}′` : "";
  return {
    id: `${n.part.use === "purchase" ? `buy:${n.part.key.split(".")[0]}` : "both"}:${matchKey(n.part)}`,
    title: v.title + stick, props: [color, ...v.props].filter(Boolean), unit: n.part.unit, qty: n.qty, ...(n.sides ? { sides: n.sides } : {}), names: n.names ?? [], ...(about ? { about } : {}),
  };
}
/** a line of the estimate or of the job as it is written */
const lineItem = (l: { name: string; unit?: string; quantity: unknown; ref: string }): Item => ({ id: `line:${l.ref}|${l.unit ?? "ea"}`, title: l.name, props: [], unit: l.unit || "ea", qty: qtyOf(l.quantity), names: [l.name] });

function takeRows(t: Tr, items: readonly Item[]): TakeRow[] {
  const rows: Item[] = [];
  for (const x of items) {
    const same = rows.find((r) => r.unit === x.unit && ((r.title === x.title && r.props.join("|") === x.props.join("|")) || (!x.props.length && r.names.includes(x.title))));
    if (!same) rows.push({ ...x });
    else {
      same.qty += x.qty;
      same.names = [...same.names, ...x.names];
      if (x.about) same.about = true;
      if (same.sides && x.sides) same.sides = { L: (same.sides.L ?? 0) + (x.sides.L ?? 0), R: (same.sides.R ?? 0) + (x.sides.R ?? 0) };
      else delete same.sides;
    }
  }
  return rows.map((r) => {
    // the colour is always said; two rows of one name are told apart by the rest of their properties
    const [first, ...rest] = r.props, twin = rows.some((o) => o !== r && o.title === r.title && o.props[0] === first);
    const both = r.sides && r.sides.L && r.sides.R ? r.sides : undefined;
    const side = both ? " L / R" : r.sides ? ` ${r.sides.L ? "L" : "R"}` : "";
    return {
      id: r.id,
      title: [r.title + side, first].filter(Boolean).join(", "),
      ...(twin && rest.length ? { note: rest.join(", ") } : {}),
      value: both ? `${Math.ceil(both.L!)} / ${Math.ceil(both.R!)}` : (r.about ? ABOUT : "") + amount(t, r.id.startsWith("line:") ? qtyOf(r.qty) : Math.ceil(r.qty - 1e-6), r.unit),
    };
  });
}

/* ---------- the sheet ---------- */

/** the drawings a job's estimate is made of (as the supplier order takes them); none — the job has no crew's sheet */
export function crewMeasurements(db: Pick<DB, "estimates" | "moduleData">, job: Pick<Job, "estimateId">): string[] {
  const g = gutterData(db);
  const est = db.estimates.find((e) => e.id === job.estimateId);
  if (!est || est.status === "declined") return [];
  return jobMeasurements(db, job).filter((id) => g.measurements.some((m) => m.id === id) && g.elements.some((e) => e.measurementId === id && e.kind === "run"));
}
/** signed by the client: from here the estimate is what is sold */
const isSigned = (e: Pick<Estimate, "status">) => e.status === "approved" || e.status === "awaiting_countersign";
const ofGutters = (l: CustomLine, id?: string) => {
  const s = l.source as { module?: unknown; measurementId?: unknown } | undefined;
  return s?.module === "gutters" && (id === undefined || s.measurementId === id);
};

/**
 * #5333: a colour or a size chosen after the signature is the sold one — the supplier's order reads the estimate so (`chosenEstimate`), and so
 * does the sheet; undefined — nothing waited, or something waits still. The words stay the estimate's own.
 */
function chosenOf(db: DB, job: Job, est: Estimate, ids: readonly string[]): Estimate | undefined {
  const g = gutterData(db);
  if (!isSigned(est) || ids.some((id) => anyOpen(openInDrawing(drawingOf(g, id))))) return undefined;
  // a size or a kind waited: the estimate had the feet alone, its hangers and corners are written by «Обновить смету» — till then the banner
  if (soldLines(est).some((l) => ofGutters(l) && openInSize(/(?:^|\|)size=([^|]*)/.exec(String((l.source as { key?: unknown }).key))?.[1]).length)) return undefined;
  const now = chosenEstimate(job, db, est);
  if (now === est || !now.doc) return undefined;
  const was = new Map((est.doc?.options ?? []).flatMap((o) => o.lines.map((l) => [l.id, l.name] as const)));
  const named = now.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => {
    if (l.name) return l;
    const name = was.get(l.id) ?? "";
    return { ...l, name, ...(l.source ? { source: { ...l.source, name } } : {}) };
  }) }));
  // a line nobody can name is no line of a sheet
  return named.some((o) => o.lines.some((l) => !l.name)) ? undefined : { ...now, doc: { ...now.doc, options: named } };
}

/** how exact the sheet's lengths are: a tape's ±1′, or a photo's — and which gutters those are */
export const lengthNote = (t: Tr, x: Pick<CrewSheet, "byPhoto">) => ({
  title: t(x.byPhoto ? "mod.gutters.pdf.byPhoto" : "mod.gutters.crew.about"),
  hint: [x.byPhoto ? `${x.byPhoto}.` : "", t("mod.gutters.crew.aboutHint")].filter(Boolean).join(" "),
});

/** the sheet as this person may see it; null — the job is not his (or gone) */
export function crewSheet(db: DB, jobId: ID, who: { role: Role; mode: Mode; me: ID; visitId?: ID }, t: Tr, now = Date.now()): CrewSheet | null {
  const job = findJob(db, jobId), est = db.estimates.find((e) => e.id === job?.estimateId);
  const chosen = job && est ? chosenOf(db, job, est, crewMeasurements(db, job)) : undefined;
  const s = chosen ? sheetOf({ ...db, estimates: db.estimates.map((e) => (e === est ? chosen : e)) }, jobId, who, t, now) : null;
  // with the choice in it the two still differ — the estimate's lines as they were signed
  return s && !s.byEstimate ? s : sheetOf(db, jobId, who, t, now);
}
function sheetOf(db: DB, jobId: ID, who: { role: Role; mode: Mode; me: ID; visitId?: ID }, t: Tr, now: number): CrewSheet | null {
  const w = workOrderData(db, jobId, who, now);
  const job = findJob(db, jobId);
  if (!w || !job) return null;
  const { lines: _l, checklist: _c, ...head } = w;
  const none = (why: "estimate" | "drawing"): CrewSheet => ({ head, none: why, unsigned: false, changes: [], also: [], houses: [], take: [] });
  const est = db.estimates.find((e) => e.id === job.estimateId);
  if (!est) return none(job.estimateId ? "estimate" : "drawing");
  const ids = crewMeasurements(db, job);
  if (!ids.length) return none("drawing");

  const settings = db.company?.modules?.gutters?.settings, corner = { method: readRules(settings).corner };
  const g = gutterData(db), signed = isSigned(est);
  const option = soldOption(est)?.lines ?? [], took = soldLines(est), sold = new Set(option.filter((l) => isSold(est, l)));
  const found = ids.map((id, i) => {
    const m = measurementOf(g, id)!, d = withOpenColors(withoutDuplicates(drawingOf(g, id)));
    const over = signed ? rulesOfVersion(settings, linesVersion(est, id)) : toRulesOverride(settings);
    const house = signed ? soldDrawing(d, option.filter((l) => ofGutters(l, id)), sold, over, corner) : drawnOnly(d, over, corner);
    return { id, d, over, house, nos: partNos(d), label: ids.length > 1 ? m.m.label?.trim() || t("mod.gutters.crew.house", { n: i + 1 }) : undefined };
  });

  // gutters work a person wrote himself has no place on the drawing: the estimate says it all then. So it does when his line is a second one of
  // a thing the sheet counts, and — by any name, a permit too — when something drawn is not sold: his line may be that very thing, and a needless
  // banner is safer than a false «no new one goes up». With all of it sold a permit, a dumpster, a ladder stands in `also`
  const own = took.filter((l) => !ofGutters(l)), told = new Set(took.filter((l) => ofGutters(l) && toldLine(l)).map((l) => l.name));
  const his = own.some((l) => told.has(l.name) || (likeGutters(l.name) && (l.group !== "material" || l.unit === "ft"))) || (own.length > 0 && found.some((x) => x.house.cut));
  // a house of the estimate whose drawing is not on this phone: never silent about it
  const absent = took.some((l) => ofGutters(l) && !ids.includes(String((l.source as { measurementId?: unknown }).measurementId)));
  const differs = absent || (signed && (his || found.some((x) => x.house.differs)));
  const houses = found.map((x) => {
    // told by the estimate, the drawing is only the place: all of it, nothing on it «not touched» or «only comes off» by our guess
    const h = crewHouse(t, differs ? drawnOnly(x.d, x.over, corner) : x.house, { id: x.id, ...(x.label ? { label: x.label } : {}), settings, over: x.over, nos: x.nos });
    return differs ? { ...h, strip: [], put: [] } : h;
  });
  /** what is done, not only brought: work, and what the client buys by the foot */
  const isWork = (l: CustomLine) => l.group !== "material" || l.unit === "ft";
  const rowOf = (l: CustomLine): CrewRow => ({ id: l.id, mark: l.name, text: "", value: amount(t, qtyOf(l.quantity), l.unit) });
  const byEstimate = differs ? took.filter(isWork).map(rowOf) : undefined, also = differs ? [] : [...found.flatMap((x) => x.house.works), ...own.filter((l) => l.group !== "material")].map(rowOf);

  const refOf = (l: CustomLine) => (ofGutters(l) ? String((l.source as { key?: unknown }).key ?? l.name) : l.name);
  const asLine = (l: CustomLine) => lineItem({ name: l.name, unit: l.unit, quantity: l.quantity, ref: refOf(l) });
  const needs = found.flatMap((x) => { const about = aboutOf(x.d.runs); return (differs ? x.house.small : x.house.needs).map((n) => ({ n, about: about(n.part) })); }).sort((a, b) => sectionAt(a.n.part.section) - sectionAt(b.n.part.section));
  const items: Item[] = [
    ...(differs ? took.filter((l) => ofGutters(l) && l.group === "material").map(asLine) : []),
    ...needs.map((x) => partItem(t, x.n, x.about)),
    ...(differs ? [] : found.flatMap((x) => x.house.kept.map(asLine))),
    // what a person wrote himself: the estimate's own material lines and the job's
    ...own.filter((l) => l.group === "material").map(asLine),
    ...linesOf(db, job.id).flatMap((l) => {
      const item = db.catalog.find((c) => c.id === l.catalogItemId);
      return l.material || item?.kind === "material" ? [lineItem({ name: l.name, unit: l.unit || item?.unit, quantity: l.quantity, ref: l.name })] : [];
    }),
  ];
  const rows = takeRows(t, items.filter((x) => x.qty > 0));
  const byPhoto = found.flatMap((x) => { const ns = x.d.runs.filter((r) => r.byPhoto).map((r) => x.nos.run.get(r.id)!); return ns.length ? [`${x.label ? `${x.label}: ` : ""}№\u00a0${spans(ns)}`] : []; }).join("; ");
  return {
    head, unsigned: !signed, ...(byPhoto ? { byPhoto } : {}), ...changesOf(t, db, jobId), ...(byEstimate ? { byEstimate } : {}), also, houses,
    take: rows.length ? [{ key: "own", kind: "own", title: t("mod.gutters.crew.take"), rows }] : [],
  };
}

/** the approved change orders of the job, line by line (a line the client may still add is not agreed); a line of a negative price is taken out —
 *  with the prices hidden nobody can tell, and it is said so. No unit — the quantity as the change order's own card says it */
function changesOf(t: Tr, db: DB, jobId: ID): Pick<CrewSheet, "changes" | "changesAsk"> {
  const of = changeOrdersOf(db, jobId).filter((c) => c.status === "approved").map((c) => ({ c, lines: c.lines.filter((l) => !l.isOptional || l.selected) })).filter((x) => x.lines.length);
  const changes = of.flatMap(({ c, lines }) => lines.map((l) => ({
    id: `${c.id}:${l.id}`, mark: l.name, value: l.unit ? amount(t, qtyOf(l.quantity), l.unit) : `${t("ue.qty")}: ${shownLineQty(l.quantity)}`,
    text: [c.number, !c.priceHidden && l.unitPriceCents < 0 ? t("mod.gutters.crew.removed") : ""].filter(Boolean).join(" · "),
  })));
  return { changes, ...(of.some((x) => x.c.priceHidden) ? { changesAsk: true as const } : {}) };
}
