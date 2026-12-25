/**
 * «Чертёж по фото» on a drawing with no line yet (#3557, founder 24.12). The canvas writes a measurement with its first line only — an opened
 * and left canvas makes no empty draft (`makeSaver`) —, and the plan hangs on the measurement's row: `measurement.underlay` changes a row that
 * is there, and the photo's file points at it. So the plan of a new drawing brings its measurement with it: the row, «для новых» (the kind and
 * size picked before), the photo and the underlay — in this order, one after another in the queue. Nothing is written before the plan is set:
 * a photo picked and left makes no draft. Pure but for the store it is given.
 */
import type { MeasurementRow } from "../canvas/model";
import { makeModuleStore } from "../canvas/moduleStore";
import type { NewDefaults } from "../canvas/toolDefaults";
import { underlayFits, underlayFromJson, type Underlay } from "../canvas/underlay";
import { addPhoto, gutterData, removePhoto, setNewDefaults, setUnderlay, undoAll, UNDERLAY_TOO_BIG } from "../data";
import type { GuardedUndo } from "@/data/undo";
import type { ModuleStore } from "../../registry";

/** what the canvas knows of a drawing that is not written yet */
export interface FreshDrawing { m: MeasurementRow; newDefaults: NewDefaults }

/** the store as it is after each of several ops made in one go: a screen's `store.db` is the copy of its last render */
function inOneGo(store: ModuleStore): ModuleStore {
  let db = store.db;
  return {
    ...store,
    get db() { return db; },
    moduleOp: (key, change) => {
      const undo = store.moduleOp(key, change);
      if (undo) db = change.apply(db);
      return undo;
    },
  };
}

/** the plan set on its measurement (made here when the drawing is new); false — it could not be, and nothing is left behind */
export async function putPlan(store: ModuleStore, x: { measurementId: string; uri: string; at: string; underlay: Underlay; fresh?: FreshDrawing; /** another picture lay there: its photo goes with it, one way back for both */ onReplaced?: (undo: GuardedUndo) => void }): Promise<boolean> {
  // said BEFORE anything is written: a photo left with no plan is a file nobody sees, a measurement with neither — an empty draft
  const v = underlayFromJson(x.underlay);
  if (!v || !underlayFits(v)) return false;
  const s = inOneGo(store);
  if (!gutterData(s.db).measurements.some((r) => r.id === x.measurementId)) {
    if (!x.fresh) return false;
    try {
      await makeModuleStore(() => s, x.measurementId).save(x.fresh.m, { save: [], remove: [] });
    } catch {
      return false; // the module is not active
    }
    setNewDefaults(s, x.measurementId, x.fresh.newDefaults);
  }
  const old = gutterData(s.db).measurements.find((r) => r.id === x.measurementId)?.underlay?.photoId;
  const a = addPhoto(s, { id: x.underlay.photoId, measurementId: x.measurementId, uri: x.uri, at: x.at });
  const r = setUnderlay(s, x.measurementId, x.underlay);
  if (r !== null && r !== UNDERLAY_TOO_BIG) {
    // the picture before it: nobody sees a plan's photo without its plan — it goes too
    if (old && old !== x.underlay.photoId) {
      const c = (s.db.files ?? []).some((f) => f.id === old) ? removePhoto(s, old) : null;
      x.onReplaced?.(undoAll(store, [a, r, c]));
    }
    return true;
  }
  removePhoto(s, x.underlay.photoId);
  return false;
}

type Route = { params?: object };
/** the canvas the step was opened from lies right under it: the step goes BACK to it — a second canvas over the first would leave the first
 *  with an old drawing under «‹» */
export function canvasBelow(state: { index?: number; routes: readonly Route[] } | undefined): boolean {
  const under = state?.routes[(state.index ?? state.routes.length - 1) - 1]?.params as { screen?: unknown } | undefined;
  return under?.screen === "draw";
}
