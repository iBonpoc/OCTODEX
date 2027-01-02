/**
 * #5555: what an attached page of the document (docPages.ts) may carry for the drawing over the photo of the house — `photo`. The file is an id and nothing else (never an
 * address), the colours are names, the rest is numbers and words: nothing the client's page would run. The same rule on the server — `app.doc_photo`, migration
 * 20261226580000; both check test/fixtures/docPages.json (unit docPages, db T829). A leaf, like docPages.ts.
 */
import { PHOTO_INKS, PHOTO_LOOKS, type PhotoInk, type PhotoLook, type PhotoPage, type PhotoPart, type PhotoRow, type PhotoShape, type PhotoSheet, type PhotoSign } from "./photoPage";

/** the page's title is the attached page's own */
export type DocPhoto = Omit<PhotoPage, "title"> & { // `unproven` — kept in the document for who sends it, never shown to the client
  /** the cut copy of the photo: files.id, kind 'drawing' */ file: string };

export const PHOTO_LIMITS = { items: 1000, parts: 24, rows: 200, notes: 6, str: 200, coord: 5000 } as const;
const L = PHOTO_LIMITS;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const at = (v: unknown): v is number => num(v, -L.coord, L.coord);
const inkOf = (v: unknown): v is PhotoInk => (PHOTO_INKS as readonly unknown[]).includes(v);
const lookOf = (v: unknown): v is PhotoLook => (PHOTO_LOOKS as readonly unknown[]).includes(v);
const clip = (s: string) => (s.length > L.str && Array.from(s).length > L.str ? Array.from(s).slice(0, L.str).join("") : s);
/** what the client may add himself: a hollow mark */
const optOf = (v: Obj) => (v.opt === true ? { opt: true as const } : {});
const list = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);

/** one shape as the page may draw it, else null (= app.doc_photo_shape) */
function shape(v: unknown): PhotoShape | null {
  if (!isObj(v)) return null;
  const { x, y, x1, y1, x2, y2, ink } = v;
  switch (v.t) {
    case "line": return at(x1) && at(y1) && at(x2) && at(y2) && num(v.sw, 0.1, 100) && num(v.edge, 0, 50) && inkOf(ink) && lookOf(v.look) ? { t: "line", x1, y1, x2, y2, sw: v.sw, edge: v.edge, ink, look: v.look, ...optOf(v) } : null;
    case "lead": return at(x1) && at(y1) && at(x2) && at(y2) ? { t: "lead", x1, y1, x2, y2 } : null;
    case "dot": case "box": return at(x) && at(y) && num(v.r, 0.1, 100) && inkOf(ink) ? { t: v.t, x, y, r: v.r, ink, ...optOf(v) } : null;
    case "word": return at(x) && at(y) && num(v.w, 0, L.coord) && num(v.h, 0, L.coord) && num(v.fs, 1, 100) && typeof v.s === "string" && inkOf(ink) ? { t: "word", x, y, w: v.w, h: v.h, s: clip(v.s), fs: v.fs, ink, ...(v.full === true ? { full: true as const } : {}) } : null;
    default: return null;
  }
}
function sign(v: unknown): PhotoSign | null {
  if (!isObj(v) || !inkOf(v.ink)) return null;
  if (v.t === "dot" || v.t === "box") return { t: v.t, ink: v.ink, ...optOf(v) };
  return v.t === "line" && lookOf(v.look) ? { t: "line", ink: v.ink, look: v.look, ...optOf(v) } : null;
}
function row(v: unknown): PhotoRow | null {
  if (!isObj(v) || typeof v.title !== "string") return null;
  const s = sign(v.sign), out: PhotoRow = { title: clip(v.title) };
  for (const k of ["note", "value", "more", "sub"] as const) { const w = v[k]; if (typeof w === "string") out[k] = clip(w); }
  return { ...out, ...(v.b === true ? { b: true as const } : {}), ...(s ? { sign: s } : {}) };
}
/** = app.doc_photo_parts */
const parts = (v: unknown): PhotoPart[] => list(v, L.parts).flatMap((p): PhotoPart[] =>
  isObj(p) && Array.isArray(p.rows)
    ? [{ ...(typeof p.title === "string" ? { title: clip(p.title) } : {}), rows: list(p.rows, L.rows).flatMap((r) => row(r) ?? []), ...(p.wide === true ? { wide: true as const } : {}) }]
    : []);
/** = app.doc_photo_sheet */
const sheet = (v: unknown): PhotoSheet | null =>
  isObj(v) && num(v.w, 1, L.coord) && num(v.h, 1, L.coord) ? { w: v.w, h: v.h, items: list(v.items, L.items).flatMap((s) => shape(s) ?? []), ...(Array.isArray(v.parts) ? { parts: parts(v.parts) } : {}) } : null;

/** the photo's part of a page as the client may see it; null — there is none, the page is its white drawing (= app.doc_photo) */
export function clientPhoto(v: unknown): DocPhoto | null {
  if (!isObj(v) || typeof v.file !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.file)) return null;
  const phone = sheet(v.phone), paper = sheet(v.paper);
  if (!phone || !paper) return null;
  const o = v.option;
  return {
    file: v.file, phone, paper, parts: parts(v.parts),
    notes: list(v.notes, L.notes).flatMap((s) => (typeof s === "string" ? [clip(s)] : [])),
    ...(isObj(o) && typeof o.id === "string" && typeof o.name === "string" ? { option: { id: clip(o.id), name: clip(o.name) } } : {}),
    ...(typeof v.only === "string" ? { only: clip(v.only) } : {}),
    ...(typeof v.where === "string" ? { where: clip(v.where) } : {}),
  };
}

/** a text the database cannot keep (jsonb refuses it whole, «invalid input syntax for type json»): half of an emoji, or a zero character. An estimate with one would wait in
 *  the queue for ever */
export const brokenText = (s: string): boolean => /[\uD800-\uDFFF\u0000]/u.test(s);
const broken = (v: unknown): boolean => (typeof v === "string" ? brokenText(v) : typeof v === "object" && v !== null && Object.entries(v).some(([k, x]) => brokenText(k) || broken(x)));

/** two JSON values are one (a key of `undefined` is no key: it is not sent) */
export function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return a === b;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
}
/** the server refuses it: not exactly what the client would be shown — and `unproven: true`, which he is not */
export const photoProblem = (v: unknown): boolean => { const c = clientPhoto(v); return !c || broken(v) || !same(isObj(v) && v.unproven === true ? { ...c, unproven: true } : c, v); };

const near = (x: number) => Math.round(x * 100) / 100 + 0;
/** the page made by a module as the document keeps it: a hundredth of a unit is enough (the size of the document), the photo — by its id */
export function docPhoto(page: PhotoPage, file: string): DocPhoto {
  const { title: _t, ...rest } = page;
  const round = (v: unknown): unknown => (typeof v === "number" ? near(v) : Array.isArray(v) ? v.map(round) : isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, round(x)])) : v);
  return { ...(round(rest) as Omit<PhotoPage, "title">), file: file.toLowerCase() };
}
