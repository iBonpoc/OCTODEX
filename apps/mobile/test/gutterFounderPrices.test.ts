/**
 * #4178 (decision Б; the founder 13.12): the founder's price list (18.05.2026, `docs/inputs/vgs-pricing-2026-05-18.md`) as the starting COST of a
 * new company's Gutters items. Each kind is checked against the list's own numbers written here again (price ÷ how many; the coil — $4.35 a
 * pound ÷ feet a pound), so a typo in the table is caught. Fractional cents — up (the cost is never understated). The client's price = the
 * cost (markup 0 until #2437).
 */
import { readFileSync } from "node:fs";
import { catalogCost } from "@octo/estimating-engine";
import { describe, expect, it } from "vitest";
import { STANDARD_TAX_BPS } from "../src/features/purchaseTax";
import { founderCostCents, FOUNDER_COSTS } from "../src/modules/gutters/founderPrices";
import { materialRows, missingItems, partName } from "../src/modules/gutters/prices";
import { tFor } from "../src/i18n/translate";

const up = (dollars: number, per = 1) => Math.ceil(Math.round(dollars * 100 * 1e6) / 1e6 / per - 1e-9);
const al = { material: "aluminum", finish: "painted", color: "white" };

describe("#4178: the founder's costs — each kind against the price list", () => {
  it("С1 the gutter from the coil, a foot: $4.35/lb ÷ feet a pound by width × gauge", () => {
    expect(founderCostCents({ part: "gutter", profile: "k", size: "5", gauge: ".027", ...al }, "ft")).toBe(up(4.35, 2.6)); // 1.6731 → $1.68
    expect(founderCostCents({ part: "gutter", profile: "k", size: "5", gauge: ".032", ...al }, "ft")).toBe(up(4.35, 2.2)); // $1.98
    expect(founderCostCents({ part: "gutter", profile: "k", size: "6", gauge: ".027", ...al }, "ft")).toBe(up(4.35, 2.0)); // 2.175 → $2.18
    expect(founderCostCents({ part: "gutter", profile: "k", size: "6", gauge: ".032", ...al }, "ft")).toBe(up(4.35, 1.7)); // $2.56
    expect([168, 198, 218, 256]).toEqual([up(4.35, 2.6), up(4.35, 2.2), up(4.35, 2.0), up(4.35, 1.7)]);
  });
  it("С2 the downspout, a foot: a 10 ft piece ÷ 10", () => {
    expect(founderCostCents({ part: "downspout", shape: "rect", size: "2x3", dsStyle: "plain", gauge: ".027", ...al }, "ft")).toBe(up(34.43, 10));
    expect(founderCostCents({ part: "downspout", shape: "rect", size: "2x3", dsStyle: "corrugated", ...al }, "ft")).toBe(up(27.61, 10));
    expect(founderCostCents({ part: "downspout", shape: "rect", size: "3x4", dsStyle: "plain", ...al }, "ft")).toBe(up(57.75, 10));
    expect(founderCostCents({ part: "downspout", shape: "rect", size: "3x4", dsStyle: "corrugated", ...al }, "ft")).toBe(up(49.5, 10));
    expect(founderCostCents({ part: "downspout", shape: "round", size: "3", dsStyle: "corrugated", ...al }, "ft")).toBe(up(30.29, 10));
  });
  it("С3 elbows, offsets, straps — a piece", () => {
    expect(founderCostCents({ part: "elbow", shape: "rect", size: "2x3", style: "A", ...al }, "ea")).toBe(up(3.0));
    expect(founderCostCents({ part: "elbow", shape: "rect", size: "3x4", style: "B", ...al }, "ea")).toBe(up(6.93));
    expect(founderCostCents({ part: "elbow", shape: "round", size: "3", style: "A", ...al }, "ea")).toBe(up(3.62));
    expect(founderCostCents({ part: "offset", shape: "rect", size: "2x3", lengthIn: "2", ...al }, "ea")).toBe(up(5.25));
    expect(founderCostCents({ part: "offset", shape: "round", size: "3", lengthIn: "4", ...al }, "ea")).toBe(up(9.45));
    expect(founderCostCents({ part: "ds_strap", shape: "rect", size: "2x3", metal: "aluminum" }, "ea")).toBe(up(1.9));
  });
  it("С4 end caps, corners, outlets", () => {
    expect(founderCostCents({ part: "end_cap", profile: "k", size: "5", gauge: ".027", ...al }, "ea")).toBe(up(1.14));
    expect(founderCostCents({ part: "end_cap", profile: "k", size: "6", ...al }, "ea")).toBe(up(2.75));
    expect(founderCostCents({ part: "end_cap", profile: "half_round", size: "6", ...al }, "ea")).toBe(up(5.16));
    expect(founderCostCents({ part: "miter", profile: "k", size: "5", corner: "out", ...al }, "ea")).toBe(up(7.96));
    expect(founderCostCents({ part: "miter", profile: "k", size: "5", corner: "in", ...al }, "ea")).toBe(up(7.96));
    expect(founderCostCents({ part: "miter", profile: "k", size: "5", corner: "bay", ...al }, "ea")).toBe(up(6.18));
    expect(founderCostCents({ part: "miter", profile: "k", size: "6", corner: "out", ...al }, "ea")).toBe(up(20.37));
    expect(founderCostCents({ part: "miter", profile: "half_round", size: "6", corner: "bay", ...al }, "ea")).toBe(up(25.76));
    expect(founderCostCents({ part: "strip_miter", profile: "k", size: "5", ...al }, "ea")).toBe(up(4.58));
    expect(founderCostCents({ part: "strip_miter", profile: "k", size: "6", ...al }, "ea")).toBe(up(13.05));
    expect(founderCostCents({ part: "outlet", profile: "k", shape: "rect", size: "2x3", gutterSize: "5", ...al }, "ea")).toBe(up(2.12));
    expect(founderCostCents({ part: "outlet", profile: "k", shape: "rect", size: "3x4", gutterSize: "6", ...al }, "ea")).toBe(up(3.3));
    expect(founderCostCents({ part: "outlet", profile: "half_round", shape: "round", size: "3", ...al }, "ea")).toBe(up(11.27));
  });
  it("С5 hangers (a box of 100), wedges, leader heads, a splash block", () => {
    expect(founderCostCents({ part: "hanger", hanger: "hidden", profile: "k", size: "5" }, "ea")).toBe(up(71, 100)); // the default = speed screw, no clip
    expect(founderCostCents({ part: "hanger", hanger: "hidden", profile: "k", size: "6" }, "ea")).toBe(up(104, 100));
    expect(founderCostCents({ part: "hanger", hanger: "hidden_noscrew", profile: "k", size: "5" }, "ea")).toBe(up(47.79, 100)); // 0.4779 → 48¢
    expect(founderCostCents({ part: "hanger", hanger: "hidden_hd", profile: "k", size: "6" }, "ea")).toBe(up(140.42, 100)); // 1.4042 → $1.41
    expect(founderCostCents({ part: "hanger", hanger: "tbar_strap", profile: "k", size: "5" }, "ea")).toBe(up(0.95));
    expect(founderCostCents({ part: "wedge", profile: "k", size: "6" }, "ea")).toBe(up(1.4));
    expect(founderCostCents({ part: "leader_head", shape: "rect", size: "3x4", head: "standard", ...al }, "ea")).toBe(up(44.1));
    expect(founderCostCents({ part: "splash_block", shape: "rect", size: "2x3" }, "ea")).toBe(up(27));
  });
  it("С6 a guard, a foot (a 100 ft box); rivets and screws (a bag of 100); sealant, paint", () => {
    expect(founderCostCents({ part: "guard_run", guard: "micromesh", profile: "k", size: "5" }, "ft")).toBe(up(363.44, 100));
    expect(founderCostCents({ part: "guard_run", guard: "micromesh", profile: "k", size: "6" }, "ft")).toBe(up(395.3, 100));
    expect(founderCostCents({ part: "rivet", rivet: "42", material: "aluminum", finish: "painted" }, "ea")).toBe(up(7.5, 100)); // 7.5¢ → 8¢
    expect(founderCostCents({ part: "screw", screw: "8x0.5" }, "ea")).toBe(up(7, 100));
    expect(founderCostCents({ part: "screw", screw: "10x1.5" }, "ea")).toBe(up(33, 100));
    expect(founderCostCents({ part: "sealant", color: "white" }, "ea")).toBe(up(11));
    expect(founderCostCents({ part: "touch_up_paint", color: "white" }, "ea")).toBe(up(13.54));
  });
  it("#5483: one price of the foot for any style of the size — Fascia, Box, Half Round as K-Style (red before)", () => {
    for (const profile of ["k", "fascia", "box", "half_round"]) {
      expect([".027", ".032"].map((gauge) => founderCostCents({ part: "gutter", profile, size: "5", gauge, ...al }, "ft"))).toEqual([168, 198]);
      expect([".027", ".032"].map((gauge) => founderCostCents({ part: "gutter", profile, size: "6", gauge, ...al }, "ft"))).toEqual([218, 256]);
    }
  });
  it("С7 not in the list: no cost (the sample stays) — copper, a size the list has no coil for, the wrong unit", () => {
    expect(founderCostCents({ part: "gutter", profile: "k", size: "5", material: "copper", gauge: "16oz" }, "ft")).toBeUndefined();
    expect(founderCostCents({ part: "gutter", profile: "fascia", size: "7", material: "aluminum", gauge: ".027" }, "ft")).toBeUndefined();
    expect(founderCostCents({ part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027" }, "ea")).toBeUndefined();
    expect(founderCostCents({ part: "extension", shape: "rect", size: "2x3" }, "ea")).toBeUndefined();
  });
  it("С8 every row costs whole cents > 0", () => {
    for (const r of FOUNDER_COSTS) expect(founderCostCents(r.match, r.unit)! > 0).toBe(true);
  });
});

describe("#5482: the table against the price list itself", () => {
  const list = readFileSync(new URL("../../../docs/inputs/vgs-pricing-2026-05-18.md", import.meta.url), "utf8");
  const sums = new Set([...list.matchAll(/\d+\. ?\d{1,2}(?!\d)/g)].map((m) => Math.round(Number(m[0].replace(" ", "")) * 100)));
  it("every row's sum is a sum of the list", () => {
    expect(FOUNDER_COSTS.filter((r) => !sums.has(r.listCents)).map((r) => [r.match, r.listCents])).toEqual([]);
  });
  it("what we pay for it is the list's price and the tax on top, once: the outlet 2×3 — $2.12 → $2.34", () => {
    const cost = founderCostCents({ part: "outlet", shape: "rect", size: "2x3" }, "ea")!;
    expect([cost, catalogCost(cost, STANDARD_TAX_BPS)]).toEqual([212, 234]);
  });
});

describe("#4178: «Создать позиции сразу» — the founder's cost, markup 0, not a sample", () => {
  const en = tFor("en");
  const made = missingItems("co-4178", materialRows(undefined), [], (p) => partName(en, p));
  it("С9 the default gutter: $1.68/ft + the supplier's tax 10.25 % (#5482) = $1.85 to the client (no markup yet), not a sample", () => {
    const g = made.find((x) => x.attributes?.part === "gutter")!;
    expect(g).toMatchObject({ unit: "ft", costCents: 168, priceCents: 185, vendorTaxBps: 1025, markupBps: 0, placeholder: false });
  });
  it("С10 an item the list has no row for keeps the sample price, marked as one", () => {
    const ext = made.find((x) => x.attributes?.part === "extension");
    if (ext) expect(ext.placeholder).toBe(true);
  });
});
