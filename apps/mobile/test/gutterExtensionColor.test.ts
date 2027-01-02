/**
 * #4164 (founder 10.12: «Даунспот, ну и переходники, соответственно, тоже должны быть такого же цвета, как и даунспот»): the extension
 * at the foot of a coloured downspout is the downspout's colour in the parts, the estimate and the supplier's order — as its elbows and
 * offsets already were (the engine's dsAttrs). The joint «чертёж → смета → заказ»:
 *   С1 the drawing gives the extension the downspout's colour; a downspout without one, a splash block — none;
 *   С2 the company's extension item without colour and finish («Создать позиции») prices every colour, the colour the line's variant;
 *      an item of another colour or one marked «mill» never does;
 *   С3 «Создать позиции» makes no second item for it;
 *   С4 «Обновить» on an estimate written before (its line's key without a colour): ONE line, the person's price kept; two colours — nothing
 *      guessed (no double count);
 *   С5 the parts version went up (9): the old drafts are told «расчёт изменился»;
 *   С6 the order takes the variant's code only (#2241, as an elbow's): no code of the colourless item.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, Estimate, Job } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { draftsForJob } from "../src/features/purchaseOrders";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { linesFromParts, resyncLines, type ModuleLine } from "../src/modules/gutters/estimate";
import { engineOlder } from "../src/modules/gutters/estimateLink";
import { toMeasurement, type Drawing, type DrawnDownspout } from "../src/modules/gutters/geometry";
import { findPriced, materialRows, missingItems, matchKey } from "../src/modules/gutters/prices";

const run = (id = "r1", y = 0) => ({ id, a: [0, y] as [number, number], b: [480, y] as [number, number], attrs: { ...DEFAULT_RUN_ATTRS } });
const ds = (extra: Partial<DrawnDownspout> = {}, id = "d1", runId = "r1"): DrawnDownspout =>
  ({ ...DEFAULT_DS_ATTRS, id, runId, atIn: 24, color: "brown", bottom: { kind: "extension" }, ...extra }) as DrawnDownspout;
const drawing = (dss: DrawnDownspout[], runs = [run()]) => ({ runs, downspouts: dss }) as unknown as Drawing;
const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;
const exts = (d: Drawing) => parts(d).filter((p) => p.attrs.part === "extension");
const ext = (d: Drawing) => exts(d)[0];
/** the company's extension item as «Создать позиции» makes it: no colour, no finish */
const extItem = (over: Partial<CatalogItem> = {}): CatalogItem =>
  ({ id: "ext", kind: "material", name: "Extension 2x3", unit: "ea", priceCents: 1200, attributes: { part: "extension", shape: "rect", size: "2x3" }, ...over }) as CatalogItem;
let n = 0;
const uid = () => `l${++n}`;
const lines = (ps: readonly PartQty[], catalog: CatalogItem[], v = "9") => linesFromParts(ps, catalog, (p) => p.key, uid, "rev", "m1", "2026-12-11T12:00:00.000Z", v);
const extLines = (ls: readonly ModuleLine[]) => ls.filter((l) => l.source?.key.includes("part=extension"));
/** a line as an estimate made before #4164 wrote it: the extension without colour */
const before = (catalog: CatalogItem[], dss: DrawnDownspout[]) => {
  const ps = parts(drawing(dss)).map((p) => (p.attrs.part === "extension" ? { ...p, attrs: (({ color: _c, ...a }) => a)(p.attrs) } : p));
  return lines(ps, catalog, "8");
};

describe("unit:gutterExtensionColor — the extension is the downspout's colour (#4164)", () => {
  it("С1: a coloured downspout's extension carries its colour, in its attributes and key", () => {
    expect(ext(drawing([ds()]))?.attrs.color).toBe("brown");
    expect(ext(drawing([ds()]))?.key).toMatch(/\.brown(\.nolen)?$/);
  });
  it("С1: a downspout without a colour — an extension without one; a splash block is concrete", () => {
    expect(ext(drawing([ds({ color: undefined, finish: "mill" })]))?.attrs.color).toBeUndefined();
    expect(ext(drawing([ds({ color: undefined, material: "copper" })]))?.attrs.color).toBeUndefined();
    const sb = parts(drawing([ds({ bottom: { kind: "splash_block" } })])).find((p) => p.attrs.part === "splash_block");
    expect(sb).toBeTruthy();
    expect(sb?.attrs.color).toBeUndefined();
  });

  it("С2: the item without colour and finish prices a brown extension; the colour is the line's variant", () => {
    const p = ext(drawing([ds()]))!;
    expect(findPriced([extItem()], p)).toEqual({ it: extItem(), variant: { attr: "color", value: "brown" } });
    const [l] = extLines(lines(parts(drawing([ds()])), [extItem()]));
    expect(l).toMatchObject({ unitPriceCents: 1200, catalogItemId: "ext" });
    expect(l!.source!.noPrice).toBeUndefined();
    expect(l!.source!.variant).toEqual({ attr: "color", value: "brown" });
  });
  it("С2, #5701: one price for every colour — the item without colour, else its own colour's, else another's", () => {
    const white = extItem({ id: "w", name: "Extension White", attributes: { part: "extension", shape: "rect", size: "2x3", color: "white" } });
    expect(findPriced([white], ext(drawing([ds()]))!)).toEqual({ it: white, variant: { attr: "color", value: "brown" } });
    expect(findPriced([white, extItem()], ext(drawing([ds()]))!).it?.id).toBe("ext");
    const brown = extItem({ id: "b", attributes: { part: "extension", shape: "rect", size: "2x3", color: "brown" } });
    expect(findPriced([white, brown], ext(drawing([ds()]))!)).toEqual({ it: brown });
    expect(findPriced([white, extItem(), brown], ext(drawing([ds()]))!).it?.id).toBe("ext");
  });
  it("С2: an item a person marked «mill» is never a coloured extension's; a «painted» one is", () => {
    const mill = extItem({ attributes: { part: "extension", shape: "rect", size: "2x3", finish: "mill" } });
    expect(findPriced([mill], ext(drawing([ds()]))!)).toEqual({});
    const painted = extItem({ attributes: { part: "extension", shape: "rect", size: "2x3", finish: "painted" } });
    expect(findPriced([painted], ext(drawing([ds()]))!).it?.id).toBe("ext");
  });
  it("С2: a downspout without colour keeps its old line (the same key and item, no variant)", () => {
    const p = ext(drawing([ds({ color: undefined, finish: "mill" })]))!;
    expect(matchKey(p)).toBe("ea|part=extension|shape=rect|size=2x3");
    expect(findPriced([extItem()], p)).toEqual({ it: extItem() });
  });

  it("С3: «Создать позиции» makes no second item when the colourless one is there; without it — one item, no colour, no «painted»", () => {
    const rows = [{ key: "x", part: ext(drawing([ds()]))! }];
    expect(missingItems("co", rows, [extItem()], (p) => p.key)).toEqual([]);
    const made = missingItems("co", rows, [], (p) => p.key);
    expect(made).toHaveLength(1);
    expect(made[0]!.attributes).toMatchObject({ part: "extension", shape: "rect", size: "2x3" });
    expect(made[0]!.attributes?.color).toBeUndefined();
    expect(made[0]!.attributes?.finish).toBeUndefined();
    // the price list's own extension row (the sample job) is the same item: same id
    const sample = materialRows(undefined).find((r) => r.part.attrs.part === "extension")!;
    expect(missingItems("co", [sample], [], (p) => p.key)[0]!.id).toBe(made[0]!.id);
  });

  it("С4: «Обновить» on an estimate written before: one extension line, the person's price kept, the new key and variant", () => {
    const old = before([extItem()], [ds()]).map((l) => (l.source?.key.includes("part=extension") ? { ...l, unitPriceCents: 1500 } : l));
    expect(extLines(old)).toHaveLength(1);
    const out = resyncLines(old, lines(parts(drawing([ds()])), [extItem()]), () => false, [extItem()]);
    const e = extLines(out);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ id: extLines(old)[0]!.id, unitPriceCents: 1500 });
    expect(e[0]!.source!.gone).toBeUndefined();
    expect(e[0]!.source!.key).toContain("color=brown");
    expect(e[0]!.source!.variant).toEqual({ attr: "color", value: "brown" });
    expect(e[0]!.source!.engineVersion).toBe("9");
  });
  it("С4: a line nobody changed takes the item's price; a copy of it stays the person's — no third line", () => {
    const old = before([extItem()], [ds()]);
    const ol = extLines(old)[0]!;
    const withCopy = [...old, { ...ol, id: "copy" }];
    const out = resyncLines(withCopy, lines(parts(drawing([ds()])), [extItem()]), () => false, [extItem()]);
    const e = extLines(out);
    expect(e.map((l) => l.id)).toEqual([ol.id, "copy"]);
    expect(e[0]!.unitPriceCents).toBe(1200);
  });
  it("С4: two colours — nothing guessed: a changed old line is kept «gone» (the check before sending stops it), the colours are new lines", () => {
    const dss = [ds({}, "d1", "r1"), ds({ color: "white" }, "d2", "r2"), ds({ color: "white" }, "d3", "r2")];
    const runs = [run("r1", 0), run("r2", 240)];
    const ps = parts(drawing(dss, runs));
    const oldPs = ps.map((p) => (p.attrs.part === "extension" ? { ...p, attrs: (({ color: _c, ...a }) => a)(p.attrs) } : p));
    const old = lines(oldPs, [extItem()], "8").map((l) => (l.source?.key.includes("part=extension") ? { ...l, quantity: "4" } : l));
    expect(extLines(old)).toHaveLength(1);
    const out = resyncLines(old, lines(ps, [extItem()]), () => false, [extItem()]);
    const e = extLines(out);
    const gone = e.filter((l) => l.source!.gone);
    expect(gone).toHaveLength(1);
    expect(gone[0]!.quantity).toBe("4");
    expect(e.filter((l) => !l.source!.gone).map((l) => [l.source!.variant?.value, l.quantity]).sort()).toEqual([["brown", "1"], ["white", "2"]]);
    // unchanged: the old line goes, the colours come — 3 extensions in all, never 6
    const plain = resyncLines(lines(oldPs, [extItem()], "8"), lines(ps, [extItem()]), () => false, [extItem()]);
    expect(extLines(plain).reduce((s, l) => s + Number(l.quantity), 0)).toBe(3);
  });
  it("С4: a «gone» line is never given a colour at a later update (review №1): two colours, then the brown one is taken off", () => {
    const runs = [run("r1", 0), run("r2", 240)];
    const two = [ds({}, "d1", "r1"), ds({ color: "white" }, "d2", "r2"), ds({ color: "white" }, "d3", "r2")];
    const oldPs = parts(drawing(two, runs)).map((p) => (p.attrs.part === "extension" ? { ...p, attrs: (({ color: _c, ...a }) => a)(p.attrs) } : p));
    const old = lines(oldPs, [extItem()], "8").map((l) => (l.source?.key.includes("part=extension") ? { ...l, quantity: "4" } : l));
    const first = resyncLines(old, lines(parts(drawing(two, runs)), [extItem()]), () => false, [extItem()]);
    const whiteOnly = [ds({ color: "white" }, "d2", "r2"), ds({ color: "white" }, "d3", "r2")];
    const second = extLines(resyncLines(first, lines(parts(drawing(whiteOnly, runs)), [extItem()]), () => false, [extItem()]));
    // the gone 4 stays gone (sending stops), the white line is 2 — never 4 + 2 without a mark
    expect(second.filter((l) => !l.source!.gone).map((l) => [l.source!.variant?.value, l.quantity])).toEqual([["white", "2"]]);
    expect(second.filter((l) => l.source!.gone).map((l) => l.quantity)).toEqual(["4"]);
  });
  it("С4: a mill and a white downspout of one size (review №2): a changed old line is not the mill line's — it goes «gone», and stays so", () => {
    const runs = [run("r1", 0), run("r2", 240)];
    const dss = [ds({ color: undefined, finish: "mill" }, "d1", "r1"), ds({ color: "white" }, "d2", "r2")];
    const ps = parts(drawing(dss, runs));
    const oldPs = ps.map((p) => (p.attrs.part === "extension" ? { ...p, attrs: (({ color: _c, ...a }) => a)(p.attrs) } : p));
    const old = lines(oldPs, [extItem()], "8").map((l) => (l.source?.key.includes("part=extension") ? { ...l, quantity: "3" } : l));
    expect(extLines(old).map((l) => l.quantity)).toEqual(["3"]);
    const out = extLines(resyncLines(old, lines(ps, [extItem()]), () => false, [extItem()]));
    expect(out.filter((l) => l.source!.gone).map((l) => l.quantity)).toEqual(["3"]);
    expect(out.filter((l) => !l.source!.gone).map((l) => [l.source!.variant?.value ?? "mill", l.quantity]).sort()).toEqual([["mill", "1"], ["white", "1"]]);
    // the white downspout taken off later: the gone line still never joins the mill one (3 + 1)
    const again = extLines(resyncLines(resyncLines(old, lines(ps, [extItem()]), () => false, [extItem()]), lines(parts(drawing([dss[0]!], runs)), [extItem()]), () => false, [extItem()]));
    expect(again.filter((l) => !l.source!.gone).map((l) => l.quantity)).toEqual(["1"]);
    expect(again.filter((l) => l.source!.gone).map((l) => l.quantity)).toEqual(["3"]);
    // unchanged by hand: the mill line keeps the old line's id, no mark
    const plain = extLines(resyncLines(lines(oldPs, [extItem()], "8"), lines(ps, [extItem()]), () => false, [extItem()]));
    expect(plain.some((l) => l.source!.gone)).toBe(false);
    expect(plain.reduce((s, l) => s + Number(l.quantity), 0)).toBe(2);
  });
  it("С4: a person's own line on the extension item holds every colour back, as before", () => {
    const own = { id: "own", name: "My extension", group: "material", quantity: "1", unit: "ea", unitPriceCents: 900, catalogItemId: "ext" } as ModuleLine;
    const old = [own, ...before([extItem()], [ds()]).filter((l) => !l.source?.key.includes("part=extension"))];
    const out = resyncLines(old, lines(parts(drawing([ds()])), [extItem()]), () => false, [extItem()]);
    expect(out.filter((l) => l.catalogItemId === "ext").map((l) => l.id)).toEqual(["own"]);
  });

  it("С5: the drafts written by version 8 are older (told «расчёт изменился»)", () => {
    expect(engineOlder("8")).toBe(true);
    expect(engineOlder("12")).toBe(true); // 13 — #4191 a flex extension by the piece; 12 — #4197 splash guard under an outlet
    expect(engineOlder("13")).toBe(true); // 14 — #4704 defaults (corner rivets, no waste, strap anchors and coloured screws)
    expect(engineOlder("14")).toBe(true); // 15 — #5149
    expect(engineOlder("15")).toBe(true); // 16 — #5149 10 ft of downspout a storey
    expect(engineOlder("16")).toBe(true); // 17 — #5445, #5457 the drain's set, a strap of the coil, an extension as pipe
    expect(engineOlder("19")).toBe(false); // 11 — #4190 extension in the sticks; 10 — #4160 outlet only
  });

  it("С6: the order takes the variant: «Extension · brown», no code of the colourless item, the mark «code not set»", () => {
    const db = makeSeed();
    const item = extItem({ supplierId: "s1", supplierSku: "EXT-23" });
    const [l] = extLines(lines(parts(drawing([ds()])), [item]));
    const est = {
      ...(db.estimates[0] as Estimate), id: "eX", status: "approved",
      doc: { settings: { tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } } as never, options: [{ id: "o", name: "O", lines: [l] }] },
      approval: { optionId: "o", addonIds: [], signerName: "C", signature: "", at: "", channel: "on_site", totalCents: 0, depositCents: 0 },
    } as Estimate;
    const job = { ...(db.jobs[0] as Job), id: "jX", estimateId: "eX" };
    const g = draftsForJob({ ...db, catalog: [item], estimates: [est], jobs: [job], purchaseOrders: [] } as DB, "jX", [], true);
    const ol = g[0]!.lines[0]!;
    expect(ol.name).toBe("Extension 2x3 · brown");
    expect(ol.supplierSku).toBeUndefined();
    expect(ol.note).toBeTruthy();
  });
});
