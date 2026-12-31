/**
 * The canvas's store on the core's queue (docs/specs/33-gutters-screens.md П21.3 M5a): one module.op per change —
 * the measurement first when it is new or changed (its elements refer to it), then each saved element (a full write,
 * coalesceKey = its id: moves of one element are one waiting write), then each removed one (no key).
 * Each goes at once (`now`, #5509): the canvas has no «Вернуть» toast over its writes — «Назад» is a change of its own.
 * Not active (moduleOp → null, founder О2) → the save fails and nothing is written. Pure but for the store it is given.
 */
import type { DB } from "@/data/types";
import { leadWorkNext } from "@/data/leadWork";
import { uid } from "@/features/estimateDoc";
import { agreedIds, settle } from "./agreed";
import { dropElement, gutterData, storedData, K, KEY, measurementOf, ownFields as own, putElement, putSaved, withGutterData } from "../data";
import type { ElementRow, MeasurementRow, MeasurementStore } from "./model";

type ModuleOp = (module: string, change: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB; coalesceKey?: string; made?: string[]; now?: true }) => unknown;
export interface StoreLike {
  db: DB;
  moduleOp: ModuleOp;
}

const same = (a: MeasurementRow, b: MeasurementRow) => JSON.stringify(own(a)) === JSON.stringify(own(b));
/** the measurement was changed now (its own fields or one of its elements): the newest opens first */
const touched = (id: string, at: string) => (d: DB) =>
  withGutterData(d, (g) => ({ ...g, measurements: g.measurements.map((x) => (x.id === id ? { ...x, updatedAt: at } : x)) }));

export class ModuleNotActive extends Error {
  override name = "ModuleNotActive";
}

/**
 * The measurement's own fields go only when the phone changed them since it opened it (or last sent them): what the
 * server changed meanwhile (the office linked a lead, «Сделать заявкой») is kept — the write is the store's copy with
 * the phone's changes on top (review M5a №1). A measurement the store does not have (new, or its module's waiting
 * changes were dropped — the server has nothing) is sent whole: the row, then every element (review M5a №4).
 */
/**
 * #4529: a new element drawn on a measurement of a lead — the lead is «На связи» (the core's rule). Only a new one, as the server's
 * t60 (after insert): an edit of an old element moves nothing, else an old «new» lead would move here and come back on the next read.
 */
export const drawnOnLead = (before: DB, after: DB, elementId: string, leadId: string | null | undefined): DB =>
  gutterData(before).elements.some((x) => x.id === elementId) ? after : leadWorkNext(after, leadId, { statusId: uid(), at: new Date().toISOString() }, "measurement");

/** #5314: «Вернуть» of a choice made from the estimate gives the measurement its state back: writing the old drawing makes it a draft, and the
 *  estimate it is in step with again would ask «Обновить» for nothing */
export function restoreStatus(store: StoreLike, id: string, status: MeasurementRow["status"]): void {
  // (the canvas is left by now: the store it holds may be a render old — its copy of the status is not asked)
  const was = status === "draft" ? undefined : gutterData(store.db).measurements.find((x) => x.id === id);
  if (!was) return;
  store.moduleOp(KEY, { kind: K.mSave, payload: { m: { ...own(was), status } }, apply: (d) => withGutterData(d, (g) => ({ ...g, measurements: g.measurements.map((x) => (x.id === id ? { ...x, status } : x)) })), coalesceKey: id, made: [id], now: true });
}

export function makeModuleStore(get: () => StoreLike, id: string, now = () => new Date().toISOString()): MeasurementStore {
  let base: MeasurementRow | null = null;
  // #5522: the agreed documents the opened drawing is seen with; not opened from the store — none
  let seen: string[] = [];
  return {
    async load() {
      const v = measurementOf(gutterData(get().db), id);
      base = v ? own(v.m) : null;
      seen = v ? agreedIds(storedData(get().db), get().db.changeOrders, id) : [];
      return v;
    },
    async save(m, ch, rows) {
      const { db, moduleOp } = get();
      const send = (kind: string, payload: Record<string, unknown>, apply: (d: DB) => DB, key?: string) => {
        const at = now();
        const ok = moduleOp(KEY, { kind, payload, now: true, apply: (d) => touched(m.id, at)(apply(d)), ...(key ? { coalesceKey: key, made: [key] } : {}) });
        if (ok == null) throw new ModuleNotActive("the module is not active");
      };
      const was = gutterData(db).measurements.find((x) => x.id === m.id);
      const putM = (row: MeasurementRow) => send(K.mSave, { m: row }, (d) => withGutterData(d, putSaved({ ...row, ...(was?.updatedAt ? { updatedAt: was.updatedAt } : {}) })), m.id);
      const mine = own(m);
      if (!was) {
        putM(mine);
        base = mine;
        const removed = new Set(ch.remove);
        for (const e of rows ?? ch.save) if (!removed.has(e.id)) send(K.eSave, { e: e as ElementRow & Record<string, unknown> }, (d) => drawnOnLead(d, withGutterData(d, putElement(e)), e.id, m.leadId), e.id);
        return;
      }
      // the status is the store's (M8b): «Смета» makes it ready, a change of the drawing after it makes it a draft
      // again — what the screen holds may be older than either
      const drawingChanged = ch.save.length > 0 || ch.remove.length > 0;
      const status: MeasurementRow["status"] = drawingChanged ? "draft" : was.status;
      // #811: a measurement this store never read (it came after the read — the company's data was on its way): what the screen holds
      // is not the phone's change but nothing read — the stored lead, property and name stay; only the screen's later changes go
      const from = { ...(base ?? mine), status: was.status };
      const mineNow = { ...mine, status };
      const changed = (Object.keys(mineNow) as (keyof MeasurementRow)[]).filter((k) => mineNow[k] !== from[k]);
      if (changed.length) {
        const row = { ...own(was), ...Object.fromEntries(changed.map((k) => [k, mineNow[k]])) } as MeasurementRow;
        if (!same(row, was)) putM(row);
      }
      // what the screen holds now is what its next change is counted from (#811 review: also when nothing changed here)
      base = mineNow;
      // #5522: agreed changes lie over this drawing — what everybody sees goes into the elements first, then the edit over it (canvas/agreed.ts)
      const over = drawingChanged ? settle(storedData(db), db.changeOrders, m.id, seen, ch.remove) : null, mine2 = new Set(ch.save.map((e) => e.id)), off = new Set([...ch.remove, ...(over?.remove ?? [])]);
      for (const e of [...(over?.save ?? []).filter((x) => !mine2.has(x.id)), ...ch.save.map((x) => over?.mark(x) ?? x)]) send(K.eSave, { e: e as ElementRow & Record<string, unknown> }, (d) => drawnOnLead(d, withGutterData(d, putElement(e)), e.id, m.leadId), e.id);
      for (const x of off) send(K.eRemove, { id: x, ...(over?.co.length ? { co: over.co } : {}) }, (d) => withGutterData(d, dropElement(x, over?.co)));
    },
  };
}
