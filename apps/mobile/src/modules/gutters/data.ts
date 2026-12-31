/**
 * The Gutters module's data on the phone and on the server (docs/specs/33-gutters-screens.md П21; tables — П19).
 * On the phone: DB.moduleData.gutters (the core never looks inside). Read: `loadGutters` (ModuleDef.load). Written: one
 * module.op per change (`guttersOps`, ModuleDef.ops):
 *   measurement.save  {m}   a FULL write of the measurement row, coalesceKey = its id (sent before its elements: FK)
 *   element.save      {e}   a FULL write of one element, coalesceKey = its id (П15.6)
 *   element.remove    {id}  deleted_at; no key — never merged, keeps its place after the element's save
 *   measurement.remove {id} deleted_at; no key
 *   photo.add         {f}   a photo of the measurement or of one element: a files row (measurement_id, element_id) and
 *                           the bytes through the core's upload (spec П21.10); no key; `made` = the file id
 *   photo.remove      {id}  deleted_at of that files row; no key
 *   photo.retry       {id, uri} «Повторить» on a photo the cloud refused (#1441): its file sent again, as the core's photo.retry;
 *                           an older build without this kind never queued one (only this build offers «Повторить»)
 *   measurement.underlay {id, underlay|null} «Обвести по фото» (#3557, spec 83 §8 №1): the underlay column only, coalesceKey
 *                           `underlay:<id>`; after photo.add — the server's trigger wants the photo's row; its refusal does not take
 *                           the measurement's save with it. measurement.save never carries the underlay (old phones keep it, T492)
 *   measurement.newDefaults {id, newDefaults|null} «Для новых …» of the drawing (#4996): the new_defaults column only, coalesceKey
 *                           `newDefaults:<id>`, as the underlay; measurement.save never carries it (old phones keep it)
 *   revision.add      {r}   (on the phone too, `revisions` — what a signed job's order is compared with, #5318) a snapshot when «Смета» / «Обновить смету» is pressed (M8b, П23.8): insert or nothing (a replay
 *                           adds nothing); the number is the server's (trigger t03, T98) — the phone sends 1
 * The photos live in the core's DB.files (one list of files), the measurement only names them.
 * Pure but for `guttersOps` (the supabase client).
 */
import type { DB, FileItem } from "@/data/types";
import type { PartQty } from "@octo/estimating-engine";
import { supabase } from "@/cloud/client";
import { PermanentError, takenAt, uploadPhoto } from "@/cloud/ops";
import type { ModuleOpHandler, ModuleRead, ModuleStore } from "../registry";
import type { ElementRow, MeasurementRow } from "./canvas/model";
import { type GuardedUndo, markOf, NO_UNDO, TOO_LATE } from "@/data/undo";
import { leadWorkNext } from "@/data/leadWork";
import { uid } from "@/features/estimateDoc";
import { canRetry, markPhoto } from "@/data/photoUpload";
import { KEY } from "./deletedLines";
import { liveUri } from "@/features/photoUri";
import { type Agreed, agreedFromRow, withAgreed } from "./canvas/agreed";
import { rowsNow } from "./canvas/readDrawing";
import { underlayFits, underlayFromJson, type Underlay } from "./canvas/underlay";
import { hasAny, newDefaultsFit, newDefaultsFromJson, storedDefaults, type NewDefaults } from "./canvas/toolDefaults";

export { KEY };
export const K = { mSave: "measurement.save", mRemove: "measurement.remove", eSave: "element.save", eRemove: "element.remove", pAdd: "photo.add", pRemove: "photo.remove", pRetry: "photo.retry", rAdd: "revision.add", mUnderlay: "measurement.underlay", mNewDefaults: "measurement.newDefaults" } as const;

/** #5318: a drawing as it was when an estimate was made from it (gutter_measurement_revisions): never changed */
export interface RevisionRow {
  id: string;
  measurementId: string;
  elements: ElementRow[];
  /** what the engine counted then (PartQty) */
  parts: PartQty[];
}
export interface GutterData {
  measurements: MeasurementRow[];
  elements: ElementRow[];
  /** the ones the estimates of open jobs were made from, and the ones this phone made; none — not known here */
  revisions?: RevisionRow[];
  /** #5522: what the change orders do to the drawings, as the server said (canvas/agreed.ts) */
  agreed?: Agreed[];
  /** an element deleted here over agreed documents → those documents */
  dropped?: Record<string, string[]>;
}
const EMPTY: GutterData = { measurements: [], elements: [] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** the module's slice of the phone's data (absent or broken → empty) */
/** «Отменить» of several of the module's changes made together (in the order made): all of them or none — the store's
 *  undoTogether (DS §15.2); an older test store without it — one by one, the last first */
export function undoAll(store: Pick<ModuleStore, "undoTogether">, undos: readonly unknown[]): GuardedUndo {
  // what moduleOp gave (the store's undo, or null when the module is off) and the core's own undos; anything else is not
  // an undo — the whole «Отменить» is refused then, never a part silently left out (the director's review of #1279)
  // NO_UNDO — «nothing to take back» (a target the client already has, a refused action): no part, as undoTogether skips it
  const parts = undos.filter((u) => u != null && u !== NO_UNDO);
  if (parts.some((u) => !markOf(u))) {
    console.error("[undo] undoAll got a function the store did not make — refused");
    return TOO_LATE;
  }
  if (store.undoTogether) return store.undoTogether(parts as GuardedUndo[]);
  // an older test store without undoTogether: nothing to take back together
  return NO_UNDO;
}

/** what the module store's moduleOp gave, as the toast takes it: the store's own undo (mutate) — the module not active —
 *  null. Any other function is not an undo (NO_UNDO): a module never makes one of its own (the director's review of
 *  #1279 Б2; test/undoBrand.test.ts) */
export const asUndo = (u: unknown): GuardedUndo | null => (u == null ? null : markOf(u) ? (u as GuardedUndo) : NO_UNDO);

/** the drawings are as agreed (canvas/agreed.ts): a change order the client said yes to is in them. What is stored — `storedData` */
export const gutterData = (db: (Pick<DB, "moduleData"> & Partial<Pick<DB, "changeOrders">>) | null | undefined): GutterData => withAgreed(storedData(db), db?.changeOrders);
/** as stored, without the agreed changes: what a write goes over */
export function storedData(db: Pick<DB, "moduleData"> | null | undefined): GutterData {
  const g = db?.moduleData?.[KEY];
  if (!isObj(g) || !Array.isArray(g.measurements) || !Array.isArray(g.elements)) return EMPTY;
  return g as unknown as GutterData;
}
export const withGutterData = (db: DB, f: (g: GutterData) => GutterData): DB => ({ ...db, moduleData: { ...db.moduleData, [KEY]: f(storedData(db)) } });

/* ---------- local changes (the apply of each module.op) ---------- */
export const putMeasurement = (m: MeasurementRow) => (g: GutterData): GutterData => ({ ...g, measurements: [...g.measurements.filter((x) => x.id !== m.id), m] });
/** #4230: an element saved again keeps its place (the parts' numbers follow the drawing's order, #4159 — «Сохранить» of a window must not
 *  move O1 after O2); a new one goes to the end */
export const putElement = (e: ElementRow) => (g: GutterData): GutterData => {
  const i = g.elements.findIndex((x) => x.id === e.id);
  return { ...g, elements: i < 0 ? [...g.elements, e] : g.elements.map((x, j) => (j === i ? e : x)) };
};
/** `co` — the agreed documents it was deleted over: none of them brings it back */
export const dropElement = (id: string, co: readonly string[] = []) => (g: GutterData): GutterData => ({ ...g, elements: g.elements.filter((x) => x.id !== id), ...(co.length ? { dropped: { ...g.dropped, [id]: [...co] } } : {}) });
/** the snapshot «Смета» made: kept here too — the job's order is compared with it before the server is read */
export const putRevision = (r: RevisionRow) => (g: GutterData): GutterData => ({ ...g, revisions: [...(g.revisions ?? []).filter((x) => x.id !== r.id), r] });
export const dropMeasurement = (id: string) => (g: GutterData): GutterData => ({
  ...g,
  measurements: g.measurements.filter((x) => x.id !== id),
  elements: g.elements.filter((x) => x.measurementId !== id),
});

/** one measurement and its elements, or null */
export function measurementOf(g: GutterData, id: string): { m: MeasurementRow; elements: ElementRow[] } | null {
  const m = g.measurements.find((x) => x.id === id);
  return m ? { m, elements: g.elements.filter((e) => e.measurementId === id) } : null;
}

/** the module's data as a place gets it (DB.moduleData.gutters, unknown to the core) */
export const asGutterData = (data: unknown): GutterData => gutterData({ moduleData: { [KEY]: data } });

/** whose measurements: a lead (`leadId`), an address (`propertyId`) and every lead of that address (`leadIds`) */
export interface MeasureOf {
  leadId?: string;
  propertyId?: string;
  leadIds?: readonly string[];
  /** a lead of a client: every address of that client, each with its leads (`leadPlaces`) */
  places?: readonly { id: string; leadIds: readonly string[] }[];
}

/**
 * every measurement of a lead, an address or a visit, the newest first (#5509, #873). One house — one list: the lead's own, those of its address
 * (made from the client's card: no lead in them) and those of the address's other leads; an address sees the same ones. A lead that got the
 * address (S3, conversion, S8b, merge) keeps its measurement with an empty property — found by `leadIds`, without a write (spec 33 П24 Б4,
 * S4h, #704). A lead with no address yet — its own only. A lead of a client — those of all his addresses (`places`).
 */
export function measurementsFor(g: GutterData, by: MeasureOf): MeasurementRow[] {
  const mates = by.leadId && !by.propertyId ? undefined : by.leadIds;
  return g.measurements
    .filter((m) => (!!by.leadId && m.leadId === by.leadId) || (!!by.propertyId && m.propertyId === by.propertyId) || (!!m.leadId && !!mates?.includes(m.leadId)) || !!by.places?.some((p) => p.id === m.propertyId || (!!m.leadId && p.leadIds.includes(m.leadId))))
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

/** the newest of them, or undefined */
export function latestFor(g: GutterData, by: MeasureOf): MeasurementRow | undefined {
  const of = measurementsFor(g, by);
  // #3557: a picture nothing is traced on yet does not hide a drawing there is something to see in
  const drawn = (m: MeasurementRow) => g.elements.some((e) => e.measurementId === m.id && e.kind === "run");
  return !of[0]?.underlay || drawn(of[0]) ? of[0] : of.find(drawn) ?? of[0];
}

/** the module's two doors of a measurement: the canvas (a new one is drawn there) and its card («Просмотр замера») */
export interface MeasureDoors {
  draw: string;
  view: string;
}

/** the canvas of a new measurement linked to a lead / an address */
export const newMeasureHref = (to: MeasureDoors, by: MeasureOf): string =>
  `${to.draw}?${[by.leadId ? `lead=${encodeURIComponent(by.leadId)}` : "", by.propertyId ? `property=${encodeURIComponent(by.propertyId)}` : ""].filter(Boolean).join("&")}`;
export const viewHref = (to: MeasureDoors, id: string): string => `${to.view}?m=${encodeURIComponent(id)}`;

/**
 * where «Замер желобов» goes for a lead / an address (spec 33 П25.3 В): its newest measurement's card, else the canvas
 * of a new one linked to it (nothing to look at yet; «Готово» → the card)
 */
export function measureHref(to: MeasureDoors, g: GutterData, by: MeasureOf): { href: string; open?: MeasurementRow } {
  const m = latestFor(g, by);
  return m ? { href: viewHref(to, m.id), open: m } : { href: newMeasureHref(to, by) };
}

/** a row of the client's choice: an address (its one measurement or a new one), or one of the several measurements of an address (`m`) */
export interface ClientPlaceRow {
  id: string;
  address: string;
  city?: string;
  href: string;
  m?: MeasurementRow;
}

/**
 * «Замер желобов» on a client's card (spec 33 П24 А3, #697): the measurement is always an address's — one address →
 * straight to it; several → pick; none → the client's card says to add one first. #2271: worked out from the addresses the
 * card gives (`places`) at the press — no screen in between. #5509: an address with several measurements gives a row for each (one choice,
 * never two in a row); `one` — they are all of one address
 */
export function clientStartFor(to: MeasureDoors, g: GutterData, places: readonly { id: string; address: string; city?: string; leadIds: readonly string[] }[]) {
  if (!places.length) return { kind: "none" as const };
  const rows = places.flatMap((p): ClientPlaceRow[] => {
    const by = { propertyId: p.id, leadIds: p.leadIds };
    const ms = measurementsFor(g, by);
    if (ms.length > 1) return ms.map((m) => ({ id: m.id, address: p.address, href: viewHref(to, m.id), m }));
    return [{ id: p.id, address: p.address, ...(p.city ? { city: p.city } : {}), href: measureHref(to, g, by).href }];
  });
  if (rows.length === 1) return { kind: "go" as const, href: rows[0]!.href };
  return { kind: "pick" as const, one: places.length === 1, places: rows };
}

/** the same from the phone's data (the start screen of an old link) */
export function clientStart(to: MeasureDoors, db: Pick<DB, "moduleData" | "leads" | "properties">, customerId: string) {
  const places = db.properties
    .filter((p) => p.customerId === customerId)
    .map((p) => ({ id: p.id, address: p.address, city: p.city, leadIds: db.leads.filter((l) => l.propertyId === p.id).map((l) => l.id) }));
  return clientStartFor(to, gutterData(db), places);
}

/** #5505: the estimate written from this drawing was refused (another device was first): the drawing is not in it — a draft again, so
 *  «Обновить смету» stands on the lead, the measurement and the estimate of every device (`estimateAction`, `staleMeasurements`) */
export function behindEstimate(db: DB, id: string) {
  const was = gutterData(db).measurements.find((m) => m.id === id);
  if (!was) return null;
  const m = { ...ownFields(was), status: "draft" as const };
  return { kind: K.mSave, payload: { m }, coalesceKey: id, made: [id], apply: (d: DB) => {
    const now = gutterData(d).measurements.find((x) => x.id === id);
    return now ? withGutterData(d, putMeasurement({ ...now, status: "draft" })) : d;
  } };
}
/** the measurement's own fields (what measurement.save writes) */
export const ownFields = (m: MeasurementRow): MeasurementRow => ({ id: m.id, label: m.label, status: m.status, propertyId: m.propertyId, leadId: m.leadId, ...(m.accuracy ? { accuracy: m.accuracy } : {}) });

/**
 * #1265: a waiting op written again from the phone's data (an earlier change folded into it was taken back): a
 * measurement's save — its row now; an element's — the element now; gone from the phone, or another kind — null. The
 * row as the phone holds it after the undo: so the op carries every later change folded into it (B, C…) and none of the
 * one taken back (the director's review of #1279 №4).
 */
/**
 * #812 (G-13): a change of mine still in the queue laid over the data just read from the server (ModuleDef.replay) — so a stuck
 * edit of the drawing does not vanish from the screen on a read. The ops carry whole rows: a save is an upsert by id (a measurement
 * keeps its underlay — the save never carries it; an element keeps its place); a remove takes the row away (a measurement — with
 * its elements); the underlay — that field; a revision — its snapshot (what the order is compared with). The measurement is touched at the change's time, as on the phone (`updatedAt` — the
 * newest first, `latestFor`). An element whose measurement is not there (removed meanwhile) is not added. NOT laid over: photos
 * (the core's db.files — the store keeps a queued one, #4982).
 */
export function replayGutters(data: unknown, op: { kind: string; payload: Record<string, unknown>; at?: string }): unknown {
  const g = data as GutterData | undefined;
  if (!g || !Array.isArray(g.measurements) || !Array.isArray(g.elements)) return data;
  const p = op.payload;
  const idOf = (x: unknown) => (x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? (x as { id: string }).id : undefined);
  // the measurement touched at the change's time — never older than what the read has
  const touch = (m: MeasurementRow): MeasurementRow => (op.at && (!m.updatedAt || m.updatedAt < op.at) ? { ...m, updatedAt: op.at } : m);
  const touchOf = (ms: MeasurementRow[], id: string) => ms.map((x) => (x.id === id ? touch(x) : x));
  switch (op.kind) {
    case K.mSave: {
      const id = idOf(p.m);
      if (!id) return data;
      const old = g.measurements.find((x) => x.id === id);
      const m = touch({ ...(old ?? {}), ...(p.m as MeasurementRow) } as MeasurementRow);
      return { ...g, measurements: old ? g.measurements.map((x) => (x.id === id ? m : x)) : [...g.measurements, m] };
    }
    case K.eSave: {
      const id = idOf(p.e);
      const e = p.e as ElementRow;
      if (!id || !g.measurements.some((x) => x.id === e.measurementId)) return data;
      return { ...g, measurements: touchOf(g.measurements, e.measurementId), elements: g.elements.some((x) => x.id === id) ? g.elements.map((x) => (x.id === id ? e : x)) : [...g.elements, e] };
    }
    case K.eRemove: {
      const gone = typeof p.id === "string" ? g.elements.find((x) => x.id === p.id) : undefined;
      const co = Array.isArray(p.co) ? p.co.filter((x): x is string => typeof x === "string") : [];
      return gone || (co.length && typeof p.id === "string") ? dropElement(p.id as string, co)(gone ? { ...g, measurements: touchOf(g.measurements, gone.measurementId) } : g) : data;
    }
    case K.mRemove:
      return typeof p.id === "string" && g.measurements.some((x) => x.id === p.id)
        ? { ...g, measurements: g.measurements.filter((x) => x.id !== p.id), elements: g.elements.filter((x) => x.measurementId !== p.id) }
        : data;
    case K.mUnderlay: {
      if (typeof p.id !== "string" || !g.measurements.some((x) => x.id === p.id)) return data;
      const u = p.underlay === null ? null : underlayFromJson(p.underlay);
      if (u === null && p.underlay !== null) return data; // not an underlay the server would take: as read
      return { ...g, measurements: g.measurements.map((x) => (x.id !== p.id ? x : u ? { ...x, underlay: u } : (({ underlay: _u, ...rest }) => rest)(x))) };
    }
    case K.rAdd: {
      const r = isObj(p.r) ? revisionFromRow({ ...p.r, measurement_id: p.r.measurementId }) : null;
      return r ? putRevision(r)(g) : data;
    }
    case K.mNewDefaults: {
      if (typeof p.id !== "string" || !g.measurements.some((x) => x.id === p.id)) return data;
      return putNewDefaults(p.id, newDefaultsFromJson(p.newDefaults) ?? null)(g);
    }
    default:
      return data;
  }
}

export function rebuildOp(op: { kind: string; payload: Record<string, unknown> }, d: DB): Record<string, unknown> | null {
  const g = storedData(d);
  if (op.kind === K.mSave) {
    const id = (op.payload.m as { id?: unknown } | undefined)?.id;
    const m = g.measurements.find((x) => x.id === id);
    return m ? { ...op.payload, m: ownFields(m) } : null;
  }
  if (op.kind === K.mUnderlay) {
    const m = g.measurements.find((x) => x.id === op.payload.id);
    return m ? { id: m.id, underlay: m.underlay ?? null } : null;
  }
  if (op.kind === K.mNewDefaults) {
    const m = g.measurements.find((x) => x.id === op.payload.id);
    return m ? { id: m.id, newDefaults: m.newDefaults ?? null } : null;
  }
  if (op.kind === K.eSave) {
    const id = (op.payload.e as { id?: unknown } | undefined)?.id;
    const e = g.elements.find((x) => x.id === id);
    return e ? { ...op.payload, e: e as ElementRow & Record<string, unknown> } : null;
  }
  return null;
}

/**
 * S1b «Сделать заявкой»: the new lead made from a draft takes it (ModuleDef.leadCreated). A measurement the store does
 * not have (never saved) or one already on a lead — nothing. Returns the store's «Отменить».
 */
export function linkLead(store: ModuleStore, ref: string, leadId: string): GuardedUndo | null {
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  if (!m || m.leadId) return null;
  const row = { ...ownFields(m), leadId };
  const undo = store.moduleOp(KEY, { kind: K.mSave, payload: { m: row }, apply: (d) => drawnLinked(withGutterData(d, putMeasurement({ ...m, leadId })), m.id, leadId), coalesceKey: m.id, made: [m.id] });
  return asUndo(undo);
}

/** #4529: a measurement with something drawn given to a lead — the lead is «На связи» (as the server's t60 on gutter_measurements) */
function drawnLinked(d: DB, measurementId: string, leadId: string | null | undefined): DB {
  return leadId && gutterData(d).elements.some((e) => e.measurementId === measurementId)
    ? leadWorkNext(d, leadId, { statusId: uid(), at: new Date().toISOString() }, "measurement")
    : d;
}

/**
 * «Привязать» (founder 09.11, версия 475): a draft for nobody goes to a client's address (the client's place shows it,
 * «Открыть замер»). A measurement the store does not have, or one already on a lead or an address — nothing.
 */
export function linkProperty(store: ModuleStore, ref: string, propertyId: string): GuardedUndo | null {
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  if (!m || m.leadId || m.propertyId) return null;
  const row = { ...ownFields(m), propertyId };
  const undo = store.moduleOp(KEY, { kind: K.mSave, payload: { m: row }, apply: (d) => withGutterData(d, putMeasurement({ ...m, propertyId })), coalesceKey: m.id, made: [m.id] });
  return asUndo(undo);
}

/** the measurement goes to an address of the client its lead is of; a lead the phone does not know — of the client its address was of */
function leadStays(db: Pick<DB, "leads" | "properties">, m: MeasurementRow, to: { propertyId: string; customerId?: string }): boolean {
  const of = (id: string | null | undefined) => (id ? db.properties.find((p) => p.id === id)?.customerId : undefined);
  const lead = db.leads.find((l) => l.id === m.leadId);
  const was = lead ? lead.customerId : of(m.propertyId);
  return !!was && was === (to.customerId ?? of(to.propertyId));
}

/**
 * «Привязать к другому» / «Отвязать» (founder 09.11, #692; spec 33 П24 Б5): a measurement linked by mistake goes to
 * another lead or address, or back to the drafts (`null`). Unlike linkLead / linkProperty an existing link is replaced:
 * a lead → the lead only, an address → the address only — but another address of the SAME client keeps the lead (#5511), one this phone
 * does not know too. `customerId` — whose the address is, when it was made a moment ago (not in this render's data). Returns the store's «Отменить».
 */
export function relink(store: ModuleStore, ref: string, to: { leadId: string } | { propertyId: string; customerId?: string } | null): GuardedUndo | null {
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  if (!m) return null;
  const next: MeasurementRow = { ...m, leadId: to && "leadId" in to ? to.leadId : to && m.leadId && leadStays(store.db, m, to) ? m.leadId : null, propertyId: to && "propertyId" in to ? to.propertyId : null };
  if (next.leadId === m.leadId && next.propertyId === m.propertyId) return null;
  const undo = store.moduleOp(KEY, { kind: K.mSave, payload: { m: ownFields(next) }, apply: (d) => (next.leadId !== m.leadId ? drawnLinked(withGutterData(d, putMeasurement(next)), m.id, next.leadId) : withGutterData(d, putMeasurement(next))), coalesceKey: m.id, made: [m.id] });
  return asUndo(undo);
}

/**
 * «Удалить замер» (founder 09.11, #690; П24 Б6): soft (the server sets deleted_at), its elements go with it on the
 * phone. Not when a signed estimate stands on it — the caller checks (estimateLink.signedOn); the server refuses too.
 */
export function removeMeasurement(store: ModuleStore, ref: string): GuardedUndo | null {
  const g = gutterData(store.db);
  if (!g.measurements.some((x) => x.id === ref)) return null;
  const undo = store.moduleOp(KEY, {
    kind: K.mRemove,
    payload: { id: ref },
    apply: (d) => withGutterData(d, (x) => ({ ...x, measurements: x.measurements.filter((m) => m.id !== ref), elements: x.elements.filter((e) => e.measurementId !== ref) })),
    coalesceKey: ref,
  });
  return asUndo(undo);
}

/**
 * «Точность замера» from the measurement's card (spec 33 П25.3 Б1; the same choice as the canvas's «⋯», #739): only the
 * measurement's own field — the drawing is not changed, so its status (made into an estimate or not) stays.
 */
export function setAccuracy(store: ModuleStore, ref: string, accuracy: "rough" | "tape"): GuardedUndo | null {
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  if (!m || (m.accuracy ?? "rough") === accuracy) return null;
  const next: MeasurementRow = { ...m, accuracy };
  const undo = store.moduleOp(KEY, { kind: K.mSave, payload: { m: ownFields(next) }, apply: (d) => withGutterData(d, putMeasurement(next)), coalesceKey: m.id, made: [m.id] });
  return asUndo(undo);
}

/**
 * The rows of a copy (pure): a new measurement with the same link and accuracy, a draft (no estimate of it yet); every
 * element with a new id — a downspout follows its gutter's new id. No estimates, sends or photos (spec 33 П25.3 Г).
 */
export function copyRows(m: MeasurementRow, elements: readonly ElementRow[], newId: () => string): { m: MeasurementRow; elements: ElementRow[] } {
  const id = newId();
  const ids = new Map(elements.map((e) => [e.id, newId()]));
  const copy: MeasurementRow = { id, label: m.label, status: "draft", propertyId: m.propertyId, leadId: m.leadId, ...(m.accuracy ? { accuracy: m.accuracy } : {}) };
  return {
    m: copy,
    elements: elements.map((e) => {
      const runId = (e.geom as { runId?: unknown }).runId;
      const geom = e.kind === "downspout" && typeof runId === "string" ? { ...e.geom, runId: ids.get(runId) ?? runId } : { ...e.geom };
      return { ...e, id: ids.get(e.id)!, measurementId: id, geom, attrs: { ...e.attrs } };
    }),
  };
}

/**
 * «Дублировать» (spec 33 П25.3 Г): the copy is written as the canvas writes a new one — the measurement first (its
 * elements refer to it), then each element. One «Отменить» takes all of it back. The module not active → nothing.
 */
export function duplicateMeasurement(store: ModuleStore, ref: string, newId: () => string, now = () => new Date().toISOString()): { id: string; undo: GuardedUndo } | null {
  const v = measurementOf(gutterData(store.db), ref);
  if (!v) return null;
  // #3557: the copy has no photo to follow — it takes the lines where the ruler of now has them
  const c = copyRows(v.m, rowsNow(v.m, v.elements), newId);
  const at = now();
  const undos: GuardedUndo[] = [];
  const put = (u: unknown) => {
    const undo = asUndo(u);
    if (undo) undos.push(undo);
    return u != null;
  };
  const row: MeasurementRow = { ...c.m, updatedAt: at };
  if (!put(store.moduleOp(KEY, { kind: K.mSave, payload: { m: ownFields(c.m) }, apply: (d) => withGutterData(d, putMeasurement(row)), coalesceKey: c.m.id, made: [c.m.id] }))) return null;
  for (const e of c.elements) put(store.moduleOp(KEY, { kind: K.eSave, payload: { e: e as ElementRow & Record<string, unknown> }, apply: (d) => withGutterData(d, putElement(e)), coalesceKey: e.id, made: [e.id] }));
  // #4996: the copy draws its new ones as the original does — «Для новых …» goes with it (its own op, after the row)
  if (v.m.newDefaults) put(setNewDefaults(store, c.m.id, v.m.newDefaults));
  return { id: c.m.id, undo: undoAll(store, undos) };
}

/** what «Привязать» offers for a typed text: open leads and clients by name (and a lead's address), the first few */
export function linkChoices(db: Pick<DB, "leads" | "customers" | "properties">, q: string, max = 8) {
  const s = q.trim().toLowerCase();
  // #4428 (crm review): a phone is found by its digits from 3 on, as the app's pickers (a tech at the house types what he sees)
  const digits = s.replace(/\D/g, "");
  // only a query of a phone's characters (code review #4428: «123 Elm» is an address, not a phone)
  const byPhone = (...ps: (string | undefined)[]) => digits.length >= 3 && /^[\d\s()+\-.]+$/.test(s) && ps.some((p) => (p ?? "").replace(/\D/g, "").includes(digits));
  const hit = (...xs: (string | undefined)[]) => !s || xs.some((x) => x?.toLowerCase().includes(s));
  const placesOf = (id: string) => db.properties.filter((p) => p.customerId === id);
  const allLeads = db.leads.filter((l) => l.status !== "won" && l.status !== "lost" && l.status !== "declined" && (hit(l.name, l.address) || byPhone(l.phone)));
  // #4428: a client by a name, a phone or an address of his (a tech at the house types the street); a merged one is not offered
  const allClients = db.customers.filter((c) => !c.mergedIntoId).filter((c) => hit(c.name) || byPhone(c.phone) || placesOf(c.id).some((p) => hit(p.address, p.city)));
  return {
    leads: allLeads.slice(0, max),
    clients: allClients.slice(0, max).map((c) => ({ c, places: placesOf(c.id) })),
    /** how many there are on each tab — «Найдено в лидах · N» when the other tab finds none (#4428) */
    leadsN: allLeads.length,
    clientsN: allClients.length,
  };
}

/* ---------- the server's rows ---------- */
const KINDS = new Set(["run", "downspout"]);
const CONF = new Set(["auto", "drawn", "taped"]);

export function measurementFromRow(r: Record<string, unknown>): MeasurementRow | null {
  const id = str(r.id);
  if (!id) return null;
  const u = underlayFromJson(r.underlay);
  const nd = newDefaultsFromJson(r.new_defaults);
  return {
    id,
    label: str(r.label),
    status: r.status === "ready" ? "ready" : "draft",
    propertyId: str(r.property_id),
    leadId: str(r.lead_id),
    accuracy: r.accuracy === "tape" ? "tape" : "rough",
    ...(u ? { underlay: u } : {}),
    ...(nd ? { newDefaults: nd } : {}),
    ...(str(r.updated_at) ? { updatedAt: str(r.updated_at)! } : {}),
  };
}
/** the kinds this version draws (run, downspout); a newer version's kinds are left out, so they are never «removed» */
export function elementFromRow(r: Record<string, unknown>): ElementRow | null {
  const id = str(r.id);
  const measurementId = str(r.measurement_id);
  if (!id || !measurementId || typeof r.kind !== "string" || !KINDS.has(r.kind)) return null;
  return {
    id,
    measurementId,
    kind: r.kind as ElementRow["kind"],
    geom: isObj(r.geom) ? r.geom : {},
    attrs: isObj(r.attrs) ? r.attrs : {},
    confidence: typeof r.confidence === "string" && CONF.has(r.confidence) ? (r.confidence as ElementRow["confidence"]) : "drawn",
  };
}

/** a revision as read (or as the queue holds it): its elements by the same checks as the drawing's own; its parts as the engine wrote them */
export function revisionFromRow(r: Record<string, unknown>): RevisionRow | null {
  const id = str(r.id), measurementId = str(r.measurement_id);
  if (!id || !measurementId || !Array.isArray(r.elements)) return null;
  const elements = r.elements.flatMap((e) => (isObj(e) ? elementFromRow({ ...e, measurement_id: e.measurementId ?? e.measurement_id ?? measurementId }) ?? [] : []));
  // an element nobody can read: the snapshot is not whole — nothing is compared with it
  if (elements.length !== r.elements.length) return null;
  const parts = (Array.isArray(r.parts) ? r.parts : []).filter((p) => isObj(p) && typeof p.key === "string" && isObj(p.attrs) && Number.isFinite(Number(p.qty)));
  return { id, measurementId, elements, parts: parts as unknown as PartQty[] };
}

/** ModuleDef.load: the company's live measurements and their live elements (RLS: what this person sees), and the drawings the open jobs' estimates
 *  were made from (#5318). A snapshot never changes: one the phone has is not read again; when only this read fails, the drawings are new and the
 *  phone's snapshots stay — the missing ones are asked for at the next read */
export async function loadGutters(read: ModuleRead): Promise<GutterData> {
  const signed = [...new Set((read.sources ?? []).flatMap((x) => (isObj(x) && x.module === KEY && x.gone !== true && str(x.revisionId) ? [x.revisionId as string] : [])))];
  const had = isObj(read.had) && Array.isArray(read.had.revisions) ? (read.had.revisions as RevisionRow[]) : [];
  const have = new Set(had.map((r) => r.id));
  const ask = signed.filter((id) => !have.has(id));
  const [ms, es, rs, as] = await Promise.all([
    read.live("gutter_measurements", "id, property_id, lead_id, label, status, accuracy, underlay, new_defaults, updated_at"),
    read.live("gutter_measurement_elements", "id, measurement_id, kind, geom, attrs, confidence"),
    ask.length && read.byId ? read.byId("gutter_measurement_revisions", "id, measurement_id, elements, parts", ask).catch(() => null) : Promise.resolve([]),
    // #5522: a server without it says nothing — the change orders of this phone do (the office's)
    read.rpc && read.companyId ? read.rpc("gutter_agreed_changes", { p_company_id: read.companyId }) : Promise.resolve(null),
  ]);
  const agreed = as?.map(agreedFromRow).filter((x): x is Agreed => !!x);
  const measurements = ms.map(measurementFromRow).filter((x): x is MeasurementRow => !!x);
  const ids = new Set(measurements.map((m) => m.id));
  const elements = es.map(elementFromRow).filter((x): x is ElementRow => !!x && ids.has(x.measurementId));
  const of = new Set(signed);
  const revisions = [...(rs ? had.filter((r) => of.has(r.id)) : had), ...(rs ?? []).map(revisionFromRow).filter((x): x is RevisionRow => !!x)];
  return { measurements, elements, ...(revisions.length ? { revisions } : {}), ...(agreed?.length ? { agreed } : {}) };
}

/* ---------- photos (spec П21.10) ---------- */
/** the photos of a measurement (elementId undefined), of one element (an id), newest last; the plan under the drawing is not one of
 *  them (#3557, spec 83 §8 №2: it is the underlay's, «Убрать чертёж» takes it away) */
export function photosOf(db: Pick<DB, "files"> & Partial<Pick<DB, "moduleData">>, measurementId: string, elementId?: string | null): FileItem[] {
  const plan = gutterData(db).measurements.find((m) => m.id === measurementId)?.underlay?.photoId;
  return (db.files ?? [])
    .filter((f) => f.kind === "photo" && f.measurementId === measurementId && f.id !== plan && (elementId === undefined ? !f.elementId : f.elementId === elementId))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** a photo of the measurement (or of its element): on the phone at once, to the server through the queue */
export function addPhoto(store: ModuleStore, x: { id: string; measurementId: string; elementId?: string | null; uri?: string; at: string }) {
  const f: FileItem = { id: x.id, kind: "photo", measurementId: x.measurementId, ...(x.elementId ? { elementId: x.elementId } : {}), ...(x.uri ? { uri: x.uri } : {}), at: x.at };
  return asUndo(store.moduleOp(KEY, {
    kind: K.pAdd,
    payload: { f: { id: f.id, measurementId: f.measurementId, elementId: f.elementId ?? null, uri: f.uri ?? null, at: f.at } },
    apply: (d) => ({ ...d, files: [...(d.files ?? []).filter((y) => y.id !== f.id), f] }),
    made: [f.id],
  }));
}

/** a plain refusal of a photo still on this phone: «Повторить» may help */
export const retryable = (f: FileItem): boolean => { const uri = liveUri(f.uri); return !!uri && canRetry({ id: f.id, kind: "before", uri, ...(f.upload ? { upload: f.upload } : {}) }); };
/**
 * #1441 «Повторить» on a measurement's photo the cloud refused: the mark goes at once (it is being sent), the file goes again
 * through the queue; a second refusal puts the mark back with its reason (the store's `markPhoto` on the op's answer). Only a
 * plain refusal of a file still on this phone (`canRetry`, as a visit's photo).
 */
export function retryPhoto(store: ModuleStore, id: string) {
  const f = (store.db.files ?? []).find((x) => x.id === id);
  // the same rule as a visit's photo (`canRetry`), on the file this page can still read (a dead `blob:` of another page — nothing to send)
  const uri = liveUri(f?.uri);
  if (!f || !uri || !retryable(f)) return null;
  return asUndo(store.moduleOp(KEY, { kind: K.pRetry, payload: { id, uri }, apply: (d) => markPhoto(d, id, null, "") }));
}

/** a photo removed (deleted_at); the returned undo puts it back (rule 5) */
export function removePhoto(store: ModuleStore, id: string) {
  return asUndo(store.moduleOp(KEY, { kind: K.pRemove, payload: { id }, apply: (d) => ({ ...d, files: (d.files ?? []).filter((y) => y.id !== id) }) }));
}

/* ---------- «Обвести по фото» (#3557, spec 83 §8) ---------- */
/** «по чертежу — проверьте на месте» (§5.1 п.5, §8 №6): drawn over a plan and not checked with a tape — worked out, no new value */
export const byPlan = (m: Pick<MeasurementRow, "underlay" | "accuracy">) => !!m.underlay && m.accuracy !== "tape";

/** the underlay put, changed or (null) taken away — its own op (§8 №1). What the screen gives goes through the same check as a read
 *  (a sheet that is no sheet is never queued: the server would refuse it and hold the queue); the same again or an unknown
 *  measurement — nothing; over 4 KB — `UNDERLAY_TOO_BIG` (the screen tells what to do). The apply works on the row as it is then (what else changed meanwhile stays).
 *  `now` — the caller shows no «Вернуть» that takes this very op back (#5509: the canvas's ruler and «Прозрачность фото»): sent at once */
export const UNDERLAY_TOO_BIG = "too-big" as const;
export function setUnderlay(store: ModuleStore, ref: string, u: Underlay | null, now?: "now"): GuardedUndo | null | typeof UNDERLAY_TOO_BIG {
  const v = u === null ? null : underlayFromJson(u);
  if (u !== null && !v) return null;
  // over its size: the server would refuse it for good — never queued, and SAID to the screen (not «nothing changed»: rule 33, review of #4720 №1)
  if (v && !underlayFits(v)) return UNDERLAY_TOO_BIG;
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  if (!m || JSON.stringify(m.underlay ?? null) === JSON.stringify(v)) return null;
  return asUndo(store.moduleOp(KEY, { kind: K.mUnderlay, payload: { id: m.id, underlay: v }, apply: (d) => withGutterData(d, putUnderlay(m.id, v)), coalesceKey: `underlay:${m.id}`, ...(now ? { now: true } : {}) }));
}
/** «Убрать план» (§8 №2, review of #4709 №3): the underlay AND its photo go together, and one «Вернуть» puts both back (a plan taken off
 *  with its photo kept would leave a file nobody sees: the strip hides the plan's photo). None to remove — null. `whole` — the empty measurement
 *  the photo made goes with it: only `takePhotoOff` (draw/planBegin.ts) says so, never this phone's empty copy alone (review of #5363 №1) */
export function removePlan(store: ModuleStore, ref: string, whole = false): GuardedUndo | null {
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  const photoId = m?.underlay?.photoId;
  if (!m || !photoId) return null;
  const a = setUnderlay(store, ref, null) as GuardedUndo | null; // null is never too big
  const b = (store.db.files ?? []).some((f) => f.id === photoId) ? removePhoto(store, photoId) : null;
  const bare = whole && !gutterData(store.db).elements.some((e) => e.measurementId === ref) && !(store.db.files ?? []).some((f) => f.measurementId === ref && f.id !== photoId);
  const c = bare ? removeMeasurement(store, ref) : null;
  return a || b ? undoAll(store, [a, b, c]) : null;
}
/** the underlay of the row as it is (absent — nothing) */
const putUnderlay = (id: string, u: Underlay | null) => (g: GutterData): GutterData => {
  const cur = g.measurements.find((x) => x.id === id);
  if (!cur) return g;
  const { underlay: _old, ...rest } = cur;
  return putMeasurement(u ? { ...rest, underlay: u } : rest)(g);
};
/** measurement.save on the phone: its own fields; the underlay is not one of them (its own op) — the row's stays (review of #4709 №1) */
export const putSaved = (row: MeasurementRow) => (g: GutterData): GutterData => {
  const was = g.measurements.find((x) => x.id === row.id);
  const keep = was?.underlay;
  const nd = was?.newDefaults; // #4996: nor «Для новых …» (its own op)
  const { underlay: _drop, newDefaults: _nd, ...own } = row;
  return putMeasurement({ ...own, ...(keep ? { underlay: keep } : {}), ...(nd ? { newDefaults: nd } : {}) })(g);
};

/* ---------- «Для новых …» of the drawing (#4996) ---------- */
/** the row's «Для новых …» as given (null — none) */
const putNewDefaults = (id: string, nd: NewDefaults | null) => (g: GutterData): GutterData => {
  const cur = g.measurements.find((x) => x.id === id);
  if (!cur) return g;
  const { newDefaults: _old, ...rest } = cur;
  return putMeasurement(nd ? { ...rest, newDefaults: nd } : rest)(g);
};
/**
 * «Для новых …» set, changed or (nothing set) cleared — its own op, as the underlay: the same again, an unknown measurement or the module
 * off — null (the screen keeps its choice); over the column's size — null too (never queued: the server would refuse it for good; the
 * window's choices are a few words, it never is). `now` — as setUnderlay's: the canvas takes no «Вернуть» of it (#5509); a copy's
 * («Дублировать») does — without it.
 */
export function setNewDefaults(store: ModuleStore, ref: string, nd: NewDefaults, now?: "now"): GuardedUndo | null {
  const v = hasAny(nd) ? newDefaultsFromJson(storedDefaults(nd)) ?? null : null;
  if (v && !newDefaultsFit(v)) return null;
  const m = gutterData(store.db).measurements.find((x) => x.id === ref);
  if (!m || JSON.stringify(m.newDefaults ?? null) === JSON.stringify(v)) return null;
  return asUndo(store.moduleOp(KEY, { kind: K.mNewDefaults, payload: { id: m.id, newDefaults: v }, apply: (d) => withGutterData(d, putNewDefaults(m.id, v)), coalesceKey: `newDefaults:${m.id}`, ...(now ? { now: true } : {}) }));
}

/* ---------- module.op → the server ---------- */
export const measurementToDb = (m: MeasurementRow, companyId: string) => ({
  id: m.id, company_id: companyId, property_id: m.propertyId ?? null, lead_id: m.leadId ?? null, label: m.label, status: m.status, ...(m.accuracy ? { accuracy: m.accuracy } : {}), deleted_at: null,
});
export const elementToDb = (e: ElementRow, companyId: string) => ({
  id: e.id, company_id: companyId, measurement_id: e.measurementId, kind: e.kind, geom: e.geom, attrs: e.attrs, confidence: e.confidence, deleted_at: null,
});

const bad = (what: string) => new PermanentError(`gutters: ${what}`, 400, "22023");

export const guttersOps: ModuleOpHandler = async (op, { companyId, run }) => {
  const p = op.payload;
  const now = new Date().toISOString();
  switch (op.kind) {
    case K.mSave: {
      const m = isObj(p.m) ? measurementFromRow({ ...p.m, property_id: p.m.propertyId, lead_id: p.m.leadId }) : null;
      if (!m) throw bad("measurement.save without a measurement");
      return run(supabase.from("gutter_measurements").upsert(measurementToDb(m, companyId), { onConflict: "id" }));
    }
    case K.mUnderlay: {
      const id = str(p.id);
      const u = p.underlay === null ? null : underlayFromJson(p.underlay);
      if (!id || (u === null && p.underlay !== null)) throw bad("measurement.underlay without a measurement or an underlay");
      if (u && !underlayFits(u)) throw bad("measurement.underlay is over its size");
      // an update RLS does not let see the row changes nothing and says nothing: read back, none — refused (review of #4709 №4)
      const res = await supabase.from("gutter_measurements").update({ underlay: u }).eq("id", id).eq("company_id", companyId).select("id");
      await run(Promise.resolve(res));
      if (!Array.isArray(res.data) || !res.data.length) throw new PermanentError("gutters: measurement.underlay — no such measurement for me", 403, "42501");
      return;
    }
    case K.mNewDefaults: {
      const id = str(p.id);
      const nd = p.newDefaults === null ? null : newDefaultsFromJson(p.newDefaults) ?? null;
      if (!id || (nd === null && p.newDefaults !== null)) throw bad("measurement.newDefaults without a measurement or its choice");
      if (nd && !newDefaultsFit(nd)) throw bad("measurement.newDefaults is over its size");
      // as the underlay: an update RLS does not let see changes nothing and says nothing — read back, none — refused
      const res = await supabase.from("gutter_measurements").update({ new_defaults: nd }).eq("id", id).eq("company_id", companyId).select("id");
      await run(Promise.resolve(res));
      if (!Array.isArray(res.data) || !res.data.length) throw new PermanentError("gutters: measurement.newDefaults — no such measurement for me", 403, "42501");
      return;
    }
    case K.eSave: {
      const e = isObj(p.e) ? elementFromRow({ ...p.e, measurement_id: p.e.measurementId }) : null;
      if (!e) throw bad("element.save without an element");
      return run(supabase.from("gutter_measurement_elements").upsert(elementToDb(e, companyId), { onConflict: "id" }));
    }
    case K.eRemove:
    case K.mRemove: {
      const id = str(p.id);
      if (!id) throw bad(`${op.kind} without an id`);
      const table = op.kind === K.eRemove ? "gutter_measurement_elements" : "gutter_measurements";
      return run(supabase.from(table).update({ deleted_at: now }).eq("id", id).eq("company_id", companyId));
    }
    case K.pAdd: {
      const f = isObj(p.f) ? p.f : null;
      const id = f && str(f.id);
      const mid = f && str(f.measurementId);
      if (!f || !id || !mid) throw bad("photo.add without a photo");
      const eid = str(f.elementId);
      await run(
        supabase.from("files").upsert(
          { id, company_id: companyId, kind: "photo", measurement_id: mid, element_id: eid ?? null, taken_at: takenAt(f.at) },
          { onConflict: "id", ignoreDuplicates: true },
        ),
      );
      const uri = str(f.uri);
      // #1441: how the file went — the store marks the photo (refused, with why) or takes the mark off, as a visit's photo
      if (uri) return { photo: { id, failed: await uploadPhoto(companyId, id, uri) } };
      return;
    }
    case K.pRetry: {
      const id = str(p.id);
      const uri = str(p.uri);
      if (!id || !uri) throw bad("photo.retry without a photo");
      return { photo: { id, failed: await uploadPhoto(companyId, id, uri) } };
    }
    case K.pRemove: {
      const id = str(p.id);
      if (!id) throw bad("photo.remove without an id");
      return run(supabase.from("files").update({ deleted_at: now }).eq("id", id).eq("company_id", companyId));
    }
    case K.rAdd: {
      const r = isObj(p.r) ? p.r : null;
      const id = r && str(r.id);
      const mid = r && str(r.measurementId);
      if (!r || !id || !mid || !Array.isArray(r.elements) || !Array.isArray(r.parts)) throw bad("revision.add without a revision");
      return run(
        supabase.from("gutter_measurement_revisions").upsert(
          { id, company_id: companyId, measurement_id: mid, revision: 1, elements: r.elements, parts: r.parts, engine_version: str(r.engineVersion) ?? "unknown" },
          { onConflict: "id", ignoreDuplicates: true },
        ),
      );
    }
    default:
      throw bad(`unknown change ${op.kind}`);
  }
};
