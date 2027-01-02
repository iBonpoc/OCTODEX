/**
 * #5457 (the founder 26.12: «в смете всегда ОДНА строка», «не может быть 1, 2, 3, 4 этаж… одну позицию»): «Old gutter system removal» is one line of an
 * OPTION of the estimate, not of a measurement — 1 ea, of no storey, its price is the person's. The line is of one of the measurements that take something
 * off (`source.measurementId`: its section); the others are kept in it (`source.removal`), so the update of any of them, or a measurement deleted, leaves
 * the line to the rest without counting their drawings again. A line of version 18 was of the highest storey: `noStorey` makes it this one, its price stays.
 * «Debris haul-away» is the same: one trip a job, one line an option. Pure.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry, EstimateDoc } from "@/data/types";
import { KEY, KEYS_MAX, keysOf, type ModuleSection, ofMeasurement, sectionIdOf, sectionOf, sourceOf } from "./deletedLines";
import { costOfList, handChanges, isPut, linesFromParts, resyncLines, touched, type AutoNamed, type LineSource, type ModuleLine } from "./estimate";
import { LABOR_STORIES, laborRows, matchKey, partName } from "./prices";
import { mergedInto } from "@/features/catalogMatch";
import { hiddenAtZero } from "@/features/estimateRows";
import { catalogUnitCost, noPriceMark } from "@/features/estimateDoc";
import { nameBefore } from "./prices/legacyNames";
import { isItemName, nameKey } from "@/features/itemName";
import { DOC_LANGS, tFor } from "@/i18n/translate";
import type { DictKey } from "@/i18n";

type Option = EstimateDoc["options"][number];
type Line = Option["lines"][number];
type Ours = ModuleLine & { source: LineSource };
type Jobs = NonNullable<LineSource["removal"]>;

/** a service the client pays for once in an option: its work and the field of the section that remembers it */
export interface Service { work: "system_removal" | "haul"; memo: "off" | "haul"; /** the module's own word for it in a starter */ starter?: DictKey }
export const REMOVAL: Service = { work: "system_removal", memo: "off", starter: "mod.gutters.est.tpl.replace.l1" };
/** the old system taken away: one trip a job, not a measurement */
export const HAUL: Service = { work: "haul", memo: "haul" };
export const SERVICES: readonly Service[] = [REMOVAL, HAUL];

const isKey = (v: Service, key: unknown): boolean => typeof key === "string" && key.split("|").includes(`work=${v.work}`);
const serviceOfKey = (key: unknown) => SERVICES.find((v) => isKey(v, key));
export const isServiceKey = (key: unknown): boolean => !!serviceOfKey(key);
export const isOf = (v: Service, l: { source?: unknown }): boolean => {
  const s = sourceOf(l);
  return s?.module === KEY && isKey(v, s.key);
};
const partOf = (v: Service): PartQty => laborRows().map((r) => r.part).find((p) => p.attrs.work === v.work)!;
/** the service's part of now, and as it was by the storey (the removal of version 18) */
const partsOf = (v: Service): PartQty[] => [partOf(v), ...(v === REMOVAL ? LABOR_STORIES.map((story) => ({ ...partOf(v), attrs: { ...partOf(v).attrs, story } })) : [])];

/** the names the module itself gives the service, now and before, in every language → the name of now in that language */
const named = new Map<Service, Map<string, string>>();
const autoNames = (v: Service): Map<string, string> => {
  const had = named.get(v);
  if (had) return had;
  const out = new Map<string, string>();
  for (const l of DOC_LANGS) {
    const now = partName(tFor(l), partOf(v));
    for (const part of partsOf(v)) for (const n of [partName(tFor(l), part), nameBefore(l, part, "ftin")]) out.set(nameKey(n), now);
    if (v.starter) out.set(nameKey(tFor(l)(v.starter)), now);
  }
  named.set(v, out);
  return out;
};
/** the module's name of the removal without the storey version 18 wrote in it; any other name — as it is */
export const withoutStorey = (name: string): string => autoNames(REMOVAL).get(nameKey(name)) ?? name;

/** the measurements that need the service, and the line's name for each (the client's language). `s` was the storey in version 18; an older app reads it: always 1 */
const jobOf = (n: string): Jobs[string] => ({ s: 1, n: withoutStorey(n) });
const isJob = (j: unknown): j is Jobs[string] => typeof (j as Jobs[string] | undefined)?.n === "string";
function jobsOf(l: Ours | undefined): Jobs {
  if (!l || l.source.gone) return {};
  const own = l.source.measurementId;
  const said = Object.entries(l.source.removal ?? {}).filter(([, j]) => isJob(j)).map(([id, j]) => [id, jobOf(j.n)] as const);
  return { ...Object.fromEntries(said), ...(own ? { [own]: jobOf(l.source.name) } : {}) };
}
/** whose the line is: the first of `first` that needs it, else any that does (the same one on every phone) */
const holderOf = (jobs: Jobs, first: readonly (string | undefined)[]): string | undefined => first.find((id) => !!id && Object.hasOwn(jobs, id)) ?? Object.keys(jobs).sort()[0];
const withJobs = (l: Ours, jobs: Jobs, from: Ours = l): Ours => {
  const { removal: _r, was: _w, ...src } = l.source;
  // the person's own line it was stays known through every update
  const { was } = from.source;
  return { ...l, source: { ...src, ...(Object.keys(jobs).length > 1 && !src.gone ? { removal: jobs } : {}), ...(was ? { was } : {}) } };
};

/** the line's name: the item's, else the part's in the client's language */
export const serviceName = (v: Service, catalog: readonly CatalogItem[], name: (p: PartQty) => string, autoNamed?: AutoNamed): string =>
  linesFromParts([partOf(v)], catalog, name, () => "", undefined, undefined, undefined, undefined, undefined, autoNamed)[0]?.name ?? "";

/**
 * The lines version 18 wrote by the storey — every one of them, a copy a person made and one switched off too — are of no storey: the key, the module's
 * name, the item. The price and the cost are what they were, and nobody's but the person's to change (`held`): the sum of a draft does not move.
 */
function noStorey<O extends Option>(o: O, catalog: readonly CatalogItem[], word?: string): O {
  const old = (l: Line) => isOf(REMOVAL, l) && l.source !== undefined && sourceOf(l)!.key !== matchKey(partOf(REMOVAL));
  if (!o.lines.some(old)) return o;
  const item = linesFromParts([partOf(REMOVAL)], catalog, () => "", () => "")[0]?.catalogItemId;
  return { ...o, lines: o.lines.map((x) => {
    if (!old(x)) return x;
    // (#5590: an expense the person put in its place — of no storey, and theirs)
    if (isPut(x)) return { ...x, source: { ...(x as Ours).source, key: matchKey(partOf(REMOVAL)) } } as Line;
    const { catalogItemId: _i, ...l } = x as Ours;
    const { noPrice, testPrice: _t, ...source } = l.source;
    const name = word || withoutStorey(source.name);
    return { ...l, name: l.name === source.name ? name : withoutStorey(l.name), ...(item ? { catalogItemId: item } : {}),
      source: { ...source, key: matchKey(partOf(REMOVAL)), name, ...(l.unitPriceCents > 0 ? { held: true as const } : noPrice ? { noPrice } : {}) } };
  }) as O["lines"] };
}

/** the line of measurement `to` now: a person's changes stay, the price of the list is the list's of now; it stands with that measurement's lines */
function handOver<O extends Option>(v: Service, o: O, line: Ours, jobs: Jobs, to: string, catalog: readonly CatalogItem[], stay = false): O {
  const rest = o.lines.filter((l) => l.id !== line.id);
  const at = rest.map((l) => ofMeasurement(l, to)).lastIndexOf(true);
  const near = rest[at] as Ours | undefined;
  const job = jobs[to]!;
  const n = linesFromParts([partOf(v)], catalog, () => job.n, () => line.id, near?.source?.revisionId, to, near?.source?.at ?? line.source.at, line.source.engineVersion)[0] as Ours;
  const named = { ...n, name: job.n, source: { ...n.source, name: job.n } };
  const { sectionId: _s, ...was } = line;
  const sectionId = (stay ? line.sectionId : undefined) ?? near?.sectionId ?? (o.sections ?? []).find((s) => s?.id === sectionIdOf(to))?.id;
  const [made] = resyncLines([was as Ours], [named], undefined, catalog) as Ours[];
  const out = withJobs({ ...made!, ...(sectionId ? { sectionId } : {}) }, jobs, line);
  const place = at < 0 || stay ? o.lines.findIndex((l) => l.id === line.id) : at + 1;
  return { ...o, lines: [...rest.slice(0, place), out, ...rest.slice(place)] as O["lines"] };
}

/**
 * The module's sections remember the line (#536) only where it stands: deleted by a person there, it is deleted for every measurement. `now` — the
 * measurement just counted: its section keeps what it needs (`off`, `haul`), also while the line itself cannot be in the estimate.
 */
export function rememberServices<O extends Option>(o: O, now?: { id: string; plan: Pick<ServicesPlan<O>, "said"> }, /** the services whose line was written: another's memory (a person deleted it) is not touched */ only: readonly Service[] = SERVICES): O {
  if (!Array.isArray(o.sections)) return o;
  const counted = now ? sectionOf(o, now.id) : undefined;
  let sections = o.sections as ModuleSection[];
  const own = only.map((v) => {
    const line = o.lines.find((l) => isOf(v, l) && !sourceOf(l)?.gone) as Ours | undefined;
    return { v, line, at: line?.source.measurementId ? sectionOf(o, line.source.measurementId)?.id : undefined };
  });
  // (two lines a person changed, or put back by a recount: each in the memory of its measurement)
  const all = o.lines.filter((l) => isServiceKey(sourceOf(l)?.key) && sourceOf(l)?.module === KEY && !sourceOf(l)?.gone) as Ours[];
  sections = sections.map((s) => {
    if (s?.module !== KEY || !Array.isArray(s.keys)) return s;
    let keys = keysOf(s);
    const out: ModuleSection = { ...s };
    for (const { v, line, at } of own) {
      const said = now?.plan.said.get(v);
      if (!said?.deleted) keys = [...keys.filter((k) => !isKey(v, k)), ...new Set(all.filter((l) => isOf(v, l) && (l === line ? s.id === at : sectionOf(o, l.source.measurementId ?? "")?.id === s.id)).map((l) => l.source.key))];
      if (now && s.id !== counted?.id) continue;
      if (now) {
        delete out[v.memo];
        if (said?.job) out[v.memo] = said.job;
      }
    }
    return { ...out, keys };
  });
  return { ...o, sections };
}

/* ---------- an ordinary line of the same service: from the starter «Замена», the price list, or a measurement deleted since ---------- */

interface Own { line: Line; /** the item it was picked as is that one now */ item?: CatalogItem }
/** the person's ordinary lines of the service */
function ownLines(v: Service, lines: readonly Line[], catalog: readonly CatalogItem[]): Own[] {
  return lines.flatMap((line): Own[] => {
    if (sourceOf(line)?.module) return [];
    const picked = line.catalogItemId ? catalog.find((c) => c.id === line.catalogItemId) : undefined;
    const to = picked ? mergedInto(picked) : undefined;
    const item = (to ? catalog.find((c) => c.id === to) : undefined) ?? picked;
    // the company has no item of it yet: known by the module's own name
    if (!item) return autoNames(v).has(nameKey(line.name)) ? [{ line }] : [];
    return item.attributes?.work === v.work ? [{ line, item }] : [];
  });
}
/** the person's own line of the service: whatever storey its item is of (kept since before), it is the one service of the job */
export function ownService(v: Service, lines: readonly Line[], catalog: readonly CatalogItem[]): Own | undefined {
  // (quantity 0: the client never sees it and can not take it)
  return ownLines(v, lines, catalog).filter((x) => Number(x.line.quantity) > 0).sort((a, b) => Number(counts(b.line)) - Number(counts(a.line)) || b.line.unitPriceCents - a.line.unitPriceCents)[0];
}
/** the line is in the sum: not an add-on nobody chose, not quantity 0, not hidden at $0 */
export const counts = (l: Line | ModuleLine): boolean => !(l.optional && !l.selected) && Number(l.quantity) > 0 && !hiddenAtZero(l);
/**
 * The person's own line that may stand for the service. Where the option has a paid line of the module for it (or works by the foot of an older draft),
 * only one that is in the sum: an add-on would take the paid service out of the total. With none there the add-on is the person's way to offer the service:
 * no paid line is written beside it — chosen, the client would pay twice.
 */
const ownFor = (v: Service, o: Option, live: Ours | undefined, catalog: readonly CatalogItem[]): Own | undefined =>
  ownService(v, live || (v === REMOVAL && o.lines.some((l) => isByFoot(l) && l.unitPriceCents > 0 && counts(l))) ? o.lines.filter(counts) : o.lines, catalog);
/** $0 is «no price yet» (the starter before the prices were typed); in a line hidden from the client it is the person's decision */
const unpriced = (l: Line): boolean => l.unitPriceCents === 0 && !hiddenAtZero(l);
/** the person's own line is the service: it has a price */
const covers = (own: Own | undefined): boolean => !!own && !unpriced(own.line);

/** the ordinary line with no price as one the module wrote: what differs from that is the person's, and stays; `was` — to give it back as it was */
function asOurs(v: Service, own: Own, measurementId: string | undefined, engineVersion: string | undefined, sections: Option["sections"]): Ours {
  const { line, item } = own;
  const { sectionId, source: mark, ...rest } = line;
  // (the section of a measurement deleted since is no other measurement's)
  const theirs = (sections ?? []).find((x) => x?.id === sectionId && (x as ModuleSection).module !== KEY);
  return { ...rest, ...(theirs ? { sectionId } : {}), source: {
    module: KEY, key: `ea|work=${v.work}`, section: "labor", qty: "1", unit: "ea", priceCents: 0,
    name: (item && isItemName(item, line.name)) || autoNames(v).has(nameKey(line.name)) ? line.name : item?.name ?? "",
    ...(measurementId ? { measurementId } : {}), ...(engineVersion ? { engineVersion } : {}),
    // (no cost: the source is not where who may see it is asked)
    was: { name: line.name, quantity: String(line.quantity), unit: line.unit, group: line.group, unitPriceCents: line.unitPriceCents, ...(line.description ? { description: line.description } : {}),
      ...(line.catalogItemId ? { catalogItemId: line.catalogItemId } : {}), ...(sectionId ? { sectionId } : {}), ...(mark ? { mark: true as const } : {}) },
  } } as Ours;
}
/** …and back: nothing needs the service any more, so the line is the person's ordinary one again — as it was, with what they changed in it since */
function asPlain(l: Ours, catalog: readonly CatalogItem[], sections: Option["sections"]): Line {
  const { source, ...rest } = l;
  const { sectionId, mark, ...was } = source.was!;
  const home = sectionId && (sections ?? []).some((s) => s?.id === sectionId) ? sectionId : (sections ?? []).some((s) => s?.id === rest.sectionId && (s as ModuleSection).module !== KEY) ? rest.sectionId : undefined;
  // #5590: they put an expense in its place: that one is theirs, as it is
  if (isPut(l)) {
    const { sectionId: _s, ...line } = rest;
    return { ...line, ...(home ? { sectionId: home } : {}) } as Line;
  }
  const ch = handChanges(l);
  const it = was.catalogItemId ? catalog.find((c) => c.id === was.catalogItemId) : undefined;
  const { catalogItemId: _i, unitCostCents, description, sectionId: _at, ...line } = rest;
  const cost = was.catalogItemId === l.catalogItemId ? unitCostCents : it && unitCostCents !== undefined ? catalogUnitCost(it) : undefined;
  const desc = ch.desc ? description : was.description;
  const price = ch.price ? l.unitPriceCents : was.unitPriceCents;
  return {
    ...line, group: was.group, unit: ch.other && l.unit !== source.unit ? l.unit : was.unit,
    name: ch.name ? l.name : was.name, quantity: ch.qty ? l.quantity : was.quantity, unitPriceCents: price,
    ...(desc ? { description: desc } : {}), ...(was.catalogItemId ? { catalogItemId: was.catalogItemId } : {}), ...(cost !== undefined ? { unitCostCents: cost } : {}), ...(home ? { sectionId: home } : {}),
    ...(mark && price === 0 ? { source: noPriceMark() } : {}),
  } as Line;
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
const typedIn = (l: Ours, catalog: readonly CatalogItem[], costs: readonly CostHistoryEntry[]) => touched(l) || typedCost(l, catalog, costs);
const typedByFoot = (l: Line, catalog: readonly CatalogItem[], history: readonly CostHistoryEntry[] = []) => isByFoot(l) && typedIn(l as Ours, catalog, history) && l.unitPriceCents > 0 && !(Number(l.quantity) <= 0);

/** what the measurements of the option need of the service, but this one: the lines say it, else their sections, else their works by the foot */
function othersOf(v: Service, o: Option, measurementId: string, lines: readonly Ours[], name: string): Jobs {
  const out: Jobs = {};
  for (const id of idsIn(o)) {
    const x = sectionOf(o, id)?.[v.memo];
    if (isJob(x)) out[id] = jobOf(x.n);
    else if (v === REMOVAL && o.lines.some((l) => isByFoot(l) && ofMeasurement(l, id))) out[id] = jobOf(name);
  }
  for (const l of lines) Object.assign(out, jobsOf(l));
  const { [measurementId]: _m, ...others } = out;
  return others;
}
const idsIn = (o: Option): Set<string> => new Set(o.lines.map((l) => sourceOf(l)).filter((s) => s?.module === KEY).flatMap((s) => [s!.measurementId, ...Object.keys(s!.removal ?? {})]).filter((x): x is string => !!x));
/** a person deleted the line: for every measurement of the option */
const deletedByHand = (v: Service, o: Option): boolean => !o.lines.some((l) => isOf(v, l)) && [...idsIn(o)].some((id) => keysOf(sectionOf(o, id)).some((k) => isKey(v, k)));
/**
 * The module's lines of the service, one a measurement (an estimate counted before the one line had one for each): which stays and which go. One a person
 * changed stays; two of them changed — both are the person's decisions, none goes. A second line of the same measurement is the person's copy.
 * Of two nobody changed the dearer removal stays (of version 18: the higher storey's), whatever their order.
 * One a person switched off (an add-on not chosen, quantity 0, hidden) stays as it is, but never stands for the service while another is in the sum.
 */
function linesOf(v: Service, o: Option, measurementId: string, catalog: readonly CatalogItem[], costs: readonly CostHistoryEntry[] = []): { live?: Ours; extra: Ours[]; off: Ours[] } {
  const typed = (l: Ours) => typedIn(l, catalog, costs);
  const seen = new Set<unknown>();
  const lines = o.lines.filter((l) => isOf(v, l) && !sourceOf(l)?.gone) as Ours[], paid = lines.filter(counts);
  const all = (paid.length ? paid : lines).filter((l) => !seen.has(l.source.measurementId) && !!seen.add(l.source.measurementId));
  const dear = v === REMOVAL ? Math.max(...all.map((l) => l.unitPriceCents)) : undefined;
  const best = all.filter((l) => dear === undefined || l.unitPriceCents === dear);
  const live = all.find((l) => typed(l) && l.source.measurementId === measurementId) ?? all.find(typed) ?? all.find((l) => l.source.was) ?? best.find((l) => l.source.measurementId === measurementId) ?? best[0];
  return { ...(live ? { live } : {}), extra: paid.length ? all.filter((l) => l !== live && !typed(l)) : [], off: paid.length ? lines.filter((l) => !counts(l)) : [] };
}

/** what the option cannot say itself: the line's name (the client's language) */
export interface ServiceSay { name: (v: Service) => string }

interface ServicePlan<O> {
  /** the option and the measurement's new lines as its update (`resyncAll`) is to see them */
  option: O;
  next: readonly ModuleLine[];
  /** a line this update leaves alone */
  other: (l: ModuleLine) => boolean;
  /** after the update: the line with what every measurement needs */
  after: (o: O) => O;
  /** a person deleted the line */
  deleted: boolean;
  /** what this measurement needs, for its section's memory */
  job?: Jobs[string];
}
export interface ServicesPlan<O> extends Omit<ServicePlan<O>, "deleted" | "job"> {
  said: ReadonlyMap<Service, Pick<ServicePlan<O>, "deleted" | "job">>;
}
/** «Смета / Обновить» of a measurement in an option: whose the one line of each service is */
export function planServices<O extends Option>(o: O, measurementId: string, next: readonly ModuleLine[], catalog: readonly CatalogItem[], say?: ServiceSay, costs: readonly CostHistoryEntry[] = []): ServicesPlan<O> {
  return SERVICES.reduce<ServicesPlan<O>>((was, v) => {
    const p = planService(v, was.option, measurementId, was.next, catalog, say, costs);
    return { option: p.option, next: p.next, other: (l) => was.other(l) || p.other(l), after: (x) => p.after(was.after(x)), said: new Map([...was.said, [v, p]]) };
  }, { option: o, next, other: () => false, after: (x) => x, said: new Map() });
}
function planService<O extends Option>(v: Service, o0: O, measurementId: string, next: readonly ModuleLine[], catalog: readonly CatalogItem[], say: ServiceSay | undefined, costs: readonly CostHistoryEntry[]): ServicePlan<O> {
  const mine = next.find((l) => isOf(v, l)) as Ours | undefined;
  const job = mine ? jobOf(mine.source.name) : undefined;
  const without = next.filter((l) => l !== mine);
  // (never by lines counted by the storey: an older version's are not of now)
  if (v === REMOVAL && (!mine || mine.source.key === matchKey(partOf(v)))) o0 = noStorey(o0, catalog, say?.name(v));
  const { live, extra, off } = linesOf(v, o0, measurementId, catalog, costs);
  // the ones switched off are not counted: this measurement's is only said to be of the count of now (or in its drawing no more)
  const offIds = new Set(off.map((l) => l.id));
  // …and the person's ordinary ones are judged here alone: one that does not stand for the service does not hold its line back (`heldByOwn`)
  const owns = new Set(ownLines(v, o0.lines, catalog).map((x) => x.line.id));
  if (off.some((l) => l.source.measurementId === measurementId)) {
    const engineVersion = next.find((l) => l.source)?.source!.engineVersion;
    const settle = (l: Ours): Ours => ({ ...l, source: { ...l.source, ...(engineVersion ? { engineVersion } : {}), ...(mine ? { key: mine.source.key } : { gone: true as const }) } });
    o0 = { ...o0, lines: o0.lines.map((l) => (offIds.has(l.id) && ofMeasurement(l, measurementId) ? settle(l as Ours) : l)) as O["lines"] };
  }
  const plan = (x: Partial<ServicePlan<O>>): ServicePlan<O> => ({ option: o0, next, after: (y) => y, deleted: false, ...(job ? { job } : {}), ...x, other: (l) => offIds.has(l.id) || (owns.has(l.id) && !sourceOf(l)?.module) || !!x.other?.(l) });
  if (deletedByHand(v, o0)) return plan({ next: without, deleted: true });
  // another measurement's own line a person changed: its need is that line's
  const theirs = new Set((o0.lines.filter((l) => isOf(v, l) && !sourceOf(l)?.gone) as Ours[]).filter((l) => l !== live && !extra.includes(l) && !offIds.has(l.id) && l.source.measurementId !== live?.source.measurementId).map((l) => l.source.measurementId));
  if (!mine && !live) return plan({});
  const word = say?.name(v) ?? mine?.source.name ?? live?.source.name ?? "";
  const others = Object.fromEntries(Object.entries(othersOf(v, o0, measurementId, live ? [...extra, live] : [], word)).filter(([id]) => !theirs.has(id)));
  const jobs: Jobs = { ...others, ...(job ? { [measurementId]: job } : {}) };
  const need = Object.keys(jobs).length > 0;
  // the works by the foot of the other measurements are in the service now (this one's own go with its update)
  const noFoot = (x: O): O => (v !== REMOVAL ? x : { ...x, lines: x.lines.filter((l) => !(isByFoot(l) && !ofMeasurement(l, measurementId) && !touched(l as Ours))) });
  /** without the module's lines the one line replaces; a person's own line among them is theirs again */
  const drop = (x: O, gone: readonly Ours[]): O => (gone.length ? { ...x, lines: x.lines.flatMap((l) => (!gone.includes(l as Ours) ? [l] : (l as Ours).source.was ? [asPlain(l as Ours, catalog, x.sections)] : [])) as O["lines"] } : x);
  // nothing needs it any more, and the line was the person's own before the drawing took it: it is again
  if (live && !need && live.source.was) return plan({ option: drop(o0, [live, ...extra]), next: without });
  let o = o0;
  let line = live ?? (o0.lines.find((l) => isOf(v, l)) as Ours | undefined);
  // a price typed into a work by the foot: the service would be billed beside it — nothing is written, «the count changed» goes on saying it
  if (v === REMOVAL && !live && o0.lines.some((l) => typedByFoot(l, catalog, costs))) return plan({ next: without, other: isByFoot });
  // the person's own line is this very service: with a price — it is the line; with none — it becomes the module's, never a second one beside it
  // (a line of the module the person changed is a decision of theirs too: both stay)
  const own = need && !(live && typedIn(live, catalog, costs)) ? ownFor(v, o0, live, catalog) : undefined;
  if (covers(own)) return plan({ option: noFoot(drop(o0, live ? [live, ...extra] : [])), next: without });
  o = drop(o, extra);
  const take = own && !live?.source.was ? own : undefined;
  if (take) {
    const taken = asOurs(v, take, live?.source.measurementId ?? measurementId, live?.source.engineVersion ?? mine?.source.engineVersion, o0.sections);
    o = { ...o, lines: o.lines.flatMap((l) => (l === live ? [] : l === take.line ? [taken] : [l])) };
    line = taken;
  }
  if (need) o = noFoot(o);
  const to = need ? holderOf(jobs, [take ? undefined : line?.source.measurementId, measurementId])! : measurementId;
  const find = (x: O) => (line ? x.lines.find((l) => l.id === line!.id) : x.lines.find((l) => isOf(v, l))) as Ours | undefined;
  const write = (x: O): O => ({ ...x, lines: x.lines.map((l) => (l === find(x) ? withJobs(l as Ours, jobs, line) : l)) as O["lines"] });
  const over = (x: O): O => (find(x) ? handOver(v, x, find(x)!, jobs, to, catalog, !!take) : x);
  if (!line) return plan({ option: o, after: to === measurementId ? write : over });
  // the measurement's own: the update writes it (a new price), or takes it out when nobody needs it
  if (to === measurementId) {
    if (line.source.measurementId === measurementId) return plan({ option: o, after: write });
    const { sectionId: _s, ...rest } = line;
    const taken = { ...rest, ...(take && line.sectionId ? { sectionId: line.sectionId } : {}), source: { ...line.source, measurementId } };
    const last = take ? -1 : o.lines.map((l) => l.id !== line!.id && ofMeasurement(l, measurementId)).lastIndexOf(true);
    const lines: Option["lines"] = o.lines.flatMap((l, i): Option["lines"] => (l.id === line!.id ? (last < 0 ? [taken] : []) : i === last ? [l, taken] : [l]));
    return plan({ option: { ...o, lines }, after: write });
  }
  const moves = !!take || line.source.gone || line.source.measurementId !== to;
  return plan({ option: o, next: without, other: (l) => isOf(v, l), after: (x) => (moves ? over(x) : write(x)) });
}

/**
 * «Обновить» would change the lines of the services, though the measurement's own count is the same (`keys` — of its lines now): a line for each measurement
 * from before the one line; the person's own line with no price, or beside the module's; no line though nobody deleted one (works by the foot with a typed
 * price held it back and are gone now, the person's own line was, or an older build took the one line out with its measurement).
 */
export function servicesBehind(o: Option, measurementId: string, keys: Iterable<string>, catalog: readonly CatalogItem[], costs: readonly CostHistoryEntry[] = []): boolean {
  const now = [...keys];
  return SERVICES.some((v) => {
    if (!now.some((k) => isKey(v, k))) return false;
    const { live, extra } = linesOf(v, o, measurementId, catalog, costs);
    if (extra.length) return true;
    const own = ownFor(v, o, live, catalog);
    // the person's own line beside the module's untouched one: billed twice, the update leaves one
    if (live && own && !typedIn(live, catalog, costs) && !live.source.was) return true;
    if (live || o.lines.some((l) => isOf(v, l)) || deletedByHand(v, o)) return false;
    if (own) return !covers(own);
    return Array.isArray(sectionOf(o, measurementId)?.keys);
  });
}
/** a key of the drawing the person's own line stands for, or a person deleted for every measurement: it is not a difference of the count */
export const ownStandsFor = (o: Option, key: string, catalog: readonly CatalogItem[]): boolean => {
  const v = serviceOfKey(key);
  return !!v && !o.lines.some((l) => isOf(v, l)) && (deletedByHand(v, o) || covers(ownFor(v, o, undefined, catalog)));
};
const passMemory = <O extends Option>(v: Service, o: O, measurementId: string): O => {
  const ids = [...idsIn(o)];
  if (!ids.includes(measurementId)) return o;
  const key = ids.flatMap((id) => keysOf(sectionOf(o, id))).find((k) => isKey(v, k))!;
  const rest = new Set(ids.filter((id) => id !== measurementId).map((id) => sectionOf(o, id)).filter((s) => Array.isArray(s?.keys) && !keysOf(s).some((k) => isKey(v, k))));
  return rest.size ? { ...o, sections: (o.sections as ModuleSection[]).map((s) => (rest.has(s) ? { ...s, keys: [key, ...keysOf(s)].slice(0, KEYS_MAX) } : s)) } : o;
};
/** «Удалить замер»: the line stays with the measurements that need the service still */
export function leaveServices<O extends Option>(o0: O, measurementId: string, catalog: readonly CatalogItem[]): O {
  return SERVICES.reduce((o1, v) => {
    const o = v === REMOVAL ? noStorey(o1, catalog) : o1;
    // deleted by a person for every measurement: the ones that stay remember it now
    if (deletedByHand(v, o)) return passMemory(v, o, measurementId);
    const { live, extra } = linesOf(v, o, measurementId, catalog);
    // a line of its own beside it (from before the one line): it goes as every line of the measurement
    if (extra.length || !live) return o;
    const { [measurementId]: mine, ...jobs } = jobsOf(live);
    if (!mine || !Object.keys(jobs).length) return o;
    const to = holderOf(jobs, [])!;
    if (measurementId === live.source.measurementId) return rememberServices(handOver(v, o, live, jobs, to, catalog), undefined, [v]);
    return { ...o, lines: o.lines.map((l) => (l === live ? withJobs(live, jobs) : l)) as O["lines"] };
  }, o0);
}
