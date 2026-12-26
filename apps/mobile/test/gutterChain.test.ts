/**
 * #495 а PR-2 (founder 09.11 / 14.11 «вид — … цепь»; 17.12 #4583 «А»; spec 33-gutters-canvas П49 С3–С6): a rain chain in a downspout's
 * place. The drawing keeps it as a downspout with `chain: true` (the pipe stored under it); the engine gets it as a chain — Rain Chain
 * by the foot and its adapter for the gutter, no pipe, elbows or bottom.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { addDownspout, addRun, outletPatch, setDsAttrs } from "../src/modules/gutters/canvas/edit";
import { partWindowFor } from "../src/modules/gutters/draw/partWindow";
import { stripPhotoOf } from "../src/modules/gutters/photoStripRule";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { changeDs, dsKindOfDs, type DsAttrs } from "../src/modules/gutters/canvas/attrs";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";
import { dsMarkKind, dsMarkPath } from "../src/modules/gutters/canvas/dsMark";
import { likeElement } from "../src/modules/gutters/canvas/toolDefaults";
import { choicesFor } from "../src/modules/gutters/settings";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { houseCards } from "../src/modules/gutters/view/houseRows";
import { shopModel } from "../src/modules/gutters/view/shop/model";
import { dsStock } from "../src/modules/gutters/view/shop/lower";
import { pdfSpecRows } from "../src/modules/gutters/view/pdfSpec";
import { sameDownspouts } from "../src/modules/gutters/canvas/same";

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
  it("«Только снять» on a chain: nothing to put up — no chain line, only the work of taking it down (#4622)", () => {
    const m = toMeasurement(chainOf({ install: false }));
    expect(m.chains).toEqual([expect.objectContaining({ install: false })]);
    const parts = computeGutterParts(m).parts;
    expect(parts.some((p) => p.key.startsWith("rainchain"))).toBe(false);
    expect(parts.filter((p) => p.attrs.work === "system_removal").length).toBe(1);
    expect(toMeasurement(chainOf({ tearOff: true })).chains).toEqual([expect.objectContaining({ tearOff: true })]);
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
    const card = houseCards(t as never, ((b: string, n: number) => `${b}:${n}`) as never, spec, "ftIn" as never).find((c) => c.key === "chains")!;
    expect(card.title).toBe("Rain Chain");
    expect(card.facts).toHaveLength(1);
  });
  // code-review (17.12) №1: the crew's work drawings read the drawing themselves — a chain was a pipe «DS1» with elbows there
  it("the work drawings: a chain is «DS1» with no size, elbows or offsets, its drop the chain's length; not in the pipes' stock", () => {
    const m = shopModel(chainOf({ elbows: [{ style: "A", qty: 3 }] }), 10);
    expect(m.ds).toHaveLength(1);
    expect(m.ds[0]).toMatchObject({ tag: "DS1", chain: true, size: "", elbows: [], offsets: [], dropIn: 240 });
    expect(dsStock((k: string) => k, m.ds)).toBe("");
  });
  it("the drawing's PDF spec: a «Rain Chain» row — how many and how long", () => {
    const d = chainOf();
    const t = (key: string) => (key === "mod.gutters.attr.kind.chain" ? "Rain\nChain" : key);
    const rows = pdfSpecRows(t as never, measureSpec(d, parts(d).parts));
    expect(rows.some((r) => r.group === "ds" && r.title === "Rain Chain")).toBe(true);
  });
  // code-review №3: «сделать одинаковыми» must not rewrite the pipe stored under a chain (С6)
  it("«Сделать одинаковыми» leaves a chain and the pipe under it", () => {
    const d = withDs({ ...pipe, size: "2x3" }, chainOf(), "d2", [200, 0]);
    const out = sameDownspouts(d, "rect:plain:2x3");
    expect(out.downspouts.find((x) => x.id === "d1")).toMatchObject({ chain: true, size: "3x4" });
  });
  // code-review №4: a broken storey (an old or imported record) — the gutter's, as a pipe's (`dsStoryOf`); never 0 or 2.5 storeys of chain
  it("a broken own storey (0, 2.5) is the gutter's", () => {
    expect(toMeasurement(chainOf({ story: 0 })).chains![0]!.story).toBe(2);
    expect(toMeasurement(chainOf({ story: 2.5 })).chains![0]!.story).toBe(2);
  });
});

// долги #4607: what #4607 left (its «Не взято»)
describe("rain chain — the window's title and «оставить outlet» (долги #4607)", () => {
  it("the window of a chain is «Rain Chain DN» by the downspouts' count, a pipe's stays «Downspout DN»", () => {
    expect(partWindowFor("ds", "part", { n: 2, chain: true })!.title).toEqual({ key: "mod.gutters.chain.win", n: 2 });
    expect(partWindowFor("ds", "part", { n: 2 })!.title).toEqual({ key: "mod.gutters.win.ds", n: 2 });
    // an outlet only keeps its own («Outlet ON») even if a chain mark were left on it
    expect(partWindowFor("ds", "part", { n: 1, outlet: true, chain: true })!.title.key).toBe("mod.gutters.outlet.win");
  });
  it("«Убрать downspout, оставить outlet» on a chain: an outlet only, no chain; the pipe under it stays", () => {
    const d = chainOf();
    const out = setDsAttrs(d, "d1", outletPatch(d.downspouts[0]!));
    const x = out.downspouts[0]!;
    expect(x.outletOnly).toBe(true);
    expect(x.chain).toBeUndefined();
    expect(x.size).toBe("3x4");
    expect(toMeasurement(out).chains).toBeUndefined();
  });
  it("on a pipe and back on an outlet the patch is as before (#4160): no `chain` in it", () => {
    expect(outletPatch({})).toEqual({ outletOnly: true });
    expect(outletPatch({ outletOnly: true })).toEqual({ outletOnly: undefined });
  });
  it("an outlet picked as a chain is a chain, no more an outlet (С3: the tiles' patch)", () => {
    const o = setDsAttrs(withDs(pipe), "d1", { outletOnly: true });
    const c = setDsAttrs(o, "d1", { chain: true, outletOnly: undefined, splashGuard: undefined });
    expect(c.downspouts[0]).toMatchObject({ chain: true });
    expect(c.downspouts[0]!.outletOnly).toBeUndefined();
    expect(toMeasurement(c).chains).toHaveLength(1);
  });
});

// #4628 (хвост #1080): a measurement's photo with its file in the cloud says so to the strip
describe("stripPhotoOf (#4628)", () => {
  const at = "2026-12-17T12:00:00Z";
  it("the row's word goes to the strip as it is: in the cloud — true", () => {
    expect(stripPhotoOf({ id: "f1", kind: "photo", at, storageKey: "c/f1.jpg", inCloud: true })).toEqual({ id: "f1", kind: "before", uri: undefined, inCloud: true });
  });
  it("the row came, the file not yet — false (never asked), even with no `storageKey` (CHECKS §9 №181)", () => {
    expect(stripPhotoOf({ id: "f2", kind: "photo", at, inCloud: false })).toEqual({ id: "f2", kind: "before", uri: undefined, inCloud: false });
  });
  it("not known (an older cache, the demo, this phone's own photo) — no word: asked as before; `storageKey` alone says nothing", () => {
    expect(stripPhotoOf({ id: "f3", kind: "photo", at, uri: "blob:x" })).toEqual({ id: "f3", kind: "before", uri: "blob:x" });
    expect(stripPhotoOf({ id: "f4", kind: "photo", at, storageKey: "c/f4.jpg" })).not.toHaveProperty("inCloud");
  });
  it("a refused one keeps its mark", () => {
    const upload = { failed: "refused" as const, at: "2026-12-17T12:00:00Z" };
    expect(stripPhotoOf({ id: "f3", kind: "photo", at: upload.at, upload })).toMatchObject({ upload });
  });
});
