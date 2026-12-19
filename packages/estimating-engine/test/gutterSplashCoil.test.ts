/**
 * #4305 (founder 13.12: «splash guard делаем из катушки — 2,5 фута на штуку; кто-то покупает готовый»): `splashCoilIn` — every splash
 * guard adds its stock to the coil of the gutter it stands on, in the supplier's purchase only. The engine's default is 0 (bought):
 * nothing changes. The client's estimate parts are the same at 0 and 30.
 */
import { describe, it, expect } from "vitest";
import { computeGutterParts, resolveGutterRules, type MeasuredRun, type MeasuredDownspout, type MeasurementInput, type PartQty } from "../src/gutterParts.js";

const run = (o: Partial<MeasuredRun> & { id: string; lengthIn: number }): MeasuredRun => ({
  profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden",
  ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...o,
});
const ds = (o: Partial<MeasuredDownspout> & { id: string; runId: string }): MeasuredDownspout => ({
  shape: "rect", size: "3x4", material: "alu", color: "white", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }], ...o,
});
/** an inside corner with its splash guard (prefab: no corner allowance in the coil) */
const inside = (color2 = "white"): MeasurementInput => ({
  runs: [
    run({ id: "1", lengthIn: 240, ends: [{ kind: "cap" }, { kind: "corner", cornerId: "c" }] }),
    run({ id: "2", lengthIn: 240, color: color2, ends: [{ kind: "corner", cornerId: "c" }, { kind: "cap" }] }),
  ],
  corners: [{ id: "c", kind: "in", method: "prefab", profile: "k", size: "6", material: "alu_032", color: "white", story: 1, splashGuard: true }],
  downspouts: [ds({ id: "d", runId: "1" })],
});
const q = (parts: PartQty[], key: string) => parts.find((p) => p.key === key)?.qty;
const clientParts = (parts: PartQty[]) => parts.filter((p) => p.use !== "purchase").map((p) => [p.key, p.qty, p.unit, p.use]);

describe("#4305: a splash guard made of the coil", () => {
  it("С9 the engine's default is 0 — bought: the coil as before", () => {
    expect(resolveGutterRules().splashCoilIn).toBe(0);
    const { parts } = computeGutterParts(inside(), { wasteFt: 10 }); // #4704: the waste is 0 by default now; 10 ft keeps the numbers
    expect(q(parts, "coil.k.6.alu_032.white")).toBe("50"); // (480 + 120) / 12
    expect(parts.find((p) => p.key.startsWith("coil."))!.coilBreakdown!.splashIn).toBeUndefined();
  });
  it("С8 30″ each: the coil of the corner's stock gets 30″ (and says so in its breakdown)", () => {
    const { parts } = computeGutterParts(inside(), { splashCoilIn: 30, wasteFt: 10 }); // #4704: 10 ft of waste passed (0 by default now)
    expect(q(parts, "coil.k.6.alu_032.white")).toBe("53"); // (480 + 120 + 30) / 12 = 52.5 → 53
    expect(parts.find((p) => p.key === "coil.k.6.alu_032.white")!.coilBreakdown!.splashIn).toBe(30);
  });
  it("С7 the client's estimate is the same at 0 and 30 — the splash guard one piece; only the purchase coil changes", () => {
    const a = computeGutterParts(inside()).parts;
    const b = computeGutterParts(inside(), { splashCoilIn: 30 }).parts;
    expect(clientParts(b)).toEqual(clientParts(a));
    expect(q(b, "splashguard.k.6")).toBe("1");
    const diff = b.filter((p) => JSON.stringify(p) !== JSON.stringify(a.find((x) => x.key === p.key)));
    expect(diff.map((p) => p.key)).toEqual(["coil.k.6.alu_032.white"]);
  });
  it("sections: the splash guard's inches go into the sections' count too", () => {
    const base = computeGutterParts(inside(), { seamless: false, splashCoilIn: 0 }).parts;
    const made = computeGutterParts(inside(), { seamless: false, splashCoilIn: 120 }).parts;
    expect(Number(q(made, "section.k.6.alu_032.white"))).toBe(Number(q(base, "section.k.6.alu_032.white")) + 1);
  });
  it("a bad value (negative, over 10 ft) falls back to 0", () => {
    expect(resolveGutterRules({ splashCoilIn: -5 }).splashCoilIn).toBe(0);
    expect(resolveGutterRules({ splashCoilIn: 500 }).splashCoilIn).toBe(0);
  });
});
