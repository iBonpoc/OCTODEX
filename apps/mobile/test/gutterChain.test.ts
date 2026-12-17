/**
 * #495 а PR-2 (founder 09.11 / 14.11 «вид — … цепь»; 17.12 #4583 «А»; spec 33-gutters-canvas П49 С3–С6): a rain chain in a downspout's
 * place. The drawing keeps it as a downspout with `chain: true` (the pipe stored under it); the engine gets it as a chain — Rain Chain
 * by the foot and its adapter for the gutter, no pipe, elbows or bottom.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { addDownspout, addRun } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { changeDs, dsKindOfDs, type DsAttrs } from "../src/modules/gutters/canvas/attrs";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";
import { dsMarkKind, dsMarkPath } from "../src/modules/gutters/canvas/dsMark";
import { likeElement } from "../src/modules/gutters/canvas/toolDefaults";
import { choicesFor } from "../src/modules/gutters/settings";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { houseCards } from "../src/modules/gutters/view/houseRows";

const run2 = addRun({ runs: [], downspouts: [] }, "r1", [0, 0], [240, 0], { ...DEFAULT_RUN_ATTRS, story: 2 });
const pipe: DsAttrs = { ...DEFAULT_DS_ATTRS, size: "3x4", elbows: [{ style: "A", qty: 3 }], bottom: { kind: "extension" } };
const withDs = (attrs: DsAttrs, base: Drawing = run2, id = "d1", at: [number, number] = [120, 0]): Drawing => addDownspout(base, id, at, 36, attrs);
const chainOf = (extra: Partial<DsAttrs> = {}) => withDs({ ...pipe, chain: true, ...extra });
const parts = (d: Drawing) => computeGutterParts(toMeasurement(d));

describe("#495 а PR-2: a rain chain (П49)", () => {
  it("С4: a chain on a 2nd-storey gutter → Rain Chain 20 ft (2 storeys × 10′) and a Rain Chain Adapter for K-Style 5″; no pipe, no elbows, no bottom", () => {
    const d = chainOf();
    const m = toMeasurement(d);
    expect(m.downspouts).toEqual([]);
    expect(m.chains).toEqual([{ id: "d1", runId: "r1", story: 2 }]);
    const ps = parts(d).parts;
    expect(Number(ps.find((p) => p.attrs.part === "rain_chain")!.qty)).toBe(20);
    expect(ps.find((p) => p.attrs.part === "rain_chain_adapter")!.attrs).toMatchObject({ profile: "k", size: "5" });
    for (const part of ["downspout", "elbow", "extension", "ds_strap"]) expect(ps.some((p) => p.attrs.part === part)).toBe(false);
  });
  it("С3: its own length and its own storey go to the engine as the chain's", () => {
    expect(Number(parts(chainOf({ heightIn: 180 })).parts.find((p) => p.attrs.part === "rain_chain")!.qty)).toBe(15);
    expect(toMeasurement(chainOf({ story: 1 })).chains).toEqual([{ id: "d1", runId: "r1", story: 1 }]);
    expect(Number(parts(chainOf({ story: 1 })).parts.find((p) => p.attrs.part === "rain_chain")!.qty)).toBe(10);
  });
  it("С5: a gutter drained by a chain only is not «без водостока» — neither on the drawing's checks nor in the engine's advice", () => {
    const d = chainOf();
    expect(drawingChecks(d).some((h) => h.code === "no_ds")).toBe(false);
    expect(drawingChecks(run2).some((h) => h.code === "no_ds")).toBe(true);
    expect(parts(d).advice.some((a) => a.code === "run_without_downspout")).toBe(false);
  });
  it("С5: the pipe's checks skip a chain — no «нет длины низа» for the bottom stored under it, no «разные водостоки» next to a pipe", () => {
    const d = withDs({ ...pipe, bottom: { kind: "drain" }, chain: true });
    expect(drawingChecks(d).some((h) => h.code === "ds_bottom_no_len")).toBe(false);
    const two = withDs({ ...pipe }, chainOf(), "d2", [200, 0]);
    expect(drawingChecks(two).some((h) => h.code === "mixed_ds")).toBe(false);
  });
  it("С6: back to a pipe — the pipe it was (size, elbows, bottom), the estimate has no chain", () => {
    const ch = choicesFor({});
    const back = changeDs({ ...pipe, chain: true }, { shape: "rect", dsStyle: "plain", chain: undefined }, ch);
    expect(back.chain).toBeUndefined();
    expect(back).toMatchObject({ size: "3x4", elbows: [{ style: "A", qty: 3 }], bottom: { kind: "extension" } });
    const m = toMeasurement(withDs(back));
    expect(m.chains).toBeUndefined();
    expect(m.downspouts).toHaveLength(1);
  });
  it("«Новые — так же» never carries a chain: the next downspouts stay pipes", () => {
    const nd = likeElement(choicesFor({}), {}, { kind: "ds", attrs: { ...pipe, chain: true } });
    expect(nd.ds?.chain).toBeUndefined();
    expect(nd.ds?.size).toBe("3x4");
  });
  it("«Только снять» on a chain: nothing to put up — no chain line", () => {
    expect(toMeasurement(chainOf({ install: false })).chains).toBeUndefined();
  });
  it("its kind and its mark: «chain» (icon dsChain), an upright capsule whatever pipe is under it", () => {
    expect(dsKindOfDs({ ...pipe, chain: true })).toEqual({ key: "chain", icon: "dsChain" });
    expect(dsKindOfDs(pipe).key).toBe("rectPlain");
    expect(dsMarkKind("round", "corrugated", true)).toBe("chain");
    // r = 10: half width 7.8, the straight sides ±3.4 from the centre (11.2 − 7.8)
    expect(dsMarkPath("chain", 0, 0, 10)).toBe("M7.8 -3.4V3.4a7.8 7.8 0 0 1 -15.6 0V-3.4a7.8 7.8 0 0 1 15.6 0Z");
  });
  it("the review «Что на доме»: a chain is its own card (Rain Chain, its length and storey), never a pipe with elbows", () => {
    const d = withDs({ ...pipe }, chainOf(), "d2", [200, 0]);
    const spec = measureSpec(d, parts(d).parts);
    expect(spec.ds.map((x) => x.id)).toEqual(["d2"]);
    expect(spec.chains).toEqual([{ n: 1, id: "d1", story: 2, lengthIn: 240 }]);
    const t = (key: string, p?: Record<string, string | number>) => (key === "mod.gutters.attr.kind.chain" ? "Rain\nChain" : `${key}${p ? JSON.stringify(p) : ""}`);
    const card = houseCards(t as never, spec, "ftIn" as never).find((c) => c.key === "chains")!;
    expect(card.title).toBe("Rain Chain");
    expect(card.facts).toHaveLength(1);
  });
});
