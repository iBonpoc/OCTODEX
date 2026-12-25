/** Whose measurement a line of an estimate is, and which of its parts a person deleted (#536, #5314). Pure: the estimate and the supplier's order read it. */
import type { EstimateDoc } from "@/data/types";
import { openKey, type Deleted, type LineSource } from "./estimate";

/** the module's key in the company's data */
export const KEY = "gutters";
export const sourceOf = (l: { source?: unknown }) => (l.source && typeof l.source === "object" ? (l.source as Partial<LineSource>) : undefined);
/** a line «Смета» of this measurement wrote */
export const ofMeasurement = (l: { source?: unknown }, measurementId: string) => {
  const s = sourceOf(l);
  return !!s && s.module === KEY && s.measurementId === measurementId;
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
export type ModuleSection = NonNullable<EstimateDoc["options"][number]["sections"]>[number] & { keys?: unknown; /** #5314: of the parts not chosen — the drawing's quantity then: a deleted one is known in its answer */ openQty?: unknown };
export const KEYS_MAX = 400;
export const sectionOf = (o: EstimateDoc["options"][number], measurementId: string): ModuleSection | undefined => {
  const secs = Array.isArray(o.sections) ? (o.sections as ModuleSection[]) : [];
  const held = o.lines.find((l) => ofMeasurement(l, measurementId) && !!l.sectionId && secs.some((x) => x?.id === l.sectionId))?.sectionId;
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
/** a new line is of a part a person deleted: its key, or an extension's key without its colour */
export const isDeleted = (gone: ReadonlySet<string>, key: unknown) => {
  if (typeof key !== "string") return false;
  const base = extNoColour(key);
  return gone.has(key) || (!!base && gone.has(base));
};
/** the keys of this measurement's lines in the option; `live` — without the lines marked «нет в замере» (`gone`): a person who
 *  deletes one only cleans up a part already gone from the drawing — when it is drawn again, it comes back (review #536 №1) */
export const keysIn = (lines: readonly { source?: unknown }[], measurementId: string, live = false) =>
  new Set(lines.filter((l) => ofMeasurement(l, measurementId) && !(live && sourceOf(l)?.gone)).map((l) => sourceOf(l)?.key).filter((k): k is string => typeof k === "string"));
/** the parts of the measurement a person deleted from this option (#536) */
export function deletedKeys(o: EstimateDoc["options"][number], measurementId: string): Set<string> {
  const here = keysIn(o.lines, measurementId);
  if (!here.size) return new Set();
  return new Set(keysOf(sectionOf(o, measurementId)).filter((k) => !here.has(k)));
}
/** #5314: the same for `resyncAll`: a part deleted while its choice was open does not come back with the answer */
export function deletedOf(o: EstimateDoc["options"][number], measurementId: string): Deleted & { keys: Set<string> } {
  const keys = deletedKeys(o, measurementId);
  const qty = (sectionOf(o, measurementId)?.openQty ?? {}) as Record<string, unknown>;
  return { keys, is: (k) => isDeleted(keys, k), open: new Map([...keys].filter(openKey).map((k) => [k, typeof qty[k] === "string" ? (qty[k] as string) : undefined])) };
}
