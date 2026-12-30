/** #5521: the house of the approved mock-up — 13 gutters (a guard, one to replace, two storeys, a bay), 9 downspouts and an outlet, two of them by one corner; feet, y — north. */
import type { Drawing, DrawnDownspout, DrawnRun } from "../../src/modules/gutters/geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../../src/modules/gutters/canvas/model";

const run = (id: string, a: [number, number], b: [number, number], story = 1, more: object = {}): DrawnRun => ({ id, a: [a[0] * 12, a[1] * 12], b: [b[0] * 12, b[1] * 12], attrs: { ...DEFAULT_RUN_ATTRS, story, ...more } } as DrawnRun);
const ds = (id: string, runId: string, ft: number, bottom: object = { kind: "none" }, more: object = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, dsStyle: "plain", id, runId, atIn: ft * 12, bottom, ...more } as DrawnDownspout);
export const SIGNS_HOUSE: Drawing = {
  runs: [
    run("f1", [0, 0], [26, 0]), run("j3", [26, 0], [26, -3]), run("f2", [26, -3], [48, -3], 1, { guardsIn: 22 * 12 }), run("e1", [48, -3], [48, 20]), run("ch", [48, 20], [42, 26]), run("b1", [42, 26], [30, 26]), run("w1", [30, 26], [30, 38]), run("b2", [30, 38], [0, 38]),
    run("u1", [4, 8], [24, 8], 2), run("u2", [24, 8], [24, 30], 2), run("u3", [24, 30], [4, 30], 2),
    run("g1", [58, -3], [72, -3], 1, { guardsIn: 14 * 12 }), run("g2", [72, 19], [58, 19], 1, { tearOff: true }),
  ],
  downspouts: [
    ds("d1", "j3", 1.5), ds("d2", "f1", 2, { kind: "extension", lengthIn: 48 }), ds("d3", "f2", 19, { kind: "drain", pipe: "4" }), ds("d4", "b1", 10.6), ds("d5", "w1", 1.6), ds("d6", "b2", 28, { kind: "extension", lengthIn: 36 }),
    ds("d7", "u1", 2), ds("d8", "u3", 18), ds("d9", "g1", 12), ds("o1", "u2", 11, { kind: "none" }, { outletOnly: true }),
  ],
};
