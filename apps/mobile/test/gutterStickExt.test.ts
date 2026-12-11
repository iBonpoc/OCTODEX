/**
 * #4190 (spec 33-gutters-consumption §2.16): an extension's length is bought as pipe — the downspout sticks of the supplier's «Order
 * materials» (en) and «Состав замера» say «incl. 4 ft for extension», or the pipe's feet and its sticks would not agree. The estimate is
 * not changed (the engine's own tests).
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { addDownspout, addRun } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { extInOf, partGroups } from "../src/modules/gutters/view/spec";
import { orderRows } from "../src/modules/gutters/view/shop/schedules";
import { shopModel } from "../src/modules/gutters/view/shop/model";
import { tFor } from "../src/i18n/translate";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ctxOf } from "./gutterShopFixture";

const drawing = (bottom: Drawing["downspouts"][number]["bottom"]): Drawing =>
  addDownspout(addRun({ runs: [], downspouts: [] }, "r1", [0, 0], [240, 0], DEFAULT_RUN_ATTRS), "d1", [120, 0], 36, { ...DEFAULT_DS_ATTRS, bottom });
const stickOf = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts.find((p) => p.key.startsWith("dsstick."))!;

describe("unit:gutterStickExt — the sticks say the extension's pipe", () => {
  it("С6: the supplier's order (en): «10' sticks · incl. 4 ft for extension»; with no length — as before", () => {
    const row = (d: Drawing) => orderRows(ctxOf(d), shopModel(d)).find((r) => /stick/.test(r.basis))!;
    expect(row(drawing({ kind: "extension", lengthIn: 48 })).basis).toBe("10' sticks · incl. 4 ft for extension");
    expect(row(drawing({ kind: "extension" })).basis).toBe("10' sticks");
    expect(row(drawing({ kind: "extension", lengthIn: 54 })).basis).toBe("10' sticks · incl. 4.5 ft for extension");
  });
  it("С6: «Состав замера» says it on the downspout's row, beside its sticks", () => {
    const parts = computeGutterParts(toMeasurement(drawing({ kind: "extension", lengthIn: 48 }))).parts;
    const ds = partGroups(tFor("ru"), parts).find((g) => g.key === "ds")!;
    expect(ds.rows.some((r) => r.props.includes("в т.ч. 4 ft под extension"))).toBe(true);
    const none = partGroups(tFor("ru"), computeGutterParts(toMeasurement(drawing({ kind: "extension" }))).parts).find((g) => g.key === "ds")!;
    expect(none.rows.some((r) => r.props.some((x) => /extension/.test(x) && /в т\.ч\./.test(x)))).toBe(false);
  });
  it("the inches come from the engine's reason only", () => {
    expect(extInOf(stickOf(drawing({ kind: "extension", lengthIn: 48 })))).toBe(48);
    expect(extInOf(stickOf(drawing({ kind: "splash_block" })))).toBe(0);
  });
  it("three languages", () => {
    for (const d of [ru, en, es] as Record<string, string>[]) expect(d["mod.gutters.shop.b.stickExt"]).toMatch(/\{ft\} ft .*extension/);
  });
});
