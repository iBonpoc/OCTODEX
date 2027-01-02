/** Whose measurement a line of an estimate is, and which of its parts a person deleted (#536, #5314). Pure: the estimate and the supplier's order read it. */
import type { EstimateDoc } from "@/data/types";
import type { HandQty, LineSource, LotMemo, Pin } from "./estimate";
import { bandKeyOf } from "./prices";

/** the module's key in the company's data */
export const KEY = "gutters";
export const sourceOf = (l: { source?: unknown }) => (l.source && typeof l.source === "object" ? (l.source as Partial<LineSource>) : undefined);
/** a line «Смета» of this measurement wrote */
export const ofMeasurement = (l: { source?: unknown }, measurementId: string) => {
  const s = sourceOf(l);
  return !!s && s.module === KEY && s.measurementId === measurementId;
};
/** …or the option's one «Old gutter system removal» counts this measurement too (#5457, removalLine.ts): it may be all the measurement has there */
export const countsIn = (l: { source?: unknown }, measurementId: string) => {
  const s = sourceOf(l);
  return ofMeasurement(l, measurementId) || (s?.module === KEY && !!s.removal && Object.hasOwn(s.removal, measurementId));
};
/** the measurement's own section in an option (spec 70 §4.3: «Gutters» — the measurement's lines; a person's own lines outside it) */
export const sectionIdOf = (measurementId: string) => `${KEY}:${measurementId}`.slice(0, 64);

/**
 * #536 (founder 18.12, answer A): a line of the measurement a person deleted is not written again by «Обновить». The module's
 * section of the measurement keeps `keys` — the parts the module wrote at its last «Смета / Обновить» (and those deleted since);
 * a key there with no line of it in the option is one a person deleted (only a person removes lines between two updates; the
 * toast «Вернуть» puts the line back with its key — then it is not deleted). Kept in the stored document only: the client's
 * reads take a section's known fields (app.client_sections). No section (an older estimate, 40 sections) — nothing is kept,
 * the line comes back as before; an estimate written before #536 learns its keys at its first «Обновить».
 */
export type ModuleSection = NonNullable<EstimateDoc["options"][number]["sections"]>[number] & {
  keys?: unknown;
  /** #5314: the lines written while a choice was open (and the ones deleted since), each with the drawing's gutters and downspouts it is of:
   *  one there with no line of it in the option is one a person deleted — it does not come back with the answer, nor do its feet */
  pins?: unknown;
  /** #5314: the quantities typed by hand into such lines, by what the line was of (`settleLots`) */
  hq?: unknown;
  /** #5624: the colour each gutter and downspout of the drawing was counted in at the last count, by its id (colourLines.ts) */
  colours?: unknown;
  /** …and a mark of each line of that count: a build that knows nothing of colours writes other lines and keeps both as they were — then they say nothing */
  cw?: unknown;
  /** #5461: the parts rule and the company's counting settings this option's lines were last written with (`rulesMark`, estimateLink.ts) */
  rules?: unknown;
  /** #5457: this measurement takes the old system off (`n` — the line's name; `s` — always 1 now, a storey in version 18): the option has one line for all (removalLine.ts) */
  off?: unknown;
  /** …and that it needs the debris hauled away (the same shape) */
  haul?: unknown;
};
export const PINS_MAX = 200;
export const KEYS_MAX = 400;
export const sectionOf = (o: EstimateDoc["options"][number], measurementId: string): ModuleSection | undefined => {
  const secs = Array.isArray(o.sections) ? (o.sections as ModuleSection[]) : [];
  const held = o.lines.find((l) => ofMeasurement(l, measurementId) && !!l.sectionId && secs.some((x) => x?.id === l.sectionId && x.module === KEY))?.sectionId;
  const id = held ?? sectionIdOf(measurementId);
  return secs.find((x) => x?.id === id && x.module === KEY);
};
export const keysOf = (x: ModuleSection | undefined): string[] => (Array.isArray(x?.keys) ? x!.keys.filter((k): k is string => typeof k === "string") : []);
/** an extension's key without its colour (#4164, as resyncLines): the extension a person deleted before its line had a colour is
 *  the same part as a coloured one now; any other part is matched by its whole key only */
const extNoColour = (key: string) => {
  const ps = key.split("|");
  return ps[0] === "ea" && ps.includes("part=extension") ? ps.filter((x) => !x.startsWith("color=")).join("|") : undefined;
};
/** a new line is of a part a person deleted: its key, or an extension's key without its colour, or the band a strap was */
export const isDeleted = (gone: ReadonlySet<string>, key: unknown) => {
  if (typeof key !== "string") return false;
  const base = extNoColour(key);
  // #5470: the band deleted from a draft of before version 17 is the strap of the coil now — it stays deleted
  const band = bandKeyOf(key);
  return gone.has(key) || (!!base && gone.has(base)) || (!!band && gone.has(band));
};
/** the keys of this measurement's lines in the option; `live` — without the lines marked «нет в замере» (`gone`): a person who
 *  deletes one only cleans up a part already gone from the drawing — when it is drawn again, it comes back (review #536 №1) */
export const keysIn = (lines: readonly { source?: unknown }[], measurementId: string, live = false) =>
  // #5314: a line of some gutters alone (`only`) says nothing of the rest of its part — that one may be deleted beside it
  new Set(lines.filter((l) => ofMeasurement(l, measurementId) && !(sourceOf(l)?.only && !sourceOf(l)?.own) && !(live && sourceOf(l)?.gone)).map((l) => sourceOf(l)?.key).filter((k): k is string => typeof k === "string"));
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const samePin = (a: Pin, b: Pin) => a.k === b.k && a.e.length === b.e.length && a.e.every((x) => b.e.includes(x));
/** #5314: the lines of this measurement that keep the drawing's gutters (`source.els`), as the section remembers them */
export const pinsIn = (lines: readonly { source?: unknown }[], measurementId: string): Pin[] =>
  lines.flatMap((l) => {
    const s = sourceOf(l);
    const e = strings(s?.els);
    const id = (l as { id?: unknown }).id;
    return ofMeasurement(l, measurementId) && !s?.gone && typeof s?.key === "string" && e.length ? [{ k: s.key, e, ...(typeof id === "string" ? { i: id } : {}), ...(s.only ? { o: true as const } : {}), ...(s.own ? { w: true as const } : {}) }] : [];
  });
const pinsOf = (x: ModuleSection | undefined): Pin[] =>
  (Array.isArray(x?.pins) ? (x!.pins as unknown[]) : []).flatMap((p) => {
    const v = p as { k?: unknown; e?: unknown; i?: unknown; o?: unknown; w?: unknown } | null;
    return v && typeof v.k === "string" && strings(v.e).length ? [{ k: v.k, e: strings(v.e), ...(typeof v.i === "string" ? { i: v.i } : {}), ...(v.o === true ? { o: true as const } : {}), ...(v.w === true ? { w: true as const } : {}) }] : [];
  });
const hqOf = (x: ModuleSection | undefined): HandQty[] =>
  (Array.isArray(x?.hq) ? (x!.hq as unknown[]) : []).flatMap((p) => {
    const v = p as { c?: unknown; e?: unknown; q?: unknown; k?: unknown } | null;
    return v && typeof v.c === "string" && typeof v.q === "string" ? [{ c: v.c, e: strings(v.e), q: v.q, ...(typeof v.k === "string" ? { k: v.k } : {}) }] : [];
  });
/**
 * #5314 (fifth review №1): what this build wrote of the lines that keep no gutters (`els`) — a short mark of each one's key and quantity. A
 * build that knows nothing of `els` writes every line's `source` anew without them and leaves the section's memory as it was: its lines
 * are not among these marks. Then «a line that kept gutters is not in the estimate» says nothing of a person: it was not deleted, it was
 * written over — nothing is taken for deleted (the gutter would silently leave the estimate and the supplier's order).
 * A person only removes lines, copies them or changes what is not in `source`: every plain line left is still among the marks.
 */
const markOf = (key: string, qty: unknown): string => {
  let h = 0x811c9dc5;
  const t = `${key}\u0001${String(qty)}`;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};
const plainLines = (lines: readonly { source?: unknown }[], measurementId: string) =>
  lines.filter((l) => ofMeasurement(l, measurementId) && !sourceOf(l)?.gone && typeof sourceOf(l)?.key === "string" && !Array.isArray(sourceOf(l)?.els));
export const writtenMarks = (lines: readonly { source?: unknown }[], measurementId: string): string[] =>
  [...new Set(plainLines(lines, measurementId).map((l) => markOf(sourceOf(l)!.key as string, sourceOf(l)?.qty)))].slice(0, KEYS_MAX);
/** #5624: the same of every line: whoever counted them last knew the colours */
export const colourMarks = (lines: readonly { source?: unknown }[], measurementId: string): string[] =>
  [...new Set(lines.filter((l) => ofMeasurement(l, measurementId) && !sourceOf(l)?.gone && typeof sourceOf(l)?.key === "string").map((l) => markOf(sourceOf(l)!.key as string, sourceOf(l)?.qty)))].slice(0, KEYS_MAX);
/** another build wrote this measurement's lines since this one did (no marks at all — nothing to compare with: not known, so no) */
export const writtenOver = (o: EstimateDoc["options"][number], measurementId: string): boolean => {
  const w = (sectionOf(o, measurementId) as { w?: unknown } | undefined)?.w;
  if (!Array.isArray(w)) return false;
  const mine = new Set(w);
  return plainLines(o.lines, measurementId).some((l) => !mine.has(markOf(sourceOf(l)!.key as string, sourceOf(l)?.qty)));
};

/**
 * #5314 (the sixth review): a line of the drawing's gutters whose source an older build rewrote (it keeps the line, its key and its id, and
 * none of what it does not know) is that line still — its gutters are put back from the section's memory, before anything is counted.
 */
export function withLots<O extends EstimateDoc["options"][number]>(o: O, measurementId: string): O {
  const byId = new Map(pinsOf(sectionOf(o, measurementId)).flatMap((p) => (p.i ? [[p.i, p] as const] : [])));
  if (!byId.size) return o;
  let any = false;
  const lines = o.lines.map((l) => {
    const s = sourceOf(l);
    const p = byId.get(l.id);
    if (!p || !s || !ofMeasurement(l, measurementId) || s.gone || Array.isArray(s.els) || s.key !== p.k) return l;
    any = true;
    return { ...l, source: { ...s, els: [...p.e], ...(p.o ? { only: true } : {}), ...(p.w ? { own: true } : {}) } };
  });
  return any ? { ...o, lines: lines as O["lines"] } : o;
}

/** the parts of the measurement a person deleted from this option (#536) */
export function deletedKeys(o: EstimateDoc["options"][number], measurementId: string): Set<string> {
  if (!o.lines.some((l) => ofMeasurement(l, measurementId))) return new Set();
  const here = keysIn(o.lines, measurementId);
  return new Set(keysOf(sectionOf(o, measurementId)).filter((k) => !here.has(k)));
}
/** #5314: what `resyncAll` reads of the option besides its lines: the deleted parts (#536), the deleted lines that waited for a choice and the
 *  hand quantities. All the measurement's lines removed — nothing is deleted (as before #536: the first option gets them again) */
export function deletedOf(o: EstimateDoc["options"][number], measurementId: string, /** the option as stored, before `withLots`: the parts deleted and «another build wrote it» are read as whoever wrote it last left them (a line whose gutters are put back is no plain line any more — the marks would not see it) */ stored: EstimateDoc["options"][number] = o): LotMemo & { keys: Set<string> } {
  const keys = deletedKeys(stored, measurementId);
  const x = sectionOf(o, measurementId);
  const any = o.lines.some((l) => ofMeasurement(l, measurementId));
  const here = pinsIn(o.lines, measurementId);
  const cw = new Set(strings(x?.cw));
  const colours = x?.colours && typeof x.colours === "object" && colourMarks(stored.lines, measurementId).every((m) => cw.has(m)) ? Object.fromEntries(Object.entries(x.colours).filter((e): e is [string, string] => typeof e[1] === "string")) : undefined;
  return { ...(colours ? { colours } : {}), keys, is: (k) => isDeleted(keys, k), gone: any && !writtenOver(stored, measurementId) ? pinsOf(x).filter((p) => !here.some((h) => samePin(h, p))) : [], hq: any ? hqOf(x) : [] };
}
