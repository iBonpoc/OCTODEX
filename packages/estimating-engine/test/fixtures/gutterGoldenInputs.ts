/**
 * #4197 PR-2b (leader 11.12: «чертёж без splashGuard → parts идентичны версии 11»): the inputs whose parts were frozen by the engine of
 * version 11 (main c763974) into `gutterV11Parts.json`. Every kind of part the engine has, outlets only among them — none with the new
 * switch (`splashGuardOn`). Do not change these inputs: the frozen parts are theirs.
 */
import type { MeasuredDownspout, MeasuredRun, MeasurementInput } from "../../src/gutterParts.js";

const run = (o: Partial<MeasuredRun> & { id: string; lengthIn: number }): MeasuredRun => ({
  profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden",
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string; runId: string }): MeasuredDownspout => ({
  shape: "rect", size: "3x4", material: "alu", color: "white", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }], ...o,
});

export const GOLDEN: Record<string, MeasurementInput> = {
  rich: {
    runs: [
      run({ id: "s", lengthIn: 120, hanger: "spike" }),
      run({ id: "u", lengthIn: 96, hanger: "no_such_kit" }),
      run({ id: "a", lengthIn: 480, ends: [{ kind: "cap" }, { kind: "corner", cornerId: "c1" }], guardsIn: 240, guardType: "micromesh" }),
      run({ id: "b", lengthIn: 1300, ends: [{ kind: "corner", cornerId: "c1" }, { kind: "corner", cornerId: "c2" }], wedges: true }),
      run({ id: "c", lengthIn: 240, ends: [{ kind: "corner", cornerId: "c2" }, { kind: "cap" }], material: "copper", color: undefined, profile: "half_round" }),
    ],
    corners: [
      { id: "c1", kind: "out", method: "cut", profile: "k", size: "6", material: "alu_032", color: "white", story: 1 },
      { id: "c2", kind: "in", method: "strip", profile: "k", size: "6", material: "alu_032", color: "white", story: 1, splashGuard: true },
    ],
    downspouts: [
      ds({ id: "d1", runId: "a" }),
      ds({ id: "d2", runId: "b", wall: "stucco" }),
      ds({ id: "d3", runId: "b", shape: "round", size: "3", elbows: undefined, wall: "wood" }),
      ds({ id: "d4", runId: "c", shape: "round", size: "3", material: "copper", color: undefined, endOutlet: "end" }),
    ],
    wyes: [{ id: "y", dsIds: ["d1", "d2"] }],
    chains: [{ id: "ch", runId: "a", story: 1 }],
  },
  outlets: {
    runs: [
      run({ id: "up", lengthIn: 360, story: 2, size: "5" }),
      run({ id: "low", lengthIn: 480, story: 1, ends: [{ kind: "cap" }, { kind: "corner", cornerId: "k" }] }),
      run({ id: "side", lengthIn: 240, story: 1, ends: [{ kind: "corner", cornerId: "k" }, { kind: "cap" }] }),
      run({ id: "old", lengthIn: 200, story: 1, install: false }),
    ],
    corners: [{ id: "k", kind: "in", method: "prefab", profile: "k", size: "6", material: "alu_032", color: "white", story: 1, splashGuard: true }],
    downspouts: [
      ds({ id: "p1", runId: "up" }),
      ds({ id: "o1", runId: "up", outletOnly: true, outletScreen: true }),
      ds({ id: "o2", runId: "low", outletOnly: true, tearOff: true }),
      ds({ id: "o3", runId: "side", outletOnly: true, install: false }),
      ds({ id: "p2", runId: "low", bottom: { kind: "flex", lengthIn: 48 } }),
      ds({ id: "p3", runId: "old" }),
    ],
  },
};
