/** #5173: the two houses of the approved pictures — a plain one (40 × 30, four downspouts) and a hard one (20 gutters, 10 downspouts) */
import type { DB } from "../src/data/types";
import { DEFAULT_DS_ATTRS, toElements } from "../src/modules/gutters/canvas/model";
import type { Drawing, P } from "../src/modules/gutters/geometry";

const A = { profile: "k", size: "5", material: "aluminum", gauge: ".027", color: "white", hanger: "hidden", mount: "fascia", story: 1, tearOff: true };
const ft = (p: number[]) => p.map((v) => v * 12) as P;
const ring = (pts: number[][]) => pts.map((p, i) => ({ id: `a${i}`, a: ft(p), b: ft(pts[(i + 1) % pts.length]!), attrs: { ...A } }));
const ds = (id: string, runId: string, at: number, bottom: object) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn: at * 12, tearOff: true, elbows: [{ style: "A", qty: 3 }], bottom });
const splash = { kind: "splash_block" }, drain = { kind: "drain" }, ext = { kind: "extension", lengthIn: 48 };

export const simple = (): Drawing => ({
  runs: ring([[0, 0], [40, 0], [40, 30], [0, 30]]),
  downspouts: [ds("d1", "a0", 2, splash), ds("d2", "a0", 38, splash), ds("d3", "a2", 2, ext), ds("d4", "a2", 38, ext)],
}) as unknown as Drawing;
export const complex = (): Drawing => ({
  runs: [
    ...ring([[0, 0], [30, 0], [30, 8], [52, 8], [52, 0], [86, 0], [86, 10], [104, 10], [104, 44], [92, 44], [92, 58], [70, 58], [70, 48], [50, 48], [50, 58], [26, 58], [26, 46], [0, 46]]),
    { id: "p1", a: ft([126, 14]), b: ft([126, 34]), attrs: { ...A } },
    { id: "p2", a: ft([48, 68]), b: ft([30, 68]), attrs: { ...A, install: false } },
  ],
  downspouts: [ds("d1", "a0", 2, drain), ds("d2", "a2", 11, drain), ds("d3", "a4", 32, drain), ds("d4", "a6", 16, drain), ds("d5", "a7", 32, splash), ds("d6", "a10", 11, splash), ds("d7", "a14", 12, splash), ds("d8", "a16", 24, splash), ds("d9", "a17", 23, splash), ds("d10", "p1", 18, splash)],
}) as unknown as Drawing;

/** the drawing on the job's address, the newest there */
export const withDrawing = (db: DB, d: Drawing, propertyId: string, id = "gm-crew"): DB => ({
  ...db,
  moduleData: { ...db.moduleData, gutters: { measurements: [{ id, label: null, status: "ready", propertyId, leadId: null, updatedAt: "2026-12-20T10:00:00Z" }], elements: toElements(d, id) } },
});
