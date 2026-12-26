/**
 * #5457 (the founder 26.12: «в смете всегда ОДНА строка»): «Old gutter system removal» is one line of an OPTION of the estimate, not of a measurement —
 * 1 ea by the highest storey among all the measurements of the option. The line is of the measurement with that storey (`source.measurementId`: its
 * price, its section); what the others take off is kept in it (`source.removal`), so the update of any of them, or a measurement deleted, leaves the line
 * to the rest without counting their drawings again. Only version 18 and later write such a line. Pure.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry, EstimateDoc } from "@/data/types";
import { KEY, keysOf, type ModuleSection, ofMeasurement, sectionIdOf, sectionOf, sourceOf } from "./deletedLines";
import { costOfList, isRemovalKey, linesFromParts, resyncLines, touched, type AutoNamed, type LineSource, type ModuleLine } from "./estimate";
import { laborRows, partName } from "./prices";
import { mergedInto } from "@/features/catalogMatch";
import { catalogUnitPrice } from "@/features/estimateDoc";
import { isItemName, nameKey } from "@/features/itemName";
import { DOC_LANGS, tFor } from "@/i18n/translate";
import { nameBefore } from "./prices/legacyNames";

type Option = EstimateDoc["options"][number];
type Ours = ModuleLine & { source: LineSource };
type Jobs = NonNullable<LineSource["removal"]>;

export const isRemoval = (l: { source?: unknown }): boolean => {
  const s = sourceOf(l);
  return s?.module === KEY && isRemovalKey(s.key);
};
const storeyOf = (key: string) => Number(/(?:^|\|)story=(\d+)/.exec(key)?.[1] ?? 1);
/** the storey each measurement takes the old system off on, and the line's name for it (the client's language) */
function jobsOf(l: Ours | undefined): Jobs {
  if (!l || l.source.gone) return {};
  const own = l.source.measurementId;
  const said = Object.entries(l.source.removal ?? {}).filter(([, j]) => Number.isInteger(j?.s) && typeof j?.n === "string");
  return { ...Object.fromEntries(said), ...(own ? { [own]: { s: storeyOf(l.source.key), n: l.source.name } } : {}) };
}
const top = (jobs: Jobs, first: readonly (string | undefined)[]): string | undefined => {
  const max = Math.max(...Object.values(jobs).map((j) => j.s));
  const of = Object.keys(jobs).filter((id) => jobs[id]!.s === max).sort();
  return first.find((id): id is string => !!id && of.includes(id)) ?? of[0];
};
const withJobs = (l: Ours, jobs: Jobs): Ours => {
  const { removal: _r, ...src } = l.source;
  return { ...l, source: Object.keys(jobs).length > 1 && !src.gone ? { ...src, removal: jobs } : src };
};

const partAt = (storey: number) => laborRows().map((r) => r.part).find((p) => p.attrs.work === "system_removal" && p.attrs.story === String(storey));
/** the line's name for a storey: the item's, else the part's in the client's language */
export function removalAt(storey: number, catalog: readonly CatalogItem[], name: (p: PartQty) => string, autoNamed?: AutoNamed): string {
  const part = partAt(storey);
  return part ? linesFromParts([part], catalog, name, () => "", undefined, undefined, undefined, undefined, undefined, autoNamed)[0]?.name ?? "" : "";
}

/** the line of measurement `to` now: a person's changes stay, the price of the list is its storey's; it stands with that measurement's lines */
function handOver<O extends Option>(o: O, line: Ours, jobs: Jobs, to: string, catalog: readonly CatalogItem[], stay = false): O {
  const rest = o.lines.filter((l) => l.id !== line.id);
  const at = rest.map((l) => ofMeasurement(l, to)).lastIndexOf(true);
  const near = rest[at] as Ours | undefined;
  const job = jobs[to]!;
  const part = partAt(job.s);
  if (!part) return o;
  const n = linesFromParts([part], catalog, () => job.n, () => line.id, near?.source?.revisionId, to, near?.source?.at ?? line.source.at, line.source.engineVersion)[0] as Ours;
  const named = { ...n, name: job.n, source: { ...n.source, name: job.n } };
  const { sectionId: _s, ...was } = line;
  const sectionId = (stay ? line.sectionId : undefined) ?? near?.sectionId ?? (o.sections ?? []).find((s) => s?.id === sectionIdOf(to))?.id;
  const [made] = resyncLines([was as Ours], [named], undefined, catalog) as Ours[];
  const out = withJobs({ ...made!, ...(sectionId ? { sectionId } : {}) }, jobs);
  const place = at < 0 || stay ? o.lines.findIndex((l) => l.id === line.id) : at + 1;
  return { ...o, lines: [...rest.slice(0, place), out, ...rest.slice(place)] as O["lines"] };
}

/**
 * The module's sections remember the line (#536) only where it stands: deleted by a person there, it is deleted for every measurement. `now` — the
 * measurement just counted: its section keeps what it takes off (`off`), also while the line itself cannot be in the estimate.
 */
export function rememberRemoval<O extends Option>(o: O, now?: { id: string; plan: Pick<RemovalPlan<O>, "deleted" | "job"> }): O {
  if (!Array.isArray(o.sections)) return o;
  const line = o.lines.find((l) => isRemoval(l) && !sourceOf(l)?.gone) as Ours | undefined;
  const own = line?.source.measurementId ? sectionOf(o, line.source.measurementId) : undefined;
  const counted = now ? sectionOf(o, now.id) : undefined;
  return { ...o, sections: (o.sections as ModuleSection[]).map((s) => {
    if (s?.module !== KEY || !Array.isArray(s.keys)) return s;
    const keys = now?.plan.deleted ? keysOf(s) : [...keysOf(s).filter((k) => !isRemovalKey(k)), ...(s === own ? [line!.source.key] : [])];
    if (s !== counted) return { ...s, keys };
    const { off: _o, ...rest } = s;
    return { ...rest, keys, ...(now!.plan.job ? { off: now!.plan.job } : {}) };
  }) };
}

/* ---------- an ordinary line of the same service: from the starter «Замена», the price list, or a measurement deleted since ---------- */

/** the names the module itself gives the service, with the storey they say (none — the 1st, as the starter's `starterWant`) */
// #5457: by name — the words of now and of before the renaming (a line or a starter written then is still this service)
let named: Map<string, number> | undefined;
const autoNames = (): Map<string, number> => {
  if (named) return named;
  named = new Map();
  for (const l of DOC_LANGS) {
    for (const { part } of laborRows()) if (part.attrs.work === "system_removal") for (const n of [partName(tFor(l), part), nameBefore(l, part, "ftin")]) named.set(nameKey(n), Number(part.attrs.story));
    named.set(nameKey(tFor(l)("mod.gutters.est.tpl.replace.l1")), 1);
  }
  return named;
};
interface Own { line: Line; item?: CatalogItem; /** the storey it is of; an item of the service with no storey — of any */ s: number }
type Line = Option["lines"][number];
/** the person's own line of the service, of the highest storey: whatever storey its item is of, it is the one service of the job */
export function ownRemoval(lines: readonly Line[], catalog: readonly CatalogItem[]): Own | undefined {
  const own = lines.flatMap((line): Own[] => {
    if (sourceOf(line)?.module) return [];
    const it = line.catalogItemId ? catalog.find((c) => c.id === line.catalogItemId) : undefined;
    const to = it ? mergedInto(it) : undefined;
    const item = (to ? catalog.find((c) => c.id === to) : undefined) ?? it;
    // the company has no item of it yet: known by the module's own name
    if (!item) return autoNames().has(nameKey(line.name)) ? [{ line, s: autoNames().get(nameKey(line.name))! }] : [];
    if (item.attributes?.work !== "system_removal") return [];
    const s = Number(item.attributes.story);
    return [{ line, item, s: Number.isInteger(s) && s > 0 ? s : Infinity }];
  });
  return own.sort((a, b) => b.s - a.s)[0];
}
/** the ordinary line as one the module wrote for its own storey: what differs from that is the person's, and stays */
function asOurs({ line, item, s }: Own, measurementId: string | undefined, engineVersion: string | undefined, sections: Option["sections"]): Ours {
  const priceCents = item ? catalogUnitPrice(item) : 0;
  const { sectionId, ...rest } = line;
  // (the section of a measurement deleted since is no other measurement's)
  const theirs = (sections ?? []).find((x) => x?.id === sectionId && (x as ModuleSection).module !== KEY);
  return { ...rest, ...(theirs ? { sectionId } : {}), source: {
    module: KEY, key: `ea|story=${s}|work=system_removal`, section: "labor", qty: "1", unit: "ea", priceCents,
    name: (item && isItemName(item, line.name)) || autoNames().has(nameKey(line.name)) ? line.name : item?.name ?? "",
    ...(measurementId ? { measurementId } : {}), ...(engineVersion ? { engineVersion } : {}),
  } } as Ours;
}

/* ---------- the works by the foot of a draft older than version 18 ---------- */
const byFootKey = /(?:^|\|)work=(?:tearoff|tearoff_ds|guard_remove)(?:\||$)/;
export const isByFoot = (l: { source?: unknown }): boolean => {
  const s = sourceOf(l);
  return s?.module === KEY && !s.gone && typeof s.key === "string" && byFootKey.test(s.key);
};
/**
 * #5461: the cost in the line is a person's for sure: on no item, or the item's history was read and has no such sum, nor has the item now. A phone that
 * has no history (its own row of a change is not one) cannot say so: then the cost is the list's and holds nothing back.
 */
function typedCost(l: Ours, catalog: readonly CatalogItem[], history: readonly CostHistoryEntry[]): boolean {
  if (costOfList(l, { ...l, unitCostCents: undefined }, catalog, history)) return false;
  const rows = history.filter((h) => h.itemId === l.catalogItemId);
  // (a work has no supplier's tax: the sum of a row is the cost, the item deleted or not)
  return !l.catalogItemId || (rows.some((h) => !h.local) && !rows.some((h) => h.costCents === l.unitCostCents));
}
/** a price, a quantity, a name or a cost a person typed */
const typedByFoot = (l: Line, catalog: readonly CatalogItem[], history: readonly CostHistoryEntry[] = []) => isByFoot(l) && (touched(l as Ours) || typedCost(l as Ours, catalog, history)) && l.unitPriceCents > 0 && !(Number(l.quantity) <= 0);

/** the storeys the measurements of the option take the old system off on, but this one's: the line says it, else their sections, else their works by the foot */
function othersOf(o: Option, measurementId: string, line: Ours | undefined, say: RemovalSay): Jobs {
  const out: Jobs = {};
  for (const id of idsIn(o)) {
    const x = sectionOf(o, id)?.off as Jobs[string] | undefined;
    const foot = o.lines.filter((l) => isByFoot(l) && ofMeasurement(l, id));
    if (x && Number.isInteger(x.s) && typeof x.n === "string") out[id] = x;
    else if (foot.length) {
      const said = foot.map((l) => /(?:^|\|)story=(\d+)/.exec(sourceOf(l)!.key!)?.[1]).filter((v): v is string => !!v).map(Number);
      const s = said.length ? Math.max(...said) : say.off(id) ?? 1;
      out[id] = { s, n: say.name(s) };
    }
  }
  const { [measurementId]: _m, ...others } = { ...out, ...jobsOf(line) };
  return others;
}
const idsIn = (o: Option): Set<string> => new Set(o.lines.map((l) => sourceOf(l)).filter((s) => s?.module === KEY).flatMap((s) => [s!.measurementId, ...Object.keys(s!.removal ?? {})]).filter((x): x is string => !!x));
/** a person deleted the line: for every measurement of the option, whatever the storey */
const deletedByHand = (o: Option): boolean => !o.lines.some(isRemoval) && [...idsIn(o)].some((id) => keysOf(sectionOf(o, id)).some(isRemovalKey));

/** what the option cannot say itself: the line's name for a storey (the client's language), the storey a measurement's drawing takes the old system off on */
export interface RemovalSay { name: (storey: number) => string; off: (measurementId: string) => number | undefined }

export interface RemovalPlan<O> {
  /** the option and the measurement's new lines as its update (`resyncAll`) is to see them */
  option: O;
  next: readonly ModuleLine[];
  /** a line this update leaves alone */
  other: (l: ModuleLine) => boolean;
  /** after the update: the line with what every measurement takes off */
  after: (o: O) => O;
  /** a person deleted the line */
  deleted: boolean;
  /** what this measurement takes off, for its section's memory */
  job?: Jobs[string];
}
/** «Смета / Обновить» of a measurement in an option: whose the one line is */
export function planRemoval<O extends Option>(o0: O, measurementId: string, next: readonly ModuleLine[], catalog: readonly CatalogItem[], say?: RemovalSay, history?: readonly CostHistoryEntry[]): RemovalPlan<O> {
  const mine = next.find((l) => isRemoval(l)) as Ours | undefined;
  const job = mine ? { s: storeyOf(mine.source.key), n: mine.source.name } : undefined;
  const without = next.filter((l) => l !== mine);
  const plan = (x: Partial<RemovalPlan<O>>): RemovalPlan<O> => ({ option: o0, next, other: () => false, after: (y) => y, deleted: false, ...(job ? { job } : {}), ...x });
  if (deletedByHand(o0)) return plan({ next: without, deleted: true });
  const all = o0.lines.filter((l) => isRemoval(l)) as Ours[];
  const live = all.find((l) => !l.source.gone);
  if (!mine && !live) return plan({});
  const others = othersOf(o0, measurementId, live, say ?? { name: () => mine?.source.name ?? live?.source.name ?? "", off: () => undefined });
  const jobs: Jobs = { ...others, ...(job ? { [measurementId]: job } : {}) };
  const need = Object.keys(jobs).length ? Math.max(...Object.values(jobs).map((j) => j.s)) : 0;
  // the works by the foot of the other measurements are in the service now (this one's own go with its update)
  const noFoot = (x: O): O => ({ ...x, lines: x.lines.filter((l) => !(isByFoot(l) && !ofMeasurement(l, measurementId) && !touched(l as Ours))) });
  let o = o0;
  let line = live ?? all[0];
  // a price typed into a work by the foot: the service would be billed beside it — nothing is written, «the count changed» goes on saying it
  if (!live && o0.lines.some((l) => typedByFoot(l, catalog, history))) return plan({ next: without, other: isByFoot });
  // the person's own line is this very service: high enough — it is the line; lower — it becomes the module's, never a second one beside it
  // (a line of the module the person changed is a decision of theirs too: both stay)
  const own = need && !(live && touched(live)) ? ownRemoval(o0.lines, catalog) : undefined;
  if (own && own.s >= need) return plan({ option: noFoot({ ...o0, lines: o0.lines.filter((l) => l !== live) }), next: without });
  if (own) {
    const taken = asOurs(own, live?.source.measurementId ?? measurementId, live?.source.engineVersion ?? mine?.source.engineVersion, o0.sections);
    o = { ...o, lines: o.lines.flatMap((l) => (l === live ? [] : l === own.line ? [taken] : [l])) };
    line = taken;
  }
  if (need) o = noFoot(o);
  const to = need ? top(jobs, [own ? undefined : line?.source.measurementId, measurementId])! : measurementId;
  const find = (x: O) => (line ? x.lines.find((l) => l.id === line!.id) : x.lines.find((l) => isRemoval(l))) as Ours | undefined;
  const write = (x: O): O => ({ ...x, lines: x.lines.map((l) => (l === find(x) ? withJobs(l as Ours, jobs) : l)) as O["lines"] });
  const over = (x: O): O => (find(x) ? handOver(x, find(x)!, jobs, to, catalog, !!own) : x);
  if (!line) return plan({ option: o, after: to === measurementId ? write : over });
  // the measurement's own: the update writes it (a new storey, a new price), or takes it out when nobody takes anything off
  if (to === measurementId) {
    if (line.source.measurementId === measurementId) return plan({ option: o, after: write });
    const { sectionId: _s, ...rest } = line;
    const taken = { ...rest, ...(own && line.sectionId ? { sectionId: line.sectionId } : {}), source: { ...line.source, measurementId } };
    const last = own ? -1 : o.lines.map((l) => l.id !== line!.id && ofMeasurement(l, measurementId)).lastIndexOf(true);
    const lines: Option["lines"] = o.lines.flatMap((l, i): Option["lines"] => (l.id === line!.id ? (last < 0 ? [taken] : []) : i === last ? [l, taken] : [l]));
    return plan({ option: { ...o, lines }, after: write });
  }
  const moves = !!own || line.source.gone || line.source.measurementId !== to || storeyOf(line.source.key) !== jobs[to]!.s;
  return plan({ option: o, next: without, other: isRemoval, after: (x) => (moves ? over(x) : write(x)) });
}

/**
 * The drawing takes the old system off (`storey`), and no line of the option is for it, though nobody deleted one: works by the foot with a typed price
 * held it back and are gone now, or the person's own line was — «Обновить» would write it. `null` — no line is missing.
 */
export function removalMissing(o: Option, measurementId: string, storey: number, catalog: readonly CatalogItem[]): boolean {
  if (!sectionOf(o, measurementId) || !Array.isArray(sectionOf(o, measurementId)!.keys) || o.lines.some(isRemoval) || deletedByHand(o)) return false;
  return (ownRemoval(o.lines, catalog)?.s ?? 0) < storey;
}
/** the person's own line stands for the drawing's removal: it is not a difference of the count */
export const removalOwn = (o: Option, storey: number, catalog: readonly CatalogItem[]): boolean => !o.lines.some((l) => isRemoval(l)) && (ownRemoval(o.lines, catalog)?.s ?? 0) >= storey;
/** the storey of the removal among the lines' keys; none — nothing comes off */
export const removalStorey = (keys: Iterable<string>): number | undefined => {
  const k = [...keys].find(isRemovalKey);
  return k === undefined ? undefined : storeyOf(k);
};

/** «Удалить замер»: the line stays with the measurements that take something off still, by their storey */
export function leaveRemoval<O extends Option>(o: O, measurementId: string, catalog: readonly CatalogItem[]): O {
  const line = o.lines.find((l) => isRemoval(l) && !sourceOf(l)?.gone) as Ours | undefined;
  const { [measurementId]: mine, ...jobs } = jobsOf(line);
  if (!line || !mine || !Object.keys(jobs).length) return o;
  const to = top(jobs, [line.source.measurementId])!;
  if (to !== line.source.measurementId) return rememberRemoval(handOver(o, line, jobs, to, catalog));
  return { ...o, lines: o.lines.map((l) => (l === line ? withJobs(line, jobs) : l)) as O["lines"] };
}
