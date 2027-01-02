/**
 * #4301 (founder 13.12: «я покупаю катушку — мне нужна общая длина, например 300 ft»; coil in feet, never pounds; the waste fixed): the
 * Gutters lines of a job's supplier order — the engine's purchase parts on the estimate's own items, so they replace its gutter and
 * downspout lines (the core's rule, draftsForJob); the client's estimate is not touched.
 */
import { describe, expect, it, vi } from "vitest";
import { computeGutterParts, type MeasurementInput } from "@octo/estimating-engine";
import { linesToSend } from "../src/features/itemName";
import { draftsForJob } from "../src/features/purchaseOrders";
import gutters from "../src/modules/gutters/module";
import { moduleDef, registerModule } from "../src/modules/registry";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { matchKey, materialRows, missingItems, partName } from "../src/modules/gutters/prices";
import { purchaseLinesOf } from "../src/modules/gutters/purchase";
import { sampleJob } from "../src/modules/gutters/prices";
import { toRulesOverride } from "../src/modules/gutters/settings";
import { tFor } from "../src/i18n/translate";
import type { DB } from "../src/data/types";

vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Linking: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
if (!moduleDef("gutters")) registerModule(gutters);
const en = tFor("en");
const name: Parameters<typeof missingItems>[3] = (p) => partName(en, p);
const catalog = missingItems("co-4301", materialRows(undefined), [], name);

/** the sample job's stock: two runs 34′ and 22′ round an outside corner, one downspout */
function job(over: Partial<{ color2: string; seamless: boolean }> = {}): MeasurementInput {
  const s = sampleJob(undefined);
  const r0 = s.runs[0]!;
  const runs = [
    { ...r0, id: "r1", lengthIn: 408 },
    { ...r0, id: "r2", lengthIn: 264, ...(over.color2 ? { color: over.color2 } : {}) },
  ];
  return { ...s, runs, downspouts: s.downspouts.slice(0, 1).map((d) => ({ ...d, runId: "r2" })) } as MeasurementInput;
}
const partsOf = (m: MeasurementInput, settings?: unknown) => computeGutterParts(m, toRulesOverride(settings)).parts;
const itemOf = (id: string) => catalog.find((c) => c.id === id)!;

describe("#4301: the supplier order's gutter lines", () => {
  it("С1: the coil in feet — the drawn feet, the corner and the 10 ft waste, on the estimate's gutter item; the note names the runs", () => {
    const m = job();
    const parts = partsOf(m, { rules: { wasteFt: 10 } }); // #4704: no waste by default — the company's 10 ft here
    const coil = parts.find((p) => p.key.startsWith("coil."))!;
    const lines = purchaseLinesOf(parts, m, catalog);
    const est = linesFromParts(parts, catalog, name, () => "x");
    const gutterLine = est.find((l) => l.catalogItemId && itemOf(l.catalogItemId).attributes?.part === "gutter")!;
    const g = lines.find((l) => l.catalogItemId === gutterLine.catalogItemId)!;
    expect(g, "the coil goes on the estimate's gutter item").toBeTruthy();
    expect(Number(g.qty)).toBe(Number(coil.qty));
    expect(Number(g.qty)).toBeGreaterThan(Number(gutterLine.quantity)); // 56 ft drawn → more (waste, corner)
    expect(g.note).toMatch(/^for 5″ gutter/);
    expect(g.name!.replace(/\u00a0/g, " ")).toBe("Coil 11 7/8″ · Aluminum · 0.027″ · White"); // #5483: what the supplier sells, no style
    expect(g.note).toContain("runs 34′ · 22′");
    expect(g.note).toContain("waste 10′");
    expect(g.note).not.toMatch(/lb/);
  });

  it("С1: in the order it REPLACES the estimate's 56 ft (one line of the item, the coil's feet)", () => {
    const m = job();
    const parts = partsOf(m);
    const est = linesFromParts(parts, catalog, name, () => "x").map((l) => ({ ...l, group: l.group }));
    const db = {
      jobs: [{ id: "j1", estimateId: "e1" }],
      estimates: [{ id: "e1", doc: { options: [{ id: "o1", lines: est }] } }],
      catalog, jobLines: [], suppliers: [],
    } as unknown as DB;
    const lines = purchaseLinesOf(parts, m, catalog);
    const all = draftsForJob(db, "j1", lines, false).flatMap((g) => g.lines);
    const gutterId = lines.find((l) => /^for \d″ gutter/.test(l.note ?? ""))!.catalogItemId;
    const rows = all.filter((l) => l.catalogItemId === gutterId);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.bomQty ?? rows[0]!.qty)).toBe(Number(parts.find((p) => p.key.startsWith("coil."))!.qty));
    expect(rows[0]!.note).toMatch(/runs 34′ · 22′/);
  });

  describe("#5483: the supplier reads the coil he sells", () => {
    const plain = (s: string | undefined) => (s ?? "").replace(/\u00a0/g, " ");
    /** the job with its second run of another style or size: the order's lines of the gutter stock */
    const orderOf = (r1: object, r2: object, rename?: (it: (typeof catalog)[number]) => string) => {
      const m0 = job();
      const m = { ...m0, corners: [], runs: [{ ...m0.runs[0]!, ...r1 }, { ...m0.runs[1]!, ...r2 }] } as MeasurementInput;
      const parts = partsOf(m);
      const made = missingItems("co-5483", parts.map((p) => ({ key: matchKey(p), part: p })), [], name).map((it) => (rename && it.attributes?.part === "gutter" ? { ...it, name: rename(it) } : it));
      const est = linesFromParts(parts, made, name, () => "x");
      const db = { jobs: [{ id: "j1", estimateId: "e1" }], estimates: [{ id: "e1", doc: { options: [{ id: "o1", lines: est }] } }], catalog: made, jobLines: [], suppliers: [] } as unknown as DB;
      const ids = new Set(made.filter((it) => it.attributes?.part === "gutter").map((it) => it.id));
      const lines = draftsForJob(db, "j1", purchaseLinesOf(parts, m, made), false).flatMap((g) => g.lines).filter((l) => ids.has(l.catalogItemId!)).map((l, i) => ({ ...l, id: `l${i}`, position: i }));
      return { lines, sent: linesToSend({ status: "draft", lines }, made) };
    };
    it("K-Style and Fascia of one size — two lines of one coil, no word of the style, sent neither (red before)", () => {
      const { lines, sent } = orderOf({ profile: "k" }, { profile: "fascia" });
      expect(lines.map((l) => plain(l.name))).toEqual(["Coil 11 7/8″ · Aluminum · 0.027″ · White", "Coil 11 7/8″ · Aluminum · 0.027″ · White"]);
      for (const l of sent) expect(`${l.name} ${l.note}`).not.toMatch(/K-Style|Fascia/);
      for (const l of lines) expect(Number.isInteger(Number(l.qty))).toBe(true);
    });
    it("6″ — the 15″ coil; 7″ — no width made up", () => {
      expect(orderOf({ size: "6" }, { size: "7" }).lines.map((l) => [plain(l.name), plain(l.note).split(" · runs")[0]])).toEqual([
        ["Coil 15″ · Aluminum · 0.027″ · White", "for 6″ gutter"], ["Coil · 7″ · Aluminum · 0.027″ · White", "Coil · 7″"],
      ]);
    });
    it("an item a person named keeps his name; the note says the coil", () => {
      const [l] = orderOf({}, {}, () => "My seamless").lines;
      expect([l!.name, plain(l!.note).split(" · runs")[0]]).toEqual(["My seamless · white", "Coil 11 7/8″ for 5″ gutter"]);
    });
  });

  it("С2: two colours — two coil lines, each with its own 10 ft waste", () => {
    const m = job({ color2: "brown" });
    const parts = partsOf(m, { rules: { wasteFt: 10 } }); // #4704: no waste by default — the company's 10 ft here
    const coils = parts.filter((p) => p.key.startsWith("coil."));
    expect(coils).toHaveLength(2);
    const notes = purchaseLinesOf(parts, m, catalog).filter((l) => /^for \d″ gutter/.test(l.note ?? "")).map((l) => l.note!);
    expect(notes).toHaveLength(2);
    expect(notes.every((n) => n.includes("waste 10′"))).toBe(true);
    expect(notes.some((n) => n.includes("runs 34′") && !n.includes("22′"))).toBe(true);
    expect(notes.some((n) => n.includes("runs 22′") && !n.includes("34′"))).toBe(true);
  });

  it("С3: sections (not seamless) — the count of 10′ sections, in the item's feet", () => {
    const settings = { rules: { seamless: false } };
    const m = job();
    const parts = partsOf(m, settings);
    const sec = parts.find((p) => p.key.startsWith("section."));
    if (!sec) return expect.fail("the engine gives sections when not seamless");
    const line = purchaseLinesOf(parts, m, catalog).find((l) => /sections/.test(l.note ?? ""))!;
    expect(line).toBeTruthy();
    expect(Number(line.qty)).toBe(Number(sec.qty) * 10);
    expect(line.note).toContain(`10′ sections: ${sec.qty}`);
  });

  it("С4: the downspout — whole 10′ sticks in the estimate's downspout feet", () => {
    const m = job();
    const parts = partsOf(m);
    const stick = parts.find((p) => p.key.startsWith("dsstick."))!;
    const line = purchaseLinesOf(parts, m, catalog).find((l) => /pieces/.test(l.note ?? ""))!;
    expect(line).toBeTruthy();
    expect(Number(line.qty)).toBe(Number(stick.qty) * 10);
    expect(itemOf(line.catalogItemId).attributes?.part).toBe("downspout");
  });

  it("С5: a part without an item in the price list is left out (rivets, screws, paint of this list)", () => {
    const m = job();
    const parts = partsOf(m);
    const lines = purchaseLinesOf(parts, m, catalog);
    expect(lines.every((l) => catalog.some((c) => c.id === l.catalogItemId))).toBe(true);
    expect(purchaseLinesOf(parts, m, [])).toEqual([]);
  });

  it("С6: the client's estimate is not changed — no purchase part reaches it", () => {
    const m = job();
    const parts = partsOf(m);
    const est = linesFromParts(parts, catalog, name, () => "x");
    const gutter = est.find((l) => l.catalogItemId && itemOf(l.catalogItemId).attributes?.part === "gutter")!;
    expect(Number(gutter.quantity)).toBe(56); // 34′ + 22′ as drawn
    expect(est.some((l) => /^Coil /.test(l.name))).toBe(false);
  });
});

// #4305 (founder 13.12: «splash guard делаем из катушки — 2,5 фута на штуку; кто-то покупает готовый»; the leader: the estimate the same in
// both ways, only the supplier's order changes)
describe("#4305: a splash guard made of the coil — the supplier's order only", () => {
  const withSplash = (): MeasurementInput => {
    const s = sampleJob(undefined);
    return { ...s, corners: s.corners.map((c) => (c.kind === "in" ? { ...c, splashGuard: true } : c)) } as MeasurementInput;
  };
  // the price list with the splash guard's item too (as «Создать позиции сразу» makes it for such a job)
  const cat = missingItems("co-4305", partsOf(withSplash(), { rules: { splashCoil: false } }).filter((p) => p.kind !== "labor" && p.use !== "purchase").map((p) => ({ key: matchKey(p), part: p })), [], name);
  const sgItem = cat.find((c) => c.attributes?.part === "splash_guard")!;
  const coilPart = (parts: ReturnType<typeof partsOf>) => parts.find((p) => p.key.startsWith("coil."))!;
  const est = (parts: ReturnType<typeof partsOf>) => linesFromParts(parts, cat, name, () => "x").map((l) => [l.name, l.quantity, l.unit, l.catalogItemId, l.unitPriceCents]);

  it("the price list has the splash guard's item", () => expect(sgItem).toBeTruthy());

  it("С7: the client's estimate lines are the same «из катушки» and «покупной» — the splash guard one piece with its price", () => {
    const m = withSplash();
    const coil = partsOf(m, { rules: { splashCoil: true } });
    const bought = partsOf(m, { rules: { splashCoil: false } });
    expect(est(coil)).toEqual(est(bought));
    expect(linesFromParts(coil, cat, name, () => "x").find((l) => l.catalogItemId === sgItem.id)?.quantity).toBe("1");
  });

  it("С8: «из катушки» (the default, 2′ 6″): +30″ to the coil of its stock; the splash guard's line leaves the order", () => {
    const m = withSplash();
    const coil = partsOf(m); // the module's default: from the coil, 30″
    const c = coilPart(coil);
    const b = c.coilBreakdown!;
    expect(b.splashIn).toBe(30);
    expect(Number(c.qty)).toBe(Math.ceil((b.drawnIn + b.cornersIn + b.wasteIn + 30) / 12));
    const lines = purchaseLinesOf(coil, m, cat, 30);
    expect(lines.find((l) => l.catalogItemId === sgItem.id)?.qty).toBe("0");
    expect(lines.find((l) => /^for \d″ gutter/.test(l.note ?? ""))!.note).toContain("splash guards 1 × 2′ 6″");
  });

  it("С9: «покупной» — the coil as without a splash guard; the splash guard stays the estimate's piece in the order", () => {
    const m = withSplash();
    const bought = partsOf(m, { rules: { splashCoil: false } });
    const none = partsOf({ ...m, corners: m.corners.map((c) => ({ ...c, splashGuard: false })) } as MeasurementInput, { rules: { splashCoil: false } });
    expect(coilPart(bought).qty).toBe(coilPart(none).qty);
    const lines = purchaseLinesOf(bought, m, cat, 0);
    expect(lines.some((l) => l.catalogItemId === sgItem.id)).toBe(false); // the core keeps the estimate's 1
    expect(lines.find((l) => /^for \d″ gutter/.test(l.note ?? ""))!.note).not.toContain("splash");
  });
});
