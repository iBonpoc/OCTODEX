/**
 * #4335 (the founder 13.12: «хомуты отдельной строкой со своей ценой; шурупы тоже в смету отдельной строкой, клиент пусть видит»;
 * «стены по умолчанию — штукатурка: пластиковый дюбель + саморез»; spec 33 П23.18): what holds a downspout to the wall is in the
 * client's estimate — the straps, the screws and the anchors, each a line with its own price; the company may turn the screws off.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { demoDrawing } from "../src/modules/gutters/demo";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { readRules, toRulesOverride } from "../src/modules/gutters/settings";
import { laborRows, materialRows, missingItems } from "../src/modules/gutters/prices";
import { linesFromParts } from "../src/modules/gutters/estimate";

const name = (p: { attrs: Record<string, string>; key: string }) => p.key;
const stucco = () => { const d = demoDrawing(); return { ...d, downspouts: d.downspouts.map((x) => ({ ...x, wall: "stucco" })) }; };
const partsOf = (settings: unknown) => computeGutterParts(toMeasurement(stucco(), { method: readRules(settings).corner }), toRulesOverride(settings)).parts;
const estimate = (settings: unknown) => {
  const parts = partsOf(settings);
  const made = missingItems("c", [...materialRows(settings), ...laborRows()], [], name);
  return linesFromParts(parts, made, name, () => "x");
};

describe("#4335: the downspout's wall fasteners in the estimate", () => {
  it("С4 ДАНО труба 10′ на штукатурке, настройки по умолчанию; КОГДА смета; ТОГДА строки: 2 хомута, 2 шурупа, 2 пластиковых дюбеля (#5445: по одному на хомут)", () => {
    const lines = estimate({});
    const ps = partsOf({});
    expect(ps.find((p) => p.attrs.part === "ds_strap_made")).toMatchObject({ qty: "2", use: "estimate" }); // made of the coil: the client's, never the supplier's
    expect(ps.find((p) => p.attrs.part === "screw" && p.attrs.fastens === "ds")).toMatchObject({ qty: "2", use: "both" });
    expect(ps.find((p) => p.attrs.part === "anchor")).toMatchObject({ qty: "2", use: "both", attrs: { anchor: "plastic", fastens: "ds" } });
    // the client's estimate has a line for each, with its own catalog item (its price is the company's; #4178 gives the screw a cost)
    for (const k of ["screw.ds.10x15", "anchor.plastic.ds"]) {
      const l = lines.find((x) => x.name === k);
      expect(l, k).toBeDefined();
      expect(l!.catalogItemId, k).toBeTruthy();
    }
  });
  it("С5 ДАНО настройка «в смете» выключена; КОГДА смета; ТОГДА шурупов и дюбелей в смете нет — только в заказе", () => {
    const ps = partsOf({ use: { wallInEstimate: false } });
    // the wall's wood screws and anchors (the joints' #8 screws are #4334's own setting)
    expect(ps.filter((p) => (p.attrs.part === "screw" && p.attrs.screw === "10x1.5") || p.attrs.part === "anchor").every((p) => p.use === "purchase")).toBe(true);
    expect(ps.some((p) => p.attrs.fastens)).toBe(false);
  });
  it("С6 ДАНО новая труба без настроек компании; ТОГДА стена — штукатурка, дюбель — пластиковый", () => {
    expect(readRules({}).corner).toBeDefined();
    expect(toRulesOverride({}).anchor).toBe("plastic");
    expect(toRulesOverride({}).wallFastenersInEstimate).toBe(true);
  });
});
