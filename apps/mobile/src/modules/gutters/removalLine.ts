/**
 * #5457 (the founder 26.12: «в смете всегда ОДНА строка»): «Old gutter system removal» is one line of an OPTION of the estimate, not of a measurement —
 * 1 ea by the highest storey among all the measurements of the option. The line is of the measurement with that storey (`source.measurementId`: its
 * price, its section); what the others take off is kept in it (`source.removal`), so the update of any of them, or a measurement deleted, leaves the line
 * to the rest without counting their drawings again. Only version 18 and later write such a line. Pure.
 * «Debris haul-away» is the same: one trip a job, one line an option, with no storeys.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry, EstimateDoc, PriceHistoryEntry } from "@/data/types";
import { KEY, KEYS_MAX, keysOf, type ModuleSection, ofMeasurement, sectionIdOf, sectionOf, sourceOf } from "./deletedLines";
import { costOfList, handChanges, linesFromParts, resyncLines, touched, type AutoNamed, type LineSource, type ModuleLine } from "./estimate";
import { laborRows, partName } from "./prices";
import { mergedInto } from "@/features/catalogMatch";
import { isHidden } from "@/features/estimateRows";
import { catalogUnitCost, catalogUnitPrice, noPriceMark } from "@/features/estimateDoc";
import { nameBefore } from "./prices/legacyNames";
import { isItemName, nameKey } from "@/features/itemName";
import { DOC_LANGS, tFor } from "@/i18n/translate";
import type { DictKey } from "@/i18n";

type Option = EstimateDoc["options"][number];
type Line = Option["lines"][number];
type Ours = ModuleLine & { source: LineSource };
type Jobs = NonNullable<LineSource["removal"]>;

/** a service the client pays for once in an option: its work, whether its price goes by the storey, and the field of the section that remembers it */
export interface Service { work: "system_removal" | "haul"; storeys: boolean; memo: "off" | "haul"; /** the module's own word for it in a starter */ starter?: DictKey }
export const REMOVAL: Service = { work: "system_removal", storeys: true, memo: "off", starter: "mod.gutters.est.tpl.replace.l1" };
/** the old system taken away: one trip a job, not a measurement */
export const HAUL: Service = { work: "haul", storeys: false, memo: "haul" };
export const SERVICES: readonly Service[] = [REMOVAL, HAUL];

const isKey = (v: Service, key: unknown): boolean => typeof key === "string" && key.split("|").includes(`work=${v.work}`);
const serviceOfKey = (key: unknown) => SERVICES.find((v) => isKey(v, key));
export const isServiceKey = (key: unknown): boolean => !!serviceOfKey(key);
export const isOf = (v: Service, l: { source?: unknown }): boolean => {
  const s = sourceOf(l);
  return s?.module === KEY && isKey(v, s.key);
};
/** (a service with no storeys is of the 1st: every measurement asks for the same) */
const storeyOf = (key: string) => Number(/(?:^|\|)story=(\d+)/.exec(key)?.[1] ?? 1);
/** the storey each measurement needs the service on, and the line's name for it (the client's language) */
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
/** what the line keeps through every update: the person's own line it was, a price nobody could place */
type Kept = Pick<LineSource, "was" | "kept">;
const withJobs = (l: Ours, jobs: Jobs, from?: Ours): Ours => {
  const { removal: _r, was: _w, kept: _k, ...src } = l.source;
  const { was, kept }: Kept = from?.source ?? l.source;
  return { ...l, source: {
    ...src, ...(Object.keys(jobs).length > 1 && !src.gone ? { removal: jobs } : {}), ...(was ? { was } : {}),
    // (while the line is at that price; said only once the list has another — `keptPrice`)
    ...(kept !== undefined && kept === l.unitPriceCents ? { kept } : {}),
  } };
};

const partAt = (v: Service, storey: number) => laborRows().map((r) => r.part).find((p) => p.attrs.work === v.work && (!v.storeys || p.attrs.story === String(storey)));
/** the line's name for a storey: the item's, else the part's in the client's language */
export function serviceAt(v: Service, storey: number, catalog: readonly CatalogItem[], name: (p: PartQty) => string, autoNamed?: AutoNamed): string {
  const part = partAt(v, storey);
  return part ? linesFromParts([part], catalog, name, () => "", undefined, undefined, undefined, undefined, undefined, autoNamed)[0]?.name ?? "" : "";
}

/** the line of measurement `to` now: a person's changes stay, the price of the list is its storey's; it stands with that measurement's lines */
function handOver<O extends Option>(v: Service, o: O, line: Ours, jobs: Jobs, to: string, catalog: readonly CatalogItem[], stay = false): O {
  const rest = o.lines.filter((l) => l.id !== line.id);
  const at = rest.map((l) => ofMeasurement(l, to)).lastIndexOf(true);
  const near = rest[at] as Ours | undefined;
  const job = jobs[to]!;
  const part = partAt(v, job.s);
  if (!part) return o;
  const n = linesFromParts([part], catalog, () => job.n, () => line.id, near?.source?.revisionId, to, near?.source?.at ?? line.source.at, line.source.engineVersion)[0] as Ours;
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

/** the names the module itself gives the service, with the storey they say (none — the 1st, as the starter's `starterWant`) */
const named = new Map<Service, Map<string, number>>();
const autoNames = (v: Service): Map<string, number> => {
  const had = named.get(v);
  if (had) return had;
  const out = new Map<string, number>();
  for (const l of DOC_LANGS) {
    for (const { part } of laborRows()) if (part.attrs.work === v.work) for (const n of [partName(tFor(l), part), nameBefore(l, part, "ftin")]) out.set(nameKey(n), Number(part.attrs.story ?? 1));
    if (v.starter) out.set(nameKey(tFor(l)(v.starter)), 1);
  }
  named.set(v, out);
  return out;
};
interface Own { line: Line; /** the item it was picked as, and the one that item is now */ picked?: CatalogItem; item?: CatalogItem; /** the storey it is of; an item of the service with no storey — of any */ s: number }
/** the person's ordinary lines of the service */
function ownLines(v: Service, lines: readonly Line[], catalog: readonly CatalogItem[]): Own[] {
  return lines.flatMap((line): Own[] => {
    if (sourceOf(line)?.module) return [];
    const picked = line.catalogItemId ? catalog.find((c) => c.id === line.catalogItemId) : undefined;
    const to = picked ? mergedInto(picked) : undefined;
    const item = (to ? catalog.find((c) => c.id === to) : undefined) ?? picked;
    // the company has no item of it yet: known by the module's own name
    if (!item) return autoNames(v).has(nameKey(line.name)) ? [{ line, s: autoNames(v).get(nameKey(line.name))! }] : [];
    if (item.attributes?.work !== v.work) return [];
    const s = Number(item.attributes.story);
    return [{ line, picked, item, s: v.storeys && Number.isInteger(s) && s > 0 ? s : Infinity }];
  });
}
/** the person's own line of the service, of the highest storey: whatever storey its item is of, it is the one service of the job */
export function ownService(v: Service, lines: readonly Line[], catalog: readonly CatalogItem[]): Own | undefined {
  // (quantity 0: the client never sees it and can not take it)
  return ownLines(v, lines, catalog).filter((x) => Number(x.line.quantity) > 0).sort((a, b) => Number(counts(b.line)) - Number(counts(a.line)) || b.s - a.s || b.line.unitPriceCents - a.line.unitPriceCents)[0];
}
/** the line is in the sum: not an add-on nobody chose, not quantity 0, not hidden from the client */
export const counts = (l: Line | ModuleLine): boolean => !(l.optional && !l.selected) && Number(l.quantity) > 0 && !isHidden(l);
/**
 * The person's own line that may stand for the service. Where the option has a paid line of the module for it (or works by the foot of an older draft),
 * only one that is in the sum: an add-on would take the paid service out of the total. With none there the add-on is the person's way to offer the service:
 * no paid line is written beside it — chosen, the client would pay twice.
 */
const ownFor = (v: Service, o: Option, live: Ours | undefined, catalog: readonly CatalogItem[]): Own | undefined =>
  ownService(v, live || (v === REMOVAL && o.lines.some((l) => isByFoot(l) && l.unitPriceCents > 0 && counts(l))) ? o.lines.filter(counts) : o.lines, catalog);
/** $0 is «no price yet» (the starter before the prices were typed); in a line hidden from the client it is the person's decision */
const unpriced = (l: Line): boolean => l.unitPriceCents === 0 && !isHidden(l);
/** the person's own line is enough for the drawing: high enough, and priced */
const covers = (own: Own | undefined, storey: number): boolean => !!own && own.s >= storey && !unpriced(own.line);

/** the price in the line is one the price list has or had — not a price a person typed */
const ofTheList = ({ line, picked, item }: Own, history: readonly PriceHistoryEntry[]): boolean => {
  const its = [picked, item].filter((x): x is CatalogItem => !!x), price = line.unitPriceCents;
  return its.some((it) => catalogUnitPrice(it) === price) || history.some((h) => its.some((it) => it.id === h.itemId) && (h.priceCents === price || h.prevPriceCents === price));
};
/** the ordinary line as one the module wrote for its own storey: what differs from that is the person's, and stays; `was` — to give it back as it was */
function asOurs(v: Service, own: Own, measurementId: string | undefined, engineVersion: string | undefined, sections: Option["sections"], history: readonly PriceHistoryEntry[]): Ours {
  const { line, item, s } = own;
  const { sectionId, source: mark, ...rest } = line;
  const price = line.unitPriceCents;
  const hidden = isHidden(line);
  const placed = !hidden && (unpriced(line) || ofTheList(own, history));
  // (the section of a measurement deleted since is no other measurement's)
  const theirs = (sections ?? []).find((x) => x?.id === sectionId && (x as ModuleSection).module !== KEY);
  return { ...rest, ...(theirs ? { sectionId } : {}), source: {
    module: KEY, key: v.storeys ? `ea|story=${Number.isFinite(s) ? s : 1}|work=${v.work}` : `ea|work=${v.work}`, section: "labor", qty: "1", unit: "ea",
    priceCents: placed ? price : item ? catalogUnitPrice(item) : 0,
    name: (item && isItemName(item, line.name)) || autoNames(v).has(nameKey(line.name)) ? line.name : item?.name ?? "",
    ...(measurementId ? { measurementId } : {}), ...(engineVersion ? { engineVersion } : {}),
    ...(placed || hidden ? {} : { kept: price }),
    // (no cost: the source is not where who may see it is asked)
    was: { name: line.name, quantity: String(line.quantity), unit: line.unit, group: line.group, unitPriceCents: price, ...(line.description ? { description: line.description } : {}),
      ...(line.catalogItemId ? { catalogItemId: line.catalogItemId } : {}), ...(sectionId ? { sectionId } : {}), ...(mark ? { mark: true as const } : {}) },
  } } as Ours;
}
/** …and back: nothing needs the service any more, so the line is the person's ordinary one again — as it was, with what they changed in it since */
function asPlain(l: Ours, catalog: readonly CatalogItem[], sections: Option["sections"]): Line {
  const { source, ...rest } = l;
  const { sectionId, mark, ...was } = source.was!;
  const ch = handChanges(l);
  const it = was.catalogItemId ? catalog.find((c) => c.id === was.catalogItemId) : undefined;
  const { catalogItemId: _i, unitCostCents, description, sectionId: at, ...line } = rest;
  const cost = was.catalogItemId === l.catalogItemId ? unitCostCents : it && unitCostCents !== undefined ? catalogUnitCost(it) : undefined;
  const desc = ch.desc ? description : was.description;
  const back = sectionId && (sections ?? []).some((s) => s?.id === sectionId) ? sectionId : (sections ?? []).some((s) => s?.id === at && (s as ModuleSection).module !== KEY) ? at : undefined;
  const price = ch.price ? l.unitPriceCents : was.unitPriceCents;
  return {
    ...line, group: was.group, unit: ch.other && l.unit !== source.unit ? l.unit : was.unit,
    name: ch.name ? l.name : was.name, quantity: ch.qty ? l.quantity : was.quantity, unitPriceCents: price,
    ...(desc ? { description: desc } : {}), ...(was.catalogItemId ? { catalogItemId: was.catalogItemId } : {}), ...(cost !== undefined ? { unitCostCents: cost } : {}), ...(back ? { sectionId: back } : {}),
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
function othersOf(v: Service, o: Option, measurementId: string, lines: readonly Ours[], say: ServiceSay): Jobs {
  const out: Jobs = {};
  for (const id of idsIn(o)) {
    const x = sectionOf(o, id)?.[v.memo] as Jobs[string] | undefined;
    const foot = v === REMOVAL ? o.lines.filter((l) => isByFoot(l) && ofMeasurement(l, id)) : [];
    if (x && Number.isInteger(x.s) && typeof x.n === "string") out[id] = x;
    else if (foot.length) {
      const said = foot.map((l) => /(?:^|\|)story=(\d+)/.exec(sourceOf(l)!.key!)?.[1]).filter((n): n is string => !!n).map(Number);
      const s = said.length ? Math.max(...said) : say.off(id) ?? 1;
      out[id] = { s, n: say.name(v, s) };
    }
  }
  for (const l of lines) Object.assign(out, jobsOf(l));
  const { [measurementId]: _m, ...others } = out;
  return others;
}
const idsIn = (o: Option): Set<string> => new Set(o.lines.map((l) => sourceOf(l)).filter((s) => s?.module === KEY).flatMap((s) => [s!.measurementId, ...Object.keys(s!.removal ?? {})]).filter((x): x is string => !!x));
/** a person deleted the line: for every measurement of the option, whatever the storey */
const deletedByHand = (v: Service, o: Option): boolean => !o.lines.some((l) => isOf(v, l)) && [...idsIn(o)].some((id) => keysOf(sectionOf(o, id)).some((k) => isKey(v, k)));
/**
 * The module's lines of the service, one a measurement (an estimate counted before the one line had one for each): which stays and which go. One a person
 * changed stays; two of them changed — both are the person's decisions, none goes. A second line of the same measurement is the person's copy.
 * One a person switched off (an add-on not chosen, quantity 0, hidden) stays as it is, but never stands for the service while another is in the sum.
 */
function linesOf(v: Service, o: Option, measurementId: string, catalog: readonly CatalogItem[], costs: readonly CostHistoryEntry[] = []): { live?: Ours; extra: Ours[]; off: Ours[] } {
  const typed = (l: Ours) => typedIn(l, catalog, costs);
  const seen = new Set<unknown>();
  const lines = o.lines.filter((l) => isOf(v, l) && !sourceOf(l)?.gone) as Ours[], paid = lines.filter(counts);
  const all = (paid.length ? paid : lines).filter((l) => !seen.has(l.source.measurementId) && !!seen.add(l.source.measurementId));
  const live = all.find((l) => typed(l) && l.source.measurementId === measurementId) ?? all.find(typed) ?? all.find((l) => l.source.was) ?? all.find((l) => l.source.measurementId === measurementId) ?? all[0];
  return { ...(live ? { live } : {}), extra: paid.length ? all.filter((l) => l !== live && !typed(l)) : [], off: paid.length ? lines.filter((l) => !counts(l)) : [] };
}

/** what the option cannot say itself: the line's name for a storey (the client's language), the storey a measurement's drawing takes the old system off on, the prices the list had */
export interface ServiceSay { name: (v: Service, storey: number) => string; off: (measurementId: string) => number | undefined; history?: readonly PriceHistoryEntry[] }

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
function planService<O extends Option>(v: Service, o0: O, measurementId: string, next: readonly ModuleLine[], catalog: readonly CatalogItem[], say0: ServiceSay | undefined, costs: readonly CostHistoryEntry[]): ServicePlan<O> {
  const mine = next.find((l) => isOf(v, l)) as Ours | undefined;
  const job = mine ? { s: storeyOf(mine.source.key), n: mine.source.name } : undefined;
  const without = next.filter((l) => l !== mine);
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
  const say = say0 ?? { name: () => mine?.source.name ?? live?.source.name ?? "", off: () => undefined };
  const others = Object.fromEntries(Object.entries(othersOf(v, o0, measurementId, live ? [...extra, live] : [], say)).filter(([id]) => !theirs.has(id)));
  const jobs: Jobs = { ...others, ...(job ? { [measurementId]: job } : {}) };
  const need = Object.keys(jobs).length ? Math.max(...Object.values(jobs).map((j) => j.s)) : 0;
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
  // the person's own line is this very service: high enough — it is the line; lower, or with no price — it becomes the module's, never a second one beside it
  // (a line of the module the person changed is a decision of theirs too: both stay)
  const own = need && !(live && typedIn(live, catalog, costs)) ? ownFor(v, o0, live, catalog) : undefined;
  if (covers(own, need)) return plan({ option: noFoot(drop(o0, live ? [live, ...extra] : [])), next: without });
  o = drop(o, extra);
  const take = own && !live?.source.was ? own : undefined;
  if (take) {
    const taken = asOurs(v, take, live?.source.measurementId ?? measurementId, live?.source.engineVersion ?? mine?.source.engineVersion, o0.sections, say.history ?? []);
    o = { ...o, lines: o.lines.flatMap((l) => (l === live ? [] : l === take.line ? [taken] : [l])) };
    line = taken;
  }
  if (need) o = noFoot(o);
  const to = need ? top(jobs, [take ? undefined : line?.source.measurementId, measurementId])! : measurementId;
  const find = (x: O) => (line ? x.lines.find((l) => l.id === line!.id) : x.lines.find((l) => isOf(v, l))) as Ours | undefined;
  const write = (x: O): O => ({ ...x, lines: x.lines.map((l) => (l === find(x) ? withJobs(l as Ours, jobs, line) : l)) as O["lines"] });
  const over = (x: O): O => (find(x) ? handOver(v, x, find(x)!, jobs, to, catalog, !!take) : x);
  if (!line) return plan({ option: o, after: to === measurementId ? write : over });
  // the measurement's own: the update writes it (a new storey, a new price), or takes it out when nobody needs it
  if (to === measurementId) {
    if (line.source.measurementId === measurementId) return plan({ option: o, after: write });
    const { sectionId: _s, ...rest } = line;
    const taken = { ...rest, ...(take && line.sectionId ? { sectionId: line.sectionId } : {}), source: { ...line.source, measurementId } };
    const last = take ? -1 : o.lines.map((l) => l.id !== line!.id && ofMeasurement(l, measurementId)).lastIndexOf(true);
    const lines: Option["lines"] = o.lines.flatMap((l, i): Option["lines"] => (l.id === line!.id ? (last < 0 ? [taken] : []) : i === last ? [l, taken] : [l]));
    return plan({ option: { ...o, lines }, after: write });
  }
  const moves = !!take || line.source.gone || line.source.measurementId !== to || storeyOf(line.source.key) !== jobs[to]!.s;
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
    const key = now.find((k) => isKey(v, k));
    if (key === undefined) return false;
    const { live, extra } = linesOf(v, o, measurementId, catalog, costs);
    if (extra.length) return true;
    const own = ownFor(v, o, live, catalog);
    // the person's own line beside the module's untouched one: billed twice, the update leaves one
    if (live && own && !typedIn(live, catalog, costs) && !live.source.was) return true;
    if (live || o.lines.some((l) => isOf(v, l)) || deletedByHand(v, o)) return false;
    if (own) return !covers(own, storeyOf(key));
    return Array.isArray(sectionOf(o, measurementId)?.keys);
  });
}
/** a key of the drawing the person's own line stands for, or a person deleted for every measurement: it is not a difference of the count */
export const ownStandsFor = (o: Option, key: string, catalog: readonly CatalogItem[]): boolean => {
  const v = serviceOfKey(key);
  return !!v && !o.lines.some((l) => isOf(v, l)) && (deletedByHand(v, o) || covers(ownFor(v, o, undefined, catalog), storeyOf(key)));
};
/** the storey of the removal among the lines' keys; none — nothing comes off */
export const removalStorey = (keys: Iterable<string>): number | undefined => {
  const k = [...keys].find((x) => isKey(REMOVAL, x));
  return k === undefined ? undefined : storeyOf(k);
};

const passMemory = <O extends Option>(v: Service, o: O, measurementId: string): O => {
  const ids = [...idsIn(o)];
  if (!ids.includes(measurementId)) return o;
  const key = ids.flatMap((id) => keysOf(sectionOf(o, id))).find((k) => isKey(v, k))!;
  const rest = new Set(ids.filter((id) => id !== measurementId).map((id) => sectionOf(o, id)).filter((s) => Array.isArray(s?.keys) && !keysOf(s).some((k) => isKey(v, k))));
  return rest.size ? { ...o, sections: (o.sections as ModuleSection[]).map((s) => (rest.has(s) ? { ...s, keys: [key, ...keysOf(s)].slice(0, KEYS_MAX) } : s)) } : o;
};
/** «Удалить замер»: the line stays with the measurements that need the service still, by their storey */
export function leaveServices<O extends Option>(o0: O, measurementId: string, catalog: readonly CatalogItem[]): O {
  return SERVICES.reduce((o, v) => {
    // deleted by a person for every measurement: the ones that stay remember it now
    if (deletedByHand(v, o)) return passMemory(v, o, measurementId);
    const { live, extra } = linesOf(v, o, measurementId, catalog);
    // a line of its own beside it (from before the one line): it goes as every line of the measurement
    if (extra.length || !live) return o;
    const { [measurementId]: mine, ...jobs } = jobsOf(live);
    if (!mine || !Object.keys(jobs).length) return o;
    const to = top(jobs, [live.source.measurementId])!;
    if (to !== live.source.measurementId) return rememberServices(handOver(v, o, live, jobs, to, catalog), undefined, [v]);
    return { ...o, lines: o.lines.map((l) => (l === live ? withJobs(live, jobs) : l)) as O["lines"] };
  }, o0);
}
