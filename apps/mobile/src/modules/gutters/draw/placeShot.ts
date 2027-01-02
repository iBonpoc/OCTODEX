/** «Обвести по фото» (#3557, founder 25.12): the picture straight onto the canvas, whole and not stretched; its scale — by the ruler drawn over it (canvas/planSide.ts) */
import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import type { GuardedUndo } from "@/data/undo";
import { shotSheet } from "../canvas/planCorners";
import { waitingPlan } from "../canvas/planSide";
import type { DrawnRun } from "../geometry";
import type { ModuleStore } from "../../registry";
import { putPlan, type FreshDrawing } from "./planBegin";

export interface ShotTo {
  measurementId: string;
  fresh?: FreshDrawing;
  /** the lines drawn by then: they stay, the picture is fitted to them */
  lines: () => readonly DrawnRun[];
  /** `planSide.wholeScreen` of the picture it was cut from */
  screen?: number;
  /** another picture lay there: gone with this one's coming — the way back */
  onReplaced?: (undo: GuardedUndo) => void;
}

/** false — the picture does not open or could not be put; nothing is left behind */
export async function placeShot(store: () => ModuleStore, uri: string, x: ShotTo): Promise<boolean> {
  const aspect = await new Promise<number>((done) => Image.getSize(uri, (w, h) => done(w > 0 && h > 0 ? w / h : 0), () => done(0)));
  const sheet = shotSheet(aspect);
  return !!sheet && putPlan(store(), { measurementId: x.measurementId, uri, at: new Date().toISOString(), fresh: x.fresh, onReplaced: x.onReplaced, underlay: waitingPlan(Crypto.randomUUID(), sheet, x.lines(), x.screen) });
}
