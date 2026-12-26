/**
 * #4334 (the founder 13.12, #4328: «саморезы вместо заклёпок, да. Окрашенные заклёпки и окрашенные саморезы — разные позиции. Обычно
 * саморезы; профессионалы — заклёпками, это дороже»; «~20 саморезов на установку одного downspout»; spec 33 П23.19): the rules
 * gutterJoin, joinColored, dsScrewsPerDs, joinInEstimate. The engine's defaults count as before.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, RULES_BEFORE_17, type MeasuredDownspout, type MeasuredRun } from "../src/gutterParts.js";

const run = (r: Partial<MeasuredRun> = {}): MeasuredRun => ({ id: "1", lengthIn: 480, profile: "k", size: "5", material: "alu_027", color: "white", story: 1, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", ...r });
const ds = (d: Partial<MeasuredDownspout> = {}): MeasuredDownspout => ({ id: "d0", runId: "1", shape: "rect", size: "2x3", material: "alu", color: "brown", bottom: { kind: "extension" }, elbows: [{ style: "A", qty: 3 }], ...d } as MeasuredDownspout);
const parts = (over?: Parameters<typeof computeGutterParts>[1]) => computeGutterParts({ runs: [run()], corners: [], downspouts: [ds()] }, over).parts;
const ON = { dsJoin: "screw" as const, gutterJoin: "screw" as const, joinColored: true, dsScrewsPerDs: 20, joinInEstimate: true };

describe("#4334: the joints' fasteners", () => {
  it("С1 ДАНО умолчание движка; КОГДА считаем; ТОГДА как раньше — заклёпки, только в заказ, без саморезов #8 стыков", () => {
    const ps = parts();
    expect(ps.some((p) => p.attrs.part === "rivet")).toBe(true);
    expect(ps.filter((p) => p.attrs.part === "rivet").every((p) => p.use === "purchase")).toBe(true);
  });
  it("С2 ДАНО саморезы, цвет, 20 на downspout, в смете; КОГДА считаем; ТОГДА downspout — по 2 на соединение, саморезы в его цвет, gutter — саморезы в свой цвет, оба строки сметы; заклёпок нет", () => {
    const ps = parts(ON);
    expect(ps.some((p) => p.attrs.part === "rivet")).toBe(false);
    const brown = ps.find((p) => p.attrs.part === "screw" && p.attrs.color === "brown")!;
    const white = ps.find((p) => p.attrs.part === "screw" && p.attrs.color === "white")!;
    expect([brown.qty, brown.use, brown.attrs.screw, brown.attrs.finish]).toEqual(["12", "both", "8x0.5", "painted"]); // #5445: 3 elbows + the extension + 2 straps, 2 each; the old «20 a downspout» is not read
    expect([white.use, Number(white.qty) > 0]).toEqual(["both", true]);
    expect(brown.key).not.toBe(white.key);
  });
  it("С3 ДАНО заклёпки и в смете; КОГДА считаем; ТОГДА заклёпки в цвет — строки сметы", () => {
    const ps = parts({ joinInEstimate: true });
    const r = ps.filter((p) => p.attrs.part === "rivet");
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((p) => p.use === "both")).toBe(true);
  });
  it("С4 ДАНО саморезы без числа на downspout (0); КОГДА считаем; ТОГДА downspout — по стыкам, как раньше", () => {
    const by = parts({ ...ON, dsScrewsPerDs: 0 }).find((p) => p.attrs.part === "screw" && p.attrs.color === "brown")!;
    expect(by.why?.rule ?? by.why).toBeDefined();
    expect(by.qty).toBe("12");
    // a document of version 16 keeps the 20
    expect(parts({ ...ON, ...RULES_BEFORE_17 }).find((p) => p.attrs.part === "screw" && p.attrs.color === "brown")!.qty).toBe("20");
  });
});
