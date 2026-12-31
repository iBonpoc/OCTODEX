/**
 * #5522, path Б: the drawing everybody sees is what is stored WITH the agreed change orders over it. Nothing is written to the elements when the client says
 * yes: the «yes» is the change, so it cannot half-happen, and a refusal of the server takes both back. What a change order does to a drawing stands in its
 * own document (`made.after`); the server gives that part of it to whoever sees the drawing, without a sum or a word (gutter_agreed_changes).
 *
 * Whose word is the last, never by the clock (a late write of a phone that knew nothing would win): for each part — THE LAST AGREED DOCUMENT THAT TOUCHED IT.
 * - it took the part off — it is off, whatever was written of it since;
 * - it put it on or changed it — the part is as agreed, unless the stored row says it was written over that very document (`attrs.co` — the documents the
 *   phone had on its screen): then the stored row stands, and an earlier «off» does not take it away. A row without the mark was written by one that did not know.
 * A «yes» the server has not taken is drawn but written into no row (settle): a refusal gives the drawing back.
 * Pure; test/gutterAgreed5522.test.ts.
 */
import type { ChangeOrder } from "@/data/types";
import type { Drawing } from "../geometry";
import { fromElements, toElements, type ElementRow, type MeasurementRow } from "./model";
import { keepNos } from "./partNo";

const KEY = "gutters";
/** what one change order does to one drawing: `add` — put on, `set` — is another now (only if it is still there), `gone` — taken off */
export interface AfterChange { of: string; gone?: string[]; add?: (Row | Known)[]; set?: (Row | Known)[] }
type Row = Pick<ElementRow, "id" | "kind" | "geom" | "attrs" | "confidence">;
/** the stored row was written over the document: the server tells its id alone — the row stands, but the document did touch the part */
type Known = { id: string; kind?: undefined };
export interface Agreed extends AfterChange { co: string; status: ChangeOrder["status"]; at: string; seq: number }
/** elements as stored, what the server said of the change orders, and what was deleted here over an agreed document (the server knows it by the row's `co`) */
interface Stored { measurements: MeasurementRow[]; elements: ElementRow[]; agreed?: Agreed[]; dropped?: Record<string, string[]> }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const rows = (v: unknown): (Row | Known)[] => (Array.isArray(v) ? v : []).filter((r): r is Row | Known => isObj(r) && typeof r.id === "string" && (Object.keys(r).length === 1 || (r.kind === "run" || r.kind === "downspout") && isObj(r.geom) && isObj(r.attrs)));
export const afterOf = (v: unknown): AfterChange | null => (isObj(v) && typeof v.of === "string" ? { of: v.of, gone: ids(v.gone), add: rows(v.add), set: rows(v.set) } : null);

/** the part of the document: what is another than before, without the parts' numbers (they are counted where it is read) */
export function afterChange(of: string, before: Drawing, now: Drawing, same: (a: unknown, b: unknown) => boolean): AfterChange {
  const bare = ({ measurementId: _m, ...e }: ElementRow): Row => { const { no: _n, ...attrs } = e.attrs; return { ...e, attrs }; };
  const was = new Map(toElements(before, of).map((e) => [e.id, e])), is = toElements(now, of), on = new Set(is.map((e) => e.id));
  const gone = [...was.keys()].filter((id) => !on.has(id)), add = is.filter((e) => !was.has(e.id)), set = is.filter((e) => was.has(e.id) && !same(was.get(e.id), e));
  return { of, ...(gone.length ? { gone } : {}), ...(add.length ? { add: add.map(bare) } : {}), ...(set.length ? { set: set.map(bare) } : {}) };
}

/** a row of gutter_agreed_changes; broken — none */
export function agreedFromRow(r: unknown): Agreed | null {
  const a = afterOf(r), x = r as Record<string, unknown>;
  return a && typeof x.co === "string" && typeof x.status === "string" ? { ...a, co: x.co, status: x.status as Agreed["status"], at: typeof x.at === "string" ? x.at : "", seq: typeof x.seq === "number" ? x.seq : 0 } : null;
}

/** the agreed ones in the order they were agreed; a «yes» of this phone the server has not answered yet — the last. The server's word goes before the
 *  document's own: one that may do nothing to this drawing comes empty */
function agreedOf(g: Stored, orders: readonly ChangeOrder[] | undefined): Agreed[] {
  const said = g.agreed ?? [], done = said.filter((a) => a.status === "approved"), have = new Set(done.map((a) => a.co));
  const mine = (orders ?? []).filter((c) => c.status === "approved" && !have.has(c.id)).flatMap((c): Agreed[] => {
    // a technician's change orders come without what they do (no document for him): the server said it beside the drawing
    const told = said.filter((a) => a.co === c.id);
    const own = c.lines.flatMap((l) => (l.made?.role === "part" && l.made.module === KEY ? (l.made.after ?? []) : [])).map(afterOf).filter((a): a is AfterChange => !!a);
    return (told.length ? told : own).map((a) => ({ ...a, co: c.id, status: "approved", at: c.approvedAt ?? "", seq: c.seq ?? Number.MAX_SAFE_INTEGER }));
  });
  const by = (a: Agreed, b: Agreed) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0) || a.seq - b.seq || (a.co < b.co ? -1 : 1);
  return [...[...done].sort(by), ...mine.sort(by)].filter((a) => a.gone?.length || a.add?.length || a.set?.length);
}

const coOf = (e: ElementRow | undefined): string[] => ids(e?.attrs.co);
/** the documents this drawing is seen with: what a write made from it is made over (asked when the drawing is opened, not when it is saved) */
export const agreedIds = (g: Stored, orders: readonly ChangeOrder[] | undefined, measurementId: string): string[] => [...new Set(agreedOf(g, orders).filter((a) => a.of === measurementId).map((a) => a.co))];

function applied(list: readonly Agreed[], stored: readonly ElementRow[], dropped: Stored["dropped"], of: string): ElementRow[] {
  const base = new Map(stored.map((e) => [e.id, e]));
  let now = [...stored];
  for (const a of list) {
    const before = fromElements(now), off = new Set(a.gone), here = new Set(now.map((e) => e.id));
    const put = new Map<string, ElementRow>();
    for (const r of [...(a.add ?? []), ...(a.set ?? []).filter((x) => here.has(x.id))]) {
      const row = base.get(r.id);
      if (r.kind && !coOf(row).includes(a.co) && !dropped?.[r.id]?.includes(a.co)) put.set(r.id, { ...r, measurementId: of });
      // written over it: the stored row, whatever an earlier document says; deleted over it — off
      else if (row) put.set(r.id, row);
      else off.add(r.id);
    }
    now = [...now.filter((e) => !off.has(e.id)).map((e) => put.get(e.id) ?? e), ...[...put.values()].filter((r) => !here.has(r.id))];
    const d = keepNos(before, fromElements(now)), no = new Map([...d.runs, ...d.downspouts].map((x) => [x.id, x.no]));
    now = now.map((e) => (no.get(e.id) ? { ...e, attrs: { ...e.attrs, no: no.get(e.id) } } : e));
  }
  return now;
}

const read = new WeakMap<object, WeakMap<object, unknown>>(), NONE = {};
/** the module's data with the agreed changes in its drawings; nothing agreed — the very data. One answer for one state (screens compare by identity) */
export function withAgreed<G extends Stored>(g: G, orders?: readonly ChangeOrder[]): G {
  const had = read.get(g) ?? new WeakMap<object, unknown>(), known = had.get(orders ?? NONE);
  if (known) return known as G;
  const list = agreedOf(g, orders), of = new Set(list.map((a) => a.of).filter((id) => g.measurements.some((m) => m.id === id) || g.elements.some((e) => e.measurementId === id)));
  let out = g;
  if (of.size) {
    const by = new Map([...of].map((id) => [id, applied(list.filter((a) => a.of === id), g.elements.filter((e) => e.measurementId === id), g.dropped, id)]));
    out = { ...g, elements: [...g.elements.filter((e) => !of.has(e.measurementId)), ...[...by.values()].flat()] };
  }
  read.set(g, had.set(orders ?? NONE, out));
  return out;
}

/**
 * A person saves a drawing opened with agreed changes over it (`seen` — agreedIds when it was opened): the first write puts what the server has agreed into
 * the elements, each row with the documents it is made over — from here on they are plain rows, and those documents do not come over a later edit.
 * - A document that came after the drawing was opened is not among them: it was not on the screen, it lies over whatever is saved.
 * - A «yes» the server has not taken goes into no row but the person's own (`mark`): he saw it, his word is later; its numbers stay out of that row too.
 *   `cut` — what he deletes: a part that is only in such a document is written with the mark first, so the server knows it was deleted over it.
 */
export function settle(g: Stored, orders: readonly ChangeOrder[] | undefined, measurementId: string, seen: readonly string[], cut: readonly string[] = []): { save: ElementRow[]; remove: string[]; mark: (e: ElementRow) => ElementRow; co: string[] } {
  const co = [...seen];
  if (!co.length) return { save: [], remove: [], mark: (e) => e, co };
  const list = agreedOf(g, orders).filter((a) => a.of === measurementId && co.includes(a.co)), said = new Set((g.agreed ?? []).flatMap((a) => (a.status === "approved" ? [a.co] : [])));
  const sure = list.filter((a) => said.has(a.co)), ids = sure.map((a) => a.co);
  const stored = g.elements.filter((e) => e.measurementId === measurementId), was = new Map(stored.map((e) => [e.id, e]));
  const is = new Map(applied(sure, stored, g.dropped, measurementId).map((e) => [e.id, e]));
  const mark = (e: ElementRow): ElementRow => { const { no: _n, ...attrs } = e.attrs, no = is.get(e.id)?.attrs.no; return { ...e, attrs: { ...attrs, ...(no ? { no } : {}), co } }; };
  const late = applied(list, stored, g.dropped, measurementId).filter((e) => cut.includes(e.id) && !is.has(e.id) && !was.has(e.id));
  return {
    save: [...[...is.values()].filter((e) => !ids.every((id) => coOf(was.get(e.id)).includes(id))).map((e) => ({ ...e, attrs: { ...e.attrs, co: [...new Set([...coOf(e), ...ids])] } })), ...late.map(mark)],
    remove: stored.filter((e) => !is.has(e.id)).map((e) => e.id), mark, co,
  };
}
