/**
 * #5149 — the founder 23.12: «В смете считай 10 фит даунспота на этаж. Обычно он обрезается, но остаток редко используется, так как из
 * обрезков не красиво, только на экстендеры разные используют обрезки». The estimate and the supplier's sticks are the same feet.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, downspoutOrderIn, dsKindSticks, resolveGutterRules, type GutterRulesOverride, type MeasuredDownspout } from "../src/gutterParts.js";

const pipe = (x: Partial<MeasuredDownspout> = {}): MeasuredDownspout => ({ id: "d", runId: "r", shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", color: "white", bottom: { kind: "none" }, ...x });
const count = (story: number, dss: Partial<MeasuredDownspout>[], over?: GutterRulesOverride) => {
  const { parts } = computeGutterParts({
    runs: [{ id: "r", lengthIn: 124 * 12, profile: "k", size: "5", material: "aluminum", color: "white", story, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }] } as never],
    corners: [], downspouts: dss.map((x, i) => pipe({ id: `d${i}`, ...x })),
  }, over);
  const of = (k: string) => parts.filter((p) => p.key.startsWith(k));
  const sum = (k: string) => of(k).reduce((n, p) => n + Number(p.qty), 0);
  return { ft: sum("ds."), sticks: sum("dsstick."), orderFt: of("dsstick.").reduce((n, p) => n + (Number(p.qty) * Number(p.attrs.stickIn)) / 12, 0), work: of("labor.downspout"), bends: sum("labor.bend"), straps: sum("ds_strap") };
};
const four = [{}, {}, {}, {}];

describe("engine:gutterDs10ft — 10 ft of downspout a storey", () => {
  it("the case of the audit (46 in the review, 50 ordered, 80 in the estimate): four of one storey — 40 and 40", () => {
    expect(count(1, four)).toMatchObject({ ft: 40, orderFt: 40, sticks: 4, bends: 12 });
  });
  it("the house of 124′, its gutters on the 2nd storey, four downspouts: 80 and 80 (was 120)", () => {
    expect(count(2, four)).toMatchObject({ ft: 80, orderFt: 80 });
  });
  it("2nd storey to the ground — 20; to the roof of the 1st — 10, and the 1st's own pipe — 10 more", () => {
    expect(count(2, [{}]).ft).toBe(20);
    expect(count(2, [{ bottom: { kind: "lower_roof" } }])).toMatchObject({ ft: 10, orderFt: 10 });
    expect(count(2, [{ bottom: { kind: "lower_roof" } }, { story: 1 }])).toMatchObject({ ft: 20, orderFt: 20 });
    expect(count(4, [{}]).ft).toBe(40);
  });
  it("a typed length — whole 10 ft pieces up: 14 → 20, 10 → 10, 10 ft 1 in → 20, 26 → 30; each on its own", () => {
    for (const [inches, ft] of [[168, 20], [120, 10], [121, 20], [312, 30], [60, 10]] as const) expect(count(1, [{ heightIn: inches }]), `${inches}″`).toMatchObject({ ft, orderFt: ft });
    expect(count(1, [{ heightIn: 168 }, { heightIn: 168 }])).toMatchObject({ ft: 40, orderFt: 40 });
  });
  it("an offcut never makes another pipe, even when the company shares offcuts: 14 + 6 ft → 20 + 10", () => {
    expect(count(1, [{ heightIn: 168 }, { heightIn: 72 }], { dsShareOffcuts: true })).toMatchObject({ ft: 30, orderFt: 30 });
  });
  it("bends, elbows and offsets add no piece; the work and the straps are as they were", () => {
    const bent = count(1, [{ elbowBend: "field", elbows: [{ style: "A", qty: 5 }], offsets: [{ lengthIn: 4, qty: 2 }] }]);
    expect(bent).toMatchObject({ ft: 10, orderFt: 10 });
    expect(bent.work.map((p) => [p.key, p.qty])).toEqual([["labor.downspout.story1", "1"]]);
    expect(count(2, [{}]).straps).toBe(4);
  });
  it("the company's storey: 8 and 9 ft — still 10 a storey; 12 ft — the pieces it needs; its extra pipe takes one more", () => {
    expect(count(2, [{}], { storyHeightIn: 96 }).ft).toBe(20);
    expect(count(3, [{}], { storyHeightIn: 108 }).ft).toBe(30);
    expect(count(1, [{}], { storyHeightIn: 144 }).ft).toBe(20);
    expect(count(1, [{}], { dsExtensionIn: 6 })).toMatchObject({ ft: 20, orderFt: 20 });
  });
  it("sticks of 20 ft hold two storeys' pieces: four of one storey — 2 sticks, 40 ft; an odd one — a whole stick", () => {
    expect(count(1, four, { dsStickIn: 240 })).toMatchObject({ ft: 40, orderFt: 40, sticks: 2 });
    expect(count(1, [{}], { dsStickIn: 240 })).toMatchObject({ ft: 10, orderFt: 20 });
    expect(count(2, [{}], { dsStickIn: 180 })).toMatchObject({ ft: 20, orderFt: 30 });
  });
  it("an extension takes an offcut it fits in, else a new stick; the estimate's pipe is the same", () => {
    const ext = (lengthIn: number) => ({ bottom: { kind: "extension" as const, lengthIn } });
    expect(count(1, [{ heightIn: 168, ...ext(36) }])).toMatchObject({ ft: 20, sticks: 2 }); // 6 ft are cut off — 3 ft of it (18″ go to the bends)
    expect(count(1, [{ heightIn: 168 }, { heightIn: 114, ...ext(48) }], { dsShareOffcuts: true })).toMatchObject({ ft: 30, sticks: 3 });
    expect(count(1, [{ heightIn: 168 }, { heightIn: 114, ...ext(48) }], { dsShareOffcuts: false })).toMatchObject({ ft: 30, sticks: 4 });
    expect(count(1, [ext(48), ext(48)])).toMatchObject({ ft: 20, sticks: 3 });
  });
  it("one place: the line is the sum of `downspoutOrderIn`", () => {
    const rules = resolveGutterRules(undefined);
    expect(downspoutOrderIn(pipe({ story: 3 }), 1, rules)).toBe(360);
    expect(downspoutOrderIn(pipe({ heightIn: 168 }), 3, rules)).toBe(240);
    expect(() => dsKindSticks([], [], 0)).toThrow();
  });
});
