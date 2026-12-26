/**
 * #5457 (the founder 26.12: «в смете всегда ОДНА строка»): «Old gutter system removal» is one line of an OPTION of the estimate, not of a measurement —
 * 1 ea by the highest storey among all the measurements of the option. The line is of the measurement with that storey (`source.measurementId`: its
 * price, its section); what the others take off is kept in it (`source.removal`), so the update of any of them, or a measurement deleted, leaves the line
 * to the rest without counting their drawings again. Only version 18 and later write such a line. Pure.
 */
import type { CatalogItem, EstimateDoc } from "@/data/types";
import { KEY, keysOf, type ModuleSection, ofMeasurement, sectionIdOf, sectionOf, sourceOf } from "./deletedLines";
import { isRemovalKey, linesFromParts, resyncLines, type LineSource, type ModuleLine } from "./estimate";
import { laborRows } from "./prices";

type Option = EstimateDoc["options"][number];
type Ours = ModuleLine & { source: LineSource };
type Jobs = NonNullable<LineSource["removal"]>;

const isRemoval = (l: { source?: unknown }): boolean => {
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

/** the line of measurement `to` now: a person's changes stay, the price of the list is its storey's; it stands with that measurement's lines */
function handOver<O extends Option>(o: O, line: Ours, jobs: Jobs, to: string, catalog: readonly CatalogItem[]): O {
  const rest = o.lines.filter((l) => l.id !== line.id);
  const at = rest.map((l) => ofMeasurement(l, to)).lastIndexOf(true);
  const near = rest[at] as Ours | undefined;
  const job = jobs[to]!;
  const part = laborRows().map((r) => r.part).find((p) => p.attrs.work === "system_removal" && p.attrs.story === String(job.s));
  if (!part) return o;
  const n = linesFromParts([part], catalog, () => job.n, () => line.id, near?.source?.revisionId, to, near?.source?.at ?? line.source.at, line.source.engineVersion)[0] as Ours;
  const named = { ...n, name: job.n, source: { ...n.source, name: job.n } };
  const { sectionId: _s, ...was } = line;
  const sectionId = near?.sectionId ?? (o.sections ?? []).find((s) => s?.id === sectionIdOf(to))?.id;
  const [made] = resyncLines([was as Ours], [named], undefined, catalog) as Ours[];
  const out = withJobs({ ...made!, ...(sectionId ? { sectionId } : {}) }, jobs);
  const place = at < 0 ? o.lines.findIndex((l) => l.id === line.id) : at + 1;
  return { ...o, lines: [...rest.slice(0, place), out, ...rest.slice(place)] as O["lines"] };
}

/** the module's sections remember the line (#536) only where it stands: deleted by a person there, it is deleted for every measurement */
export function rememberRemoval<O extends Option>(o: O): O {
  const line = o.lines.find((l) => isRemoval(l)) as Ours | undefined;
  if (!line || !Array.isArray(o.sections)) return o;
  const own = line.source.gone || !line.source.measurementId ? undefined : sectionOf(o, line.source.measurementId);
  return { ...o, sections: (o.sections as ModuleSection[]).map((s) => {
    if (s?.module !== KEY || !Array.isArray(s.keys)) return s;
    const keys = keysOf(s).filter((k) => !isRemovalKey(k));
    return { ...s, keys: s === own ? [...keys, line.source.key] : keys };
  }) };
}

export interface RemovalPlan<O> {
  /** the option and the measurement's new lines as its update (`resyncAll`) is to see them */
  option: O;
  next: readonly ModuleLine[];
  /** a line this update leaves alone */
  other: (l: ModuleLine) => boolean;
  /** after the update: the line with what every measurement takes off */
  after: (o: O) => O;
}
/** «Смета / Обновить» of a measurement in an option: whose the one line is */
export function planRemoval<O extends Option>(o: O, measurementId: string, next: readonly ModuleLine[], catalog: readonly CatalogItem[]): RemovalPlan<O> {
  const mine = next.find((l) => isRemoval(l)) as Ours | undefined;
  const all = o.lines.filter((l) => isRemoval(l)) as Ours[];
  const line = all.find((l) => !l.source.gone) ?? (mine ? all[0] : all.find((l) => ofMeasurement(l, measurementId)));
  const without = next.filter((l) => l !== mine);
  const same = (x: O) => x;
  if (!line) {
    if (!mine) return { option: o, next, other: () => false, after: same };
    // a person deleted it: for every measurement of the option, whatever the storey
    const ids = new Set(o.lines.map((l) => sourceOf(l)).filter((s) => s?.module === KEY).map((s) => s!.measurementId).filter((x): x is string => !!x));
    const deleted = [...ids].some((id) => keysOf(sectionOf(o, id)).some(isRemovalKey));
    return { option: o, next: deleted ? without : next, other: () => false, after: same };
  }
  const { [measurementId]: _was, ...others } = jobsOf(line);
  const jobs: Jobs = { ...others, ...(mine ? { [measurementId]: { s: storeyOf(mine.source.key), n: mine.source.name } } : {}) };
  const to = Object.keys(jobs).length ? top(jobs, [line.source.measurementId, measurementId]) : measurementId;
  const find = (x: O) => x.lines.find((l) => l.id === line.id) as Ours | undefined;
  const write = (x: O): O => ({ ...x, lines: x.lines.map((l) => (l.id === line.id ? withJobs(l as Ours, jobs) : l)) as O["lines"] });
  // the measurement's own: the update writes it (a new storey, a new price), or takes it out when nobody takes anything off
  if (to === measurementId) {
    if (line.source.measurementId === measurementId) return { option: o, next, other: () => false, after: write };
    const { sectionId: _s, ...rest } = line;
    const taken = { ...rest, source: { ...line.source, measurementId } };
    const last = o.lines.map((l) => l.id !== line.id && ofMeasurement(l, measurementId)).lastIndexOf(true);
    const lines: Option["lines"] = o.lines.flatMap((l, i): Option["lines"] => (l.id === line.id ? (last < 0 ? [taken] : []) : i === last ? [l, taken] : [l]));
    return { option: { ...o, lines }, next, other: () => false, after: write };
  }
  const moves = line.source.measurementId !== to;
  return { option: o, next: without, other: isRemoval, after: (x) => (moves && find(x) ? handOver(x, find(x)!, jobs, to!, catalog) : write(x)) };
}

/** «Удалить замер»: the line stays with the measurements that take something off still, by their storey */
export function leaveRemoval<O extends Option>(o: O, measurementId: string, catalog: readonly CatalogItem[]): O {
  const line = o.lines.find((l) => isRemoval(l) && !sourceOf(l)?.gone) as Ours | undefined;
  const { [measurementId]: mine, ...jobs } = jobsOf(line);
  if (!line || !mine || !Object.keys(jobs).length) return o;
  const to = top(jobs, [line.source.measurementId])!;
  if (to !== line.source.measurementId) return rememberRemoval(handOver(o, line, jobs, to, catalog));
  return { ...o, lines: o.lines.map((l) => (l === line ? withJobs(line, jobs) : l)) as O["lines"] };
}
