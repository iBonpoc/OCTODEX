/**
 * #5457 (the founder 26.12: «нужно округлять в большую сторону… они не продают в инчах, они продают в футах»): the feet of an estimate's line and of the
 * supplier's order are whole, up, by the line's sum — the material and the work alike. The drawing keeps its inches; an estimate of an older version, what a
 * person typed and what was signed stay; the rounding alone never says «the drawing changed» and never orders more.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, GUTTER_PARTS_VERSION, type PartQty } from "@octo/estimating-engine";
import type { Estimate } from "../src/data/types";
import { needsOfJob } from "../src/features/purchaseOrders";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { linesFromParts, resyncLines, type ModuleLine } from "../src/modules/gutters/estimate";
import { engineChangedFor } from "../src/modules/gutters/estimateLink";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { matchKey, missingItems } from "../src/modules/gutters/prices";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { readRules, rulesOfVersion } from "../src/modules/gutters/settings";

type Run = [inches: number, attrs?: Record<string, unknown>];
const elementsOf = (...runs: Run[]) => runs.map(([len, a], i) => ({
  id: `r${i}`, measurementId: "m", kind: "run", geom: { a: [0, i * 300], b: [len, i * 300] },
  attrs: { profile: "k", size: "5", material: "aluminum", gauge: ".027", finish: "painted", color: "white", story: 1, mount: "fascia", hanger: "hidden", ...a },
})) as never[];
const partsOf = (els: never[], v: string) => computeGutterParts(toMeasurement(fromElements(els), { method: readRules({}).corner }), rulesOfVersion({}, v)).parts;
const name = (p: PartQty) => p.key;
const items = (parts: PartQty[]) => missingItems("co", parts.filter((p) => !/^(coil|section|dsstick)\./.test(p.key)).map((p) => ({ key: matchKey(p), part: p })), [], name).map((it) => ({ ...it, priceCents: 100, placeholder: false }));
let n = 0;
const linesOf = (els: never[], v: string, catalog = items(partsOf(els, v))) => linesFromParts(partsOf(els, v), catalog, name, () => `l${++n}`, "rev", "m", "2026-12-26T00:00:00Z", v);
const feet = (ls: readonly ModuleLine[]) => Object.fromEntries(ls.filter((l) => l.unit === "ft").map((l) => [l.name.replace(/\.k\.5\.aluminum\.027/, ""), l.quantity]));

describe("unit:gutterWholeFeet5457 — the estimate", () => {
  it("83′ 4″ → 84 ft of the gutter, of the install and of the fabrication", () => {
    expect(feet(linesOf(elementsOf([1000]), "18"))).toEqual({ "gutter.white": "84", "labor.install.story1": "84", "labor.fabricate": "84" });
  });
  it("the sum is rounded, not each gutter: 3 × 26′ 8″ = 80, 80 stays 80; 3 × 26′ 9″ = 80′ 3″ → 81", () => {
    expect(feet(linesOf(elementsOf([320], [320], [320]), "18"))["gutter.white"]).toBe("80");
    expect(feet(linesOf(elementsOf([960]), "18"))["gutter.white"]).toBe("80");
    expect(feet(linesOf(elementsOf([321], [321], [321]), "18"))["gutter.white"]).toBe("81");
  });
  it("two colours — two lines, each up; the guard and its work show one number", () => {
    const f = feet(linesOf(elementsOf([484], [520, { color: "brown" }]), "18"));
    expect([f["gutter.white"], f["gutter.brown"]]).toEqual(["41", "44"]);
    const g = Object.entries(feet(linesOf(elementsOf([1000, { guardsIn: 1000, guardType: "screen" }]), "18"))).filter(([k]) => /guard/.test(k));
    expect(g.map(([, q]) => q)).toEqual(["84", "84"]);
  });
  it("a line of version 17 — as it was written; its draft is told, after «Update» it is whole and nothing more is said; a hand quantity stays", () => {
    const els = elementsOf([1000]), catalog = items(partsOf(els, "18"));
    const old = linesOf(els, "17", catalog);
    expect(feet(old)["gutter.white"]).toBe("83.3333");
    const db = { catalog, moduleData: { gutters: { measurements: [{ id: "m", status: "ready" }], elements: els } } } as never;
    const est = (lines: ModuleLine[], status = "draft") => ({ id: "e", status, doc: { options: [{ id: "o", lines }] } }) as unknown as Estimate;
    const told = (e: Estimate) => engineChangedFor(e, "m", GUTTER_PARTS_VERSION, db);
    expect([told(est(old)), told(est(old, "sent")), told(est(old, "approved"))]).toEqual([true, false, false]);
    const now = resyncLines(old, linesOf(els, "18", catalog), undefined, catalog);
    expect(feet(now)["gutter.white"]).toBe("84");
    expect(told(est(now))).toBe(false);
    const typed = old.map((l) => (/^gutter/.test(l.name) ? { ...l, quantity: "90" } : l));
    expect(feet(resyncLines(typed, linesOf(els, "18", catalog), undefined, catalog))["gutter.white"]).toBe("90");
  });
});

describe("unit:gutterWholeFeet5457 — the supplier's order of a signed job", () => {
  /** a signed job, its drawing since then and a change order of `agreed` ft */
  function job(signed: never[], now: never[], v: string, agreed?: number) {
    const catalog = items(partsOf(now, v)), lines = linesOf(signed, v, catalog);
    const db = {
      company: { modules: { gutters: { enabled: true, unlimited: true, rowVersion: 0, settings: {} } } }, catalog, jobs: [{ id: "j", estimateId: "e" }], jobLines: [], suppliers: [],
      ...(agreed ? { changeOrders: [{ id: "co", jobId: "j", status: "approved", lines: [{ name: "x", quantity: String(agreed), unit: "ft", unitPriceCents: 100, item: { id: catalog.find((c) => c.attributes?.part === "gutter")!.id, unit: "ft" } }] }] } : {}),
      estimates: [{ id: "e", status: "approved", approval: { optionId: "o" }, doc: { options: [{ id: "o", lines }] } }],
    };
    const mine = gutterPurchaseLines(db.jobs[0] as never, db as never, { elements: now, revisions: [{ id: "rev", measurementId: "m", revision: 1, elements: signed, parts: partsOf(signed, v), engineVersion: "0.1" }] });
    return { catalog, db, mine, lines };
  }
  /** the order's lines: [item, feet or pieces, how much the drawing added since] */
  function order(signed: never[], now: never[], v: string, agreed?: number) {
    const { catalog, db, mine } = job(signed, now, v, agreed);
    const needs = needsOfJob(db as never, "j", mine).filter((x) => x.item.unit === "ft").map((x) => [x.item.name.split(".")[0], String(x.qty), ...(x.two ? [x.two] : [])]);
    return { ft: needs, grown: mine.filter((l) => catalog.find((c) => c.id === l.catalogItemId)?.unit === "ft" && (Number(l.grown ?? 0) !== 0 || l.adds)).map((l) => l.grown) };
  }
  const whole = ([, q, two]: readonly unknown[], of = "") => {
    expect(q, of).toMatch(/^\d+$/);
    if (two) expect(`${(two as { order: string }).order} ${(two as { measured: string }).measured}`, of).toMatch(/^\d+ \d+$/);
  };
  const guard = { guardsIn: 1000, guardType: "screen" };
  it("whole feet, the coil with its trimming rounded once: 83′ 4″ + 3′ → 87", () => {
    const o = order(elementsOf([1000]), elementsOf([1000]), "18");
    expect(o.ft).toEqual([["gutter", "87"]]);
    expect(o.grown).toEqual([]);
    for (const [, q] of order(elementsOf([1000, guard]), elementsOf([1000, guard]), "18").ft) expect(q).toMatch(/^\d+$/);
  });
  it("a longer gutter within the same foot orders nothing more; past it — one foot", () => {
    expect(order(elementsOf([1000]), elementsOf([1003]), "18")).toEqual({ ft: [["gutter", "87"]], grown: ["0.25"] }); // the drawing's own 3″: said, not ordered
    expect(order(elementsOf([1000]), elementsOf([1010]), "18")).toEqual({ ft: [["gutter", "88"]], grown: ["0.8334"] });
  });
  it("a change of 20 ft and 20′ 2″ drawn for it (80′ 11″ → 101′ 1″: 81 → 102) — drawn already, no two numbers; not drawn — 20 on top; whole feet", () => {
    const was = elementsOf([971]), drawn = elementsOf([1213]);
    expect(order(was, drawn, "18").ft).toEqual([["gutter", "105"]]);
    expect(order(was, drawn, "18", 20).ft).toEqual([["gutter", "105"]]);
    expect(order(was, was, "18", 20).ft).toEqual([["gutter", "104"]]); // 80′ 11″ + 3′ → 84, + 20
    expect(order(was, elementsOf([1206]), "18", 20.5).ft).toEqual([["gutter", "105"]]); // 19′ 7″ drawn, 20′ 6″ agreed: up
  });
  it("two colours, a change of 21 ft with no colour, 4′ 6″ of it drawn: the rest is whole feet (it was 16.5)", () => {
    const was = elementsOf([480], [480, { color: "brown" }]), now = elementsOf([510], [504, { color: "brown" }]);
    const ft = order(was, now, "18", 21).ft;
    expect(ft.some(([, q, two]) => q === "17" && (two as { order: string }).order === "17")).toBe(true);
    for (const l of ft) whole(l);
  });
  it("whatever is drawn, signed and agreed — every foot of the order is whole", () => {
    let seed = 5457;
    const rnd = (k: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
    const colors = ["white", "brown", "black"];
    for (let i = 0; i < 60; i++) {
      const runs = Array.from({ length: 1 + rnd(3) }, (): Run => [60 + rnd(1200) + rnd(16) / 16, { color: colors[rnd(3)], ...(rnd(3) ? {} : { guardsIn: 60 + rnd(300), guardType: "screen" }) }]);
      const grown = runs.map(([len, a]): Run => [len + (rnd(2) ? rnd(300) / 2 : 0), a]);
      if (!rnd(3)) grown.push([100 + rnd(500), { color: colors[rnd(3)] }]);
      const agreed = [undefined, 21, 7.5, 20.25, 4][rnd(5)];
      for (const l of order(elementsOf(...runs), elementsOf(...grown), "18", agreed).ft) whole(l, JSON.stringify([runs, grown, agreed]));
    }
  }, 60_000);
  it("С2 #5712: signed by version 18 — the order is the one of 19 (it changed only the removal), the coil with its 3 ft; signed now — the same with 6", () => {
    for (const [was, now] of [[[1000], [1000]], [[971], [1213]], [[1000, guard], [1010, guard]]] as [Run, Run][]) expect(order(elementsOf(was), elementsOf(now), "18", 20)).toEqual(order(elementsOf(was), elementsOf(now), "19", 20));
    const ft = (v: string) => order(elementsOf([1000]), elementsOf([1000]), v, 0).ft;
    expect([ft("17"), ft("18"), ft("19"), ft(GUTTER_PARTS_VERSION)]).toEqual([[["gutter", "87"]], [["gutter", "87"]], [["gutter", "87"]], [["gutter", "90"]]]); // 83′ 4″ + 3′ / + 6′
  });
  it("signed by version 18 with the old system off, a change order to it: the removal by the storey does not come up — nothing of it is needed, grown or ordered", () => {
    const off = (story: number) => ({ story, tearOff: true });
    for (const story of [1, 2, 3]) for (const agreed of [undefined, 20]) {
      const { catalog, db, mine, lines } = job(elementsOf([971, off(2)]), elementsOf([1213, off(story)]), "18", agreed), say = `${story} ${agreed}`;
      const removal = new Set(catalog.filter((c) => c.attributes?.work === "system_removal").map((c) => c.id));
      expect(lines.filter((l) => l.source!.key.includes("system_removal")).map((l) => l.source!.key), say).toEqual(["ea|story=2|work=system_removal"]);
      expect(removal.size, say).toBeGreaterThan(0);
      expect(mine.filter((l) => removal.has(l.catalogItemId)), say).toEqual([]);
      expect(needsOfJob(db as never, "j", mine).filter((x) => removal.has(x.item.id)), say).toEqual([]);
      expect(engineChangedFor(db.estimates[0] as never, "m", GUTTER_PARTS_VERSION, { ...db, moduleData: { gutters: { measurements: [{ id: "m", status: "ready" }], elements: elementsOf([971, off(2)]) } } } as never), say).toBe(false);
      expect(order(elementsOf([971, off(2)]), elementsOf([1213, off(story)]), "18", agreed), say).toEqual(order(elementsOf([971, { story: 2 }]), elementsOf([1213, { story }]), "18", agreed));
    }
  });
  it("signed by version 17: ordered and compared as it was signed — the rounding of now adds nothing", () => {
    expect(order(elementsOf([1000]), elementsOf([1000]), "17").grown).toEqual([]);
  });
});
