/**
 * #5149 — the founder 23.12: «В смете считай 10 фит даунспота на этаж. Обычно он обрезается, но остаток редко используется, так как из
 * обрезков не красиво, только на экстендеры разные используют обрезки». The estimate and the supplier's sticks are the same feet.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, downspoutOrderIn, dsKindSticks, type GutterRulesOverride, type MeasuredDownspout } from "../src/gutterParts.js";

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
  it("no length typed — exactly 10 ft a storey: neither the company's storey height nor its extra pipe adds a piece", () => {
    for (const storyHeightIn of [96, 108, 132, 144]) expect(count(1, four, { storyHeightIn }), `${storyHeightIn}″`).toMatchObject({ ft: 40, orderFt: 40, sticks: 4 });
    expect(count(1, four, { dsExtensionIn: 6 })).toMatchObject({ ft: 40, orderFt: 40, sticks: 4 });
    expect(count(3, [{}], { storyHeightIn: 132 }).ft).toBe(30);
    // a typed one — the typed feet up, the extra pipe not on top
    expect(count(1, [{ heightIn: 120 }], { dsExtensionIn: 6 })).toMatchObject({ ft: 10, orderFt: 10 });
    expect(count(1, [{ heightIn: 168 }], { dsExtensionIn: 60 })).toMatchObject({ ft: 20, orderFt: 20 });
  });
  it("sticks of 15 and 20 ft: a pipe takes the whole sticks its length needs; the rest is an offcut, for an extension only", () => {
    expect(count(1, [{ heightIn: 168 }], { dsStickIn: 180 })).toMatchObject({ ft: 20, sticks: 1 });
    expect(count(2, [{}], { dsStickIn: 180 })).toMatchObject({ ft: 20, sticks: 2 });
    expect(count(1, four, { dsStickIn: 240 })).toMatchObject({ ft: 40, sticks: 4 });
    expect(count(2, four, { dsStickIn: 240 })).toMatchObject({ ft: 80, sticks: 4 });
    expect(count(1, [{ bottom: { kind: "extension", lengthIn: 48 } }], { dsStickIn: 180 })).toMatchObject({ ft: 10, sticks: 1 });
    expect(count(1, [{ bottom: { kind: "extension", lengthIn: 48 } }], { dsStickIn: 180, dsShareOffcuts: false })).toMatchObject({ ft: 10, sticks: 1 });
  });
  it("«onto the lower roof» from the 1st storey: there is no roof below — to the ground, 10 ft, and it is said", () => {
    const low = (story: number, bottom: MeasuredDownspout["bottom"], heightIn?: number) => computeGutterParts({ runs: [{ id: "r", lengthIn: 480, profile: "k", size: "5", material: "aluminum", color: "white", story, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }] } as never], corners: [], downspouts: [pipe({ bottom, ...(heightIn ? { heightIn } : {}) })] });
    const x = low(1, { kind: "lower_roof" });
    expect([x.parts.find((p) => p.key.startsWith("ds."))?.qty, x.parts.find((p) => p.key.startsWith("dsstick."))?.qty]).toEqual(["10", "1"]);
    expect(x.advice.map((a) => a.code)).toContain("lower_roof_from_first_story");
    expect(low(2, { kind: "lower_roof" }).advice.map((a) => a.code)).not.toContain("lower_roof_from_first_story");
  });
  it("`dsPerStory: false` — a document of an older estimate: the feet, the sticks, the joints and the fasteners of version 15", () => {
    const old = { dsPerStory: false };
    expect(count(1, four, old)).toMatchObject({ ft: 80, sticks: 5 });
    expect(count(2, four, old)).toMatchObject({ ft: 120, sticks: 9 });
    expect(count(1, [{ heightIn: 168 }], old)).toMatchObject({ ft: 20, sticks: 2 });
    expect(count(1, [{ bottom: { kind: "lower_roof" } }], old)).toMatchObject({ ft: 10 }); // only what the bends took
    expect(count(1, four, { ...old, storyHeightIn: 132 })).toMatchObject({ ft: 80, sticks: 5 });
  });
  it("an extension takes an offcut it fits in, else a new stick; the estimate's pipe is the same", () => {
    const ext = (lengthIn: number) => ({ bottom: { kind: "extension" as const, lengthIn } });
    expect(count(1, [{ heightIn: 168, ...ext(36) }])).toMatchObject({ ft: 20, sticks: 2 }); // 6 ft are cut off — 3 ft of it (18″ go to the bends)
    expect(count(1, [{ heightIn: 168 }, { heightIn: 114, ...ext(48) }], { dsShareOffcuts: true })).toMatchObject({ ft: 30, sticks: 3 });
    expect(count(1, [{ heightIn: 168 }, { heightIn: 114, ...ext(48) }], { dsShareOffcuts: false })).toMatchObject({ ft: 30, sticks: 4 });
    expect(count(1, [ext(48), ext(48)])).toMatchObject({ ft: 20, sticks: 3 });
  });
  it("a length that is empty (`null`) or 0 is not typed: 10 ft a storey, the sticks and the straps too; before version 16 it counted as 0", () => {
    for (const heightIn of [null as never, 0]) {
      expect(count(2, [{ heightIn }]), String(heightIn)).toEqual(count(2, [{}]));
      expect(downspoutOrderIn(pipe({ heightIn }), 2)).toBe(240);
      expect(count(1, [{ heightIn }], { dsPerStory: false }).ft).toBe(10); // only what the bends took, as it was signed
    }
    expect(downspoutOrderIn(pipe({ heightIn: 120.4 }), 1)).toBe(120); // whole inches, as `computeGutterParts` reads it
  });
  it("one place: the line is the sum of `downspoutOrderIn`", () => {
    expect(downspoutOrderIn(pipe({ story: 3 }), 1)).toBe(360);
    expect(downspoutOrderIn(pipe({ heightIn: 168 }), 3)).toBe(240);
    expect(() => dsKindSticks([], [], 0)).toThrow();
  });
});
