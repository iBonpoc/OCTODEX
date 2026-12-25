/** «Чертёж по фото» on a drawing with no line (#3557, founder 25.12): the picture straight onto the canvas, whole and not stretched; its scale — by the first side traced (canvas/planSide.ts) */
import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { shotSheet } from "../canvas/planCorners";
import { waitingPlan } from "../canvas/planSide";
import type { ModuleStore } from "../../registry";
import { putPlan, type FreshDrawing } from "./planBegin";

/** false — the picture does not open or could not be put: nothing is left behind */
export async function placeShot(store: ModuleStore, x: { measurementId: string; uri: string; fresh?: FreshDrawing }): Promise<boolean> {
  const aspect = await new Promise<number>((done) => Image.getSize(x.uri, (w, h) => done(w > 0 && h > 0 ? w / h : 0), () => done(0)));
  const sheet = shotSheet(aspect);
  return !!sheet && putPlan(store, { ...x, at: new Date().toISOString(), underlay: waitingPlan(Crypto.randomUUID(), sheet) });
}
