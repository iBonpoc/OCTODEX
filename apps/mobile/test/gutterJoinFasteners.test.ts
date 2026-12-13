/**
 * #4334 (the founder 13.12, #4328; spec 33 П23.19): the company's joints — «Стыки downspout и gutter: саморезы (по умолчанию) / заклёпки»,
 * the screws in the stock's colour, 20 a downspout, and the joints' fasteners in the client's estimate (default yes).
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { demoDrawing } from "../src/modules/gutters/demo";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { readRules, readUse, toRulesOverride } from "../src/modules/gutters/settings";

const partsOf = (settings: unknown) => computeGutterParts(toMeasurement(demoDrawing(), { method: readRules(settings).corner }), toRulesOverride(settings)).parts;

describe("#4334: the company's joints", () => {
  it("С5 ДАНО компания без настроек; ТОГДА саморезы, 20 на downspout, в смете", () => {
    expect(readUse({})).toMatchObject({ dsJoin: "screw", dsScrewsPerDs: 20, joinInEstimate: true });
    const screws = partsOf({}).filter((p) => p.attrs.part === "screw" && p.attrs.screw === "8x0.5");
    expect(screws.length).toBeGreaterThan(0);
    expect(screws.every((p) => p.use === "both" && p.attrs.color)).toBe(true);
    expect(partsOf({}).some((p) => p.attrs.part === "rivet")).toBe(false);
  });
  it("С6 ДАНО «заклёпки»; ТОГДА заклёпки в цвет, строки сметы; саморезов стыков нет", () => {
    const ps = partsOf({ use: { dsJoin: "rivet" } });
    expect(ps.filter((p) => p.attrs.part === "rivet").every((p) => p.use === "both")).toBe(true);
    expect(toRulesOverride({ use: { dsJoin: "rivet" } }).dsScrewsPerDs).toBe(0);
  });
  it("С7 ДАНО «в смете» выключено; ТОГДА крепёж стыков только в заказ", () => {
    const ps = partsOf({ use: { joinInEstimate: false } });
    expect(ps.filter((p) => (p.attrs.part === "screw" && p.attrs.screw === "8x0.5") || p.attrs.part === "rivet").every((p) => p.use === "purchase")).toBe(true);
  });
});
