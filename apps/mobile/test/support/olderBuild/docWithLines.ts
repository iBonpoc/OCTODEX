/**
 * test support, #5314 (the sixth review): «Смета / Обновить смету» of the build BEFORE «Не выбрано» — `docWithLines` with what it reads, cut
 * out of `modules/gutters/estimateLink.ts` of main at 6c32d0e21, word for word. See ./estimate.ts.
 */
/* eslint-disable */
import { SECTIONS_MAX, SECTION_TITLE_MAX } from "@octo/estimating-engine";
import type { CatalogItem, EstimateDoc } from "@/data/types";
import { KEY } from "@/modules/gutters/data";
import { resyncLines, type LineSource, type ModuleLine } from "./estimate";

const sourceOf = (l: { source?: unknown }) => (l.source && typeof l.source === "object" ? (l.source as Partial<LineSource>) : undefined);
/** a line «Смета» of this measurement wrote */
export const ofMeasurement = (l: { source?: unknown }, measurementId: string) => {
  const s = sourceOf(l);
  return !!s && s.module === KEY && s.measurementId === measurementId;
};

/** the measurement's own section in an option (spec 70 §4.3: «Gutters» — the measurement's lines; a person's own lines outside it) */
export const sectionIdOf = (measurementId: string) => `${KEY}:${measurementId}`.slice(0, 64);
/** the option with the measurement's section (put first once, when its lines first come) and its lines without a section put in it */
function withSection<O extends EstimateDoc["options"][number]>(o: O, measurementId: string, title: string): O {
  if (!o.lines.some((l) => ofMeasurement(l, measurementId))) return o;
  const secs = Array.isArray(o.sections) ? o.sections : [];
  // a saved new version of a sent estimate gives every section a new id (reIdDoc, the lines follow): the measurement's section is the one
  // its lines already stand in — never a second one
  const held = o.lines.find((l) => ofMeasurement(l, measurementId) && !!l.sectionId && secs.some((x) => x?.id === l.sectionId))?.sectionId;
  const id = held ?? sectionIdOf(measurementId);
  const has = secs.some((x) => x?.id === id);
  if (!has && secs.length >= SECTIONS_MAX) return o;
  const sections = has ? secs : [{ id, title: title.slice(0, SECTION_TITLE_MAX), kind: "module" as const, module: KEY }, ...secs];
  return { ...o, sections, lines: o.lines.map((l) => (ofMeasurement(l, measurementId) && !l.sectionId ? { ...l, sectionId: id } : l)) };
}

/**
 * #536 (founder 18.12, answer A): a line of the measurement a person deleted is not written again by «Обновить». The module's
 * section of the measurement keeps `keys` — the parts the module wrote at its last «Смета / Обновить» (and those deleted since);
 * a key there with no line of it in the option is one a person deleted (only a person removes lines between two updates; the
 * toast «Вернуть» puts the line back with its key — then it is not deleted). Kept in the stored document only: the client's
 * reads take a section's known fields (app.client_sections). No section (an older estimate, 40 sections) — nothing is kept,
 * the line comes back as before; an estimate written before #536 learns its keys at its first «Обновить».
 */
type ModuleSection = NonNullable<EstimateDoc["options"][number]["sections"]>[number] & { keys?: unknown };
const KEYS_MAX = 400;
const sectionOf = (o: EstimateDoc["options"][number], measurementId: string): ModuleSection | undefined => {
  const secs = Array.isArray(o.sections) ? (o.sections as ModuleSection[]) : [];
  const held = o.lines.find((l) => ofMeasurement(l, measurementId) && !!l.sectionId && secs.some((x) => x?.id === l.sectionId))?.sectionId;
  const id = held ?? sectionIdOf(measurementId);
  return secs.find((x) => x?.id === id && x.module === KEY);
};
const keysOf = (x: ModuleSection | undefined): string[] => (Array.isArray(x?.keys) ? x!.keys.filter((k): k is string => typeof k === "string") : []);
/** an extension's key without its colour (#4164, as resyncLines): the extension a person deleted before its line had a colour is
 *  the same part as a coloured one now; any other part is matched by its whole key only */
const extNoColour = (key: string) => {
  const ps = key.split("|");
  return ps[0] === "ea" && ps.includes("part=extension") ? ps.filter((x) => !x.startsWith("color=")).join("|") : undefined;
};
/** a new line is of a part a person deleted: its key, or an extension's key without its colour */
const isDeleted = (gone: ReadonlySet<string>, key: unknown) => {
  if (typeof key !== "string") return false;
  const base = extNoColour(key);
  return gone.has(key) || (!!base && gone.has(base));
};
/** the keys of this measurement's lines in the option; `live` — without the lines marked «нет в замере» (`gone`): a person who
 *  deletes one only cleans up a part already gone from the drawing — when it is drawn again, it comes back (review #536 №1) */
const keysIn = (lines: readonly { source?: unknown }[], measurementId: string, live = false) =>
  new Set(lines.filter((l) => ofMeasurement(l, measurementId) && !(live && sourceOf(l)?.gone)).map((l) => sourceOf(l)?.key).filter((k): k is string => typeof k === "string"));
/** the parts of the measurement a person deleted from this option (#536) */
export function deletedKeys(o: EstimateDoc["options"][number], measurementId: string): Set<string> {
  const here = keysIn(o.lines, measurementId);
  if (!here.size) return new Set();
  return new Set(keysOf(sectionOf(o, measurementId)).filter((k) => !here.has(k)));
}

/**
 * The document with the measurement's new lines: a new one (one option) when there is none; else every option with
 * lines of this measurement gets «Обновить» (resyncLines: hand changes and own lines stay); an option without them is
 * left alone. Lines of another measurement in the same option are never touched and never hold back this one's
 * (review M8b №5). A line someone deleted does not come back (#536, spec П23.8б); all the measurement's lines deleted
 * from the estimate — as before #536 (the first option gets them again).
 */
export function docWithLines(prev: EstimateDoc | undefined, next: readonly ModuleLine[], measurementId: string, fresh: () => EstimateDoc, catalog: readonly CatalogItem[] = [], section?: string): EstimateDoc {
  const sec = (d: EstimateDoc): EstimateDoc => (section ? { ...d, options: d.options.map((o) => withKeys(withSection(o, measurementId, section), measurementId, dropped.get(o.id))) } : d);
  const dropped = new Map<string, Set<string>>();
  if (!prev) {
    const d = fresh();
    if (d.options[0]) dropped.set(d.options[0].id, new Set());
    return sec({ ...d, options: d.options.map((o, i) => (i === 0 ? { ...o, lines: [...(next as EstimateDoc["options"][number]["lines"])] } : o)) });
  }
  const touched = prev.options.some((o) => o.lines.some((l) => ofMeasurement(l, measurementId)));
  return sec({
    ...prev,
    options: prev.options.map((o, i) => {
      const mine = o.lines.some((l) => ofMeasurement(l, measurementId));
      // no option has lines of it (they were all removed by hand): the first option gets them again
      if (!mine && (touched || i > 0)) return o;
      const gone = deletedKeys(o, measurementId);
      dropped.set(o.id, gone);
      const nextHere = gone.size ? next.filter((n) => !isDeleted(gone, sourceOf(n)?.key)) : next;
      const out = resyncLines(o.lines as ModuleLine[], nextHere, (l) => sourceOf(l)?.module === KEY && !ofMeasurement(l, measurementId), catalog);
      return { ...o, lines: out as typeof o.lines };
    }),
  });
}

/** the module's section of the measurement remembers what the module wrote now and what a person deleted (#536) */
function withKeys<O extends EstimateDoc["options"][number]>(o: O, measurementId: string, gone: Set<string> | undefined): O {
  // an option «Обновить» did not look at keeps what it remembers
  const x = gone ? sectionOf(o, measurementId) : undefined;
  if (!x || !Array.isArray(o.sections)) return o;
  const keys = [...new Set([...keysIn(o.lines, measurementId, true), ...(gone ?? [])])].slice(0, KEYS_MAX);
  return { ...o, sections: (o.sections as ModuleSection[]).map((s) => (s === x ? { ...s, keys } : s)) };
}
