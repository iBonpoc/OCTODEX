/** #5550, the review of 31.12.2026: whose mark a downspout's removal is (the gutter's or the hand's), «Весь дом» taken back in the same window, the finger between a sign and a
 *  gutter, an outlet, the words on paper. Each was red before its fix */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
import { drawSign, space } from "@octo/design-tokens";
import { computeGutterParts } from "@octo/estimating-engine";
import { tFor } from "../src/i18n/translate";
import { outletPatch, removeElement, setDsAttrs } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";
import { signAt } from "../src/modules/gutters/canvas/signs";
import { answerDsOld, clearSign, followHouse, guardScope, oldScope, restoreSign, setGuard, setOld } from "../src/modules/gutters/canvas/workScope";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { blueprint } from "../src/modules/gutters/view/blueprint";

const run = (id: string, a: P, b: P, more: object = {}) => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden", ...more } }) as DrawnRun;
const ds = (id: string, runId: string, atIn: number, more: object = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...more }) as DrawnDownspout;
const HOUSE: Drawing = { runs: [run("a", [0, 0], [360, 0]), run("b", [360, 0], [360, 240]), run("c", [360, 240], [0, 240])], downspouts: [ds("x", "a", 340), ds("y", "b", 120)] };
const to = (d: Drawing, id: string, runId: string) => followHouse(d, { ...d, downspouts: d.downspouts.map((s) => (s.id === id ? { ...s, runId, atIn: 60 } : s)) });
const mark = (d: Drawing, id = "x") => d.downspouts.find((s) => s.id === id)?.tearOff;
const answer = (d: Drawing, id: string, yes: boolean) => followHouse(d, setDsAttrs(d, id, answerDsOld(d, id, yes)));
/** the work of taking the old system down is in the estimate */
const removal = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts.some((p) => p.key.startsWith("labor.system_removal"));

describe("a downspout's mark that came from its gutter", () => {
  it("A «Этот gutter» → moved to B → A «Нет»: nothing comes off, no work in the estimate", () => {
    const moved = to(setOld(HOUSE, "a", "run"), "x", "b");
    expect(mark(moved)).toBeUndefined();
    const off = setOld(moved, "a", "none");
    expect(removal(off)).toBe(false);
  });
  it("A deleted after it: the same", () => {
    const left = removeElement(to(setOld(HOUSE, "a", "run"), "x", "b"), "a");
    expect(left.downspouts.map((s) => s.id)).toEqual(["x", "y"]);
    expect(removal(left)).toBe(false);
  });
  it("B → A → B: marked on A, free on B again", () => {
    const d = setOld(HOUSE, "a", "run"), onA = to(d, "y", "a");
    expect(mark(onA, "y")).toBe(true);
    expect(mark(to(onA, "y", "b"), "y")).toBeUndefined();
  });
  it("onto another gutter whose old one comes off — stays marked", () => {
    expect(mark(to(setOld(HOUSE, "a", "all"), "x", "b"))).toBe(true);
  });
  it("never the engine's", () => {
    for (const s of toMeasurement(setOld(HOUSE, "a", "all")).downspouts) expect(s).not.toHaveProperty("tearOffBy");
  });
});

describe("the hand's answer stays", () => {
  it("«Да» on its own: through a move, the gutter's «Нет», the whole house and back", () => {
    const yes = answer(HOUSE, "x", true);
    expect(mark(to(yes, "x", "b"))).toBe(true);
    expect(mark(setOld(setOld(yes, "a", "run"), "a", "none"))).toBe(true);
    expect(mark(clearSign(setOld(yes, "a", "all"), "old", ["a", "b", "c"]))).toBe(true);
  });
  it("«Нет, оставить»: through a move, the gutter's «Нет» and «Этот gutter» again", () => {
    const no = answer(setOld(HOUSE, "a", "run"), "x", false);
    expect(mark(no)).toBe(false);
    expect(mark(to(setOld(no, "b", "run"), "x", "b"))).toBe(false);
    expect(mark(setOld(setOld(no, "a", "none"), "a", "run"))).toBe(false);
  });
  it("«Да» said over the gutter's own mark is the hand's from then on", () => {
    expect(mark(setOld(answer(setOld(HOUSE, "a", "run"), "x", true), "a", "none"))).toBe(true);
  });
  it("«Удалить» of the sign and «Вернуть»: whose mark it was is kept", () => {
    const d = answer(setOld(HOUSE, "a", "all"), "y", true), back = restoreSign(clearSign(d, "old", ["a", "b", "c"]), d, "old", ["a", "b", "c"]);
    expect(back).toEqual(d);
  });
});

describe("«Весь дом» by mistake, taken back in the same window", () => {
  const before = setGuard(setGuard(setOld(HOUSE, "b", "run"), "b", "part", 60), "c", "run");
  it("«Нет» and «Этот gutter» give the other gutters back what they had", () => {
    const old = setOld(before, "a", "all"), guard = setGuard(before, "a", "all");
    expect(setOld(old, "a", "none", before)).toEqual(before);
    expect(setOld(old, "a", "run", before).runs.map(oldScope)).toEqual(["run", "run", "none"]);
    expect(setGuard(guard, "a", "none", undefined, before)).toEqual(before);
    const one = setGuard(guard, "a", "part", 120, before);
    expect(one.runs.map(guardScope)).toEqual(["part", "part", "run"]);
    expect(one.runs[1]!.attrs.guardsIn).toBe(60);
  });
  it("a window that began with «Весь дом»: the whole house loses it, as before", () => {
    const all = setOld(before, "a", "all");
    expect(setOld(all, "a", "none", all).runs.map(oldScope)).toEqual(["none", "none", "none"]);
  });
});

describe("the finger between a sign and a gutter", () => {
  const vp = { w: 390, h: 640 };
  /** screen signs at a foot = 12 px, gutter `a` with its old one; its face looks away from the house */
  const signs = (d: Drawing, k = 1) => buildScene(d, { view: { k, ox: 20, oy: 320 }, viewport: vp, fontSize: 13, padX: space[1], dsPad: 12, dsText: String, outletText: String, storyText: String } as unknown as Parameters<typeof buildScene>[1]).signs;
  const off = (s: ReturnType<typeof signs>, id: string, px: number) => { const r = s.runs.find((x) => x.id === id)!; return [(r.a[0] + r.b[0]) / 2 + r.n[0] * px, (r.a[1] + r.b[1]) / 2 + r.n[1] * px] as [number, number]; };
  it("nearer to a parallel eave than to the sign — that gutter's (12–48″ apart)", () => {
    for (const gap of [12, 18, 24, 48]) {
      const base = setOld({ runs: [{ ...run("a", [0, 0], [300, 0]), houseSide: "L" as const }], downspouts: [] }, "a", "run"), s0 = signs(base), n = s0.runs[0]!.n;
      const y = -n[1] * gap, s = signs({ ...base, runs: [...base.runs, run("p", [0, y], [300, y], { story: 2 })] });
      expect(s.runs[0]!.n[1], "the face stays on the same side").toBe(n[1]);
      expect(signAt(s, off(s, "a", gap), 22), `${gap}″: on the other gutter`).toBeUndefined();
      expect(signAt(s, off(s, "a", gap - 1), 22), `${gap}″: a pixel off it`).toBeUndefined();
    }
  });
  it("its own gutter has a zone on the face's side too; past it — the sign; both signs can be reached", () => {
    const d = setOld({ runs: [run("a", [0, 0], [300, 0])], downspouts: [] }, "a", "run"), s = signs(d), g = signs(setGuard(d, "a", "run"));
    const mid = g.runs[0]!.mesh!.off, alone = signs(setGuard({ ...d, runs: d.runs.map((r) => ({ ...r, attrs: { ...r.attrs, tearOff: undefined } })) }, "a", "run"));
    expect(mid).toBeGreaterThan(4.5);
    for (let px = -22; px < drawSign.oldOff - drawSign.oldW; px += 0.5) { expect(signAt(s, off(s, "a", px), 22)).toBeUndefined(); expect(signAt(alone, off(alone, "a", px), 22)).toBeUndefined(); if (px < mid) expect(signAt(g, off(g, "a", px), 22)).toBeUndefined(); }
    expect(signAt(s, off(s, "a", drawSign.oldOff), 22)?.what).toBe("old");
    expect(signAt(s, off(s, "a", 25), 22)?.what).toBe("old");
    for (const px of [mid + 0.1, 9]) expect(signAt(g, off(g, "a", px), 22)?.what).toBe("guard");
    expect(signAt(g, off(g, "a", g.runs[0]!.gone!.off + 1), 22)?.what).toBe("old");
  });
});

describe("an outlet", () => {
  const flip = (d: Drawing) => followHouse(d, setDsAttrs(d, "x", outletPatch(d.downspouts.find((s) => s.id === "x")!)));
  it("made a downspout on a gutter whose old one comes off — its old one too", () => {
    const d = setOld({ ...HOUSE, downspouts: [ds("x", "a", 340, { outletOnly: true })] }, "a", "run");
    expect(mark(d)).toBeUndefined();
    expect(mark(flip(d))).toBe(true);
  });
  it("a downspout with «Да» made an outlet: the mark goes, no work in the estimate", () => {
    const d = flip(answer(HOUSE, "x", true));
    expect(mark(d)).toBeUndefined();
    expect(removal(d)).toBe(false);
  });
});

describe("on paper", () => {
  const says = (d: Drawing) => blueprint(d, tFor("ru"), { company: "Test Gutters LLC", address: "", date: "12/31/2026", rough: false }).items.flatMap((p) => (p.t === "x" ? [p.s] : []));
  it("a downspout says when its old one is not as its gutter's", () => {
    const kept = answer(setOld(HOUSE, "a", "all"), "x", false);
    expect(says(kept).filter((x) => /старый/.test(x) && /^D/.test(x))).toEqual(["D1 · старый оставить"]);
    expect(says(answer(HOUSE, "y", true)).filter((x) => /старый/.test(x))).toEqual(["D2 · снять старый"]);
    expect(says(setOld(HOUSE, "a", "all")).filter((x) => /^D/.test(x))).toEqual(["D1", "D2"]);
  });
  it("an older drawing, its downspouts never asked: nothing is said for them", () => {
    const was = { ...HOUSE, runs: HOUSE.runs.map((r) => ({ ...r, attrs: { ...r.attrs, tearOff: true } })) };
    expect(says(was).filter((x) => /^D/.test(x))).toEqual(["D1", "D2"]);
  });
  it("tight — the word stays all the same", () => {
    const many: Drawing = { ...HOUSE, downspouts: Array.from({ length: 9 }, (_, i) => ds(`d${i}`, "b", 20 + i * 24, { tearOff: true })) };
    expect(says(many).filter((x) => /снять старый/.test(x))).toHaveLength(9);
  });
});
