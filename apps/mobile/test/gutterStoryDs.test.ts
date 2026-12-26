/**
 * #5149 (audit 23.12, п.1–2): a downspout goes on ITS line — two storeys over one wall lie on each other in the plan, and the one drawn first
 * took them all (a 124′ house on two storeys had 4 instead of 8); ONE rule of the number — a downspout for every started 40 ft of a joined
 * line of one storey, exactly 40′ is one; the water's path says only WHERE. What the program puts it never finds fault with; round a house
 * they stand at the corners; saved drawings are not changed by themselves.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { autoDownspouts, commitAuto, fixHint, refillChain, shortChains, AUTO_DS_EDGE_IN } from "../src/modules/gutters/canvas/autoDs";
import { drawingChecks as drawingChecksBy, dsNeed, waterChains, waterPath } from "../src/modules/gutters/canvas/checks";
import { addDownspout, removeElement } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { hintText } from "../src/modules/gutters/draw/hintText";
import { pointOn, runLengthIn, toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

// a company of 40 ft a downspout (the rule by default until #5445; the default of 50 — gutterCounts5445.test.ts)
const AUTO_DS_SPACING_IN = 40 * 12;
const drawingChecks = (d: Parameters<typeof drawingChecksBy>[0], ft = 40, ...rest: [kept?: boolean]) => drawingChecksBy(d, ft, ...rest);

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const ft = (n: number) => n * 12;
const run = (id: string, a: P, b: P, story = 1, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, story, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
let n = 0;
const O = { spacingIn: AUTO_DS_SPACING_IN, edgeIn: AUTO_DS_EDGE_IN, attrs: DEFAULT_DS_ATTRS, newId: () => `ds${++n}` };
const none: Drawing = { runs: [], downspouts: [] };
/** the drawing as the canvas makes it: a line at a time */
const draw = (runs: DrawnRun[]): Drawing => runs.reduce<Drawing>((d, r) => commitAuto({ ...d, runs: [...d.runs, r] }, d, false, O), none);
const on = (d: Drawing, story: number) => d.downspouts.filter((s) => (d.runs.find((r) => r.id === s.runId)!.attrs.story ?? 1) === story);
const box = (w: number, h: number, story = 1): DrawnRun[] => {
  const c: P[] = [[0, 0], [ft(w), 0], [ft(w), ft(h)], [0, ft(h)]];
  return c.map((p, i) => run(`s${story}w${i}`, p, c[(i + 1) % 4]!, story));
};
/** how far each downspout stands from the nearest end of its gutter, inches */
const fromEnd = (d: Drawing) => d.downspouts.map((s) => Math.min(s.atIn, runLengthIn(d.runs.find((r) => r.id === s.runId)!) - s.atIn));
const place = (d: Drawing, s: DrawnDownspout) => pointOn(d.runs.find((r) => r.id === s.runId)!, s.atIn);

describe("unit:gutterStoryDs — each storey's downspouts on its own line", () => {
  it("С1: one wall of 36′, two storeys: one each — in either order of drawing", () => {
    for (const order of [[1, 2], [2, 1]]) {
      const d = draw(order.map((s) => run(`r${s}`, [0, 0], [ft(36), 0], s)));
      expect([on(d, 1).length, on(d, 2).length], String(order)).toEqual([1, 1]);
      expect(drawingChecks(d)).toEqual([]);
    }
  });
  it("…and their marks do not lie on each other", () => {
    const d = draw([run("r1", [0, 0], [ft(36), 0], 1), run("r2", [0, 0], [ft(36), 0], 2)]);
    const [p, q] = d.downspouts.map((s) => place(d, s));
    expect(Math.hypot(p![0] - q![0], p![1] - q![1])).toBeGreaterThanOrEqual(24);
  });
  it("С2: a house of 124′ (36×26) with gutters on both storeys: 4 + 4 = 8, each on its own storey, no finding", () => {
    const d = draw([...box(36, 26, 1), ...box(36, 26, 2)]);
    expect([on(d, 1).length, on(d, 2).length]).toEqual([4, 4]);
    expect(drawingChecks(d)).toEqual([]);
    expect(computeGutterParts(toMeasurement(d)).parts.filter((p) => p.key.startsWith("outlet.")).reduce((s, p) => s + Number(p.qty), 0)).toBe(8);
  });
  it("«Поставить» of the banner and of «Проверка чертежа» — on the storey that lacks them", () => {
    const d = draw([run("r1", [0, 0], [ft(36), 0], 1), run("r2", [0, 0], [ft(36), 0], 2)]);
    const gone = commitAuto(removeElement(d, on(d, 2)[0]!.id), d, false, O);
    const [short] = shortChains(gone, AUTO_DS_SPACING_IN);
    expect(short!.runIds).toEqual(["r2"]);
    const back = refillChain(gone, short!.runIds, O);
    expect([on(back, 1).length, on(back, 2).length]).toEqual([1, 1]);
    // a drawing by hand: storey 2 has none
    const hand: Drawing = { runs: [run("r1", [0, 0], [ft(36), 0], 1), run("r2", [0, 0], [ft(36), 0], 2)], downspouts: [ds("a", "r1", 36)] };
    const h = drawingChecks(hand).find((x) => x.code === "no_ds")!;
    const put = fixHint(hand, h, O);
    expect([on(put, 1).length, on(put, 2).length]).toEqual([1, 1]);
  });
  it("a tap with the downspout tool: the storey the canvas works on; none of its lines there — the gutter under the finger all the same", () => {
    const d: Drawing = { runs: [run("r1", [0, 0], [ft(36), 0], 1), run("r2", [0, 0], [ft(36), 0], 2), run("up", [0, 900], [ft(36), 900], 3)], downspouts: [] };
    const tap = (p: P, story: number) => addDownspout(d, "x", p, 36, DEFAULT_DS_ATTRS, undefined, { story }).downspouts[0]?.runId;
    expect(tap([120, 5], 1)).toBe("r1");
    expect(tap([120, 5], 2)).toBe("r2");
    expect(tap([120, 900], 1)).toBe("up");
    expect(tap([120, 500], 1)).toBeUndefined();
  });
});

describe("unit:gutterStoryDs — one rule of the number", () => {
  it("С3: exactly 40′ — one; 40′ 1″ — two; 56′ — two; 124′ — four", () => {
    expect([ft(40), ft(40) + 1, ft(56), ft(124)].map((L) => dsNeed(L, AUTO_DS_SPACING_IN))).toEqual([1, 2, 2, 4]);
    for (const L of [ft(40), ft(40) + 1, ft(56)]) {
      const d = draw([run("a", [0, 0], [L, 0])]);
      expect(d.downspouts, String(L)).toHaveLength(dsNeed(L, AUTO_DS_SPACING_IN));
      expect(drawingChecks(d), String(L)).toEqual([]);
      expect(shortChains(d, AUTO_DS_SPACING_IN)).toEqual([]);
    }
  });
  it("an L of 54′ + 60′: 114′ is three, no finding, no advice of the engine", () => {
    const d = draw([run("a", [0, 0], [ft(54), 0]), run("b", [ft(54), 0], [ft(54), ft(60)])]);
    expect(d.downspouts).toHaveLength(3);
    expect(drawingChecks(d)).toEqual([]);
    expect(computeGutterParts(toMeasurement(d)).advice.filter((a) => a.code === "run_long_for_downspouts")).toEqual([]);
  });
  it("by hand, 56′ with one: «Не хватает 1 из 2» → «Поставить» → two, nothing left to say; the contractor's stays where it is", () => {
    for (const at of [36, ft(28), ft(20), ft(53)]) {
      const d: Drawing = { runs: [run("a", [0, 0], [ft(56), 0])], downspouts: [ds("m", "a", at)] };
      const [h] = drawingChecks(d);
      expect(h).toMatchObject({ code: "ds_short", have: 1, need: 2 });
      const put = fixHint(d, h!, O);
      expect(put.downspouts, String(at)).toHaveLength(2);
      expect(put.downspouts[0]).toBe(d.downspouts[0]);
      expect(drawingChecks(put), String(at)).toEqual([]);
    }
  });
});

describe("unit:gutterStoryDs — round a house: at the corners, not in the middle of a wall", () => {
  it("36×26, 40×20, 60×20: every downspout `edgeIn` from a corner, a corner each", () => {
    for (const [w, h] of [[36, 26], [40, 20], [60, 20], [30, 10], [12, 8]] as const) {
      const d = draw(box(w, h));
      expect(d.downspouts, `${w}×${h}`).toHaveLength(dsNeed(ft(2 * (w + h)), AUTO_DS_SPACING_IN));
      expect(Math.max(...fromEnd(d)), `${w}×${h}`).toBeLessThanOrEqual(AUTO_DS_EDGE_IN);
      expect(drawingChecks(d), `${w}×${h}`).toEqual([]);
    }
  });
  it("100×60 wants 8 — four corners and the middles of the walls; no finding", () => {
    const d = draw(box(100, 60));
    expect(d.downspouts).toHaveLength(8);
    expect(fromEnd(d).filter((x) => x <= AUTO_DS_EDGE_IN)).toHaveLength(4);
    expect(drawingChecks(d)).toEqual([]);
  });
});

describe("unit:gutterStoryDs — the program never finds fault with what it put", () => {
  // a small generator of its own (no Math.random: the same drawings every run)
  const rnd = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  it("200 lines of 1–6 gutters, open and closed, whole and odd lengths: the number by the rule, no finding", () => {
    const next = rnd(5149);
    for (let k = 0; k < 200; k++) {
      const runs: DrawnRun[] = [];
      if (k % 2) {
        // an L-shaped house
        const w = 200 + Math.round(next() * 1000), h = 200 + Math.round(next() * 1000), a = Math.round(w * (0.3 + 0.4 * next())), b = Math.round(h * (0.3 + 0.4 * next()));
        const c: P[] = [[0, 0], [w, 0], [w, b], [a, b], [a, h], [0, h]];
        c.forEach((p, i) => runs.push(run(`g${i}`, p, c[(i + 1) % c.length]!)));
      } else {
        let p: P = [0, 0];
        for (let i = 0, m = 1 + Math.floor(next() * 6); i < m; i++) {
          const L = 30 + Math.round(next() * 900);
          const q: P = i % 2 ? [p[0], p[1] + L] : [p[0] + L, p[1]];
          runs.push(run(`g${i}`, p, q));
          p = q;
        }
      }
      const d = draw(runs);
      const total = runs.reduce((s, r) => s + runLengthIn(r), 0);
      expect(d.downspouts.length, `${k}: ${JSON.stringify(runs.map((r) => [r.a, r.b]))}`).toBe(dsNeed(total, AUTO_DS_SPACING_IN));
      expect(drawingChecks(d).map((h) => [h.code, h.lengthIn]), `${k}: ${JSON.stringify(runs.map((r) => [r.a, r.b]))}`).toEqual([]);
    }
  });
  it("a T of three arms of 26′: two, no finding", () => {
    const d = draw([run("a", [0, 0], [ft(26), 0]), run("b", [ft(26), 0], [ft(52), 0]), run("c", [ft(26), 0], [ft(26), ft(26)])]);
    expect(d.downspouts).toHaveLength(2);
    expect(drawingChecks(d)).toEqual([]);
  });
});

describe("unit:gutterStoryDs — «Передвинуть»: enough, but far", () => {
  const both: Drawing = { runs: [run("a", [0, 0], [ft(60), 0])], downspouts: [ds("x", "a", ft(60) - 36), ds("y", "a", ft(60) - 120)] };
  it("С4: 60′ with both at one end: 50′ of 40′; one moves to the other end, the number and the other one stay", () => {
    const [h] = drawingChecks(both);
    expect(h).toMatchObject({ code: "far_ds", lengthIn: ft(50), limitIn: ft(40) });
    const d = fixHint(both, h!, O);
    expect(d.downspouts).toHaveLength(2);
    expect(d.downspouts.filter((s, i) => s === both.downspouts[i])).toHaveLength(1);
    expect(drawingChecks(d)).toEqual([]);
    expect(Math.max(...fromEnd(d))).toBeLessThanOrEqual(120);
  });
  it("the estimate has the same parts before and after the move", () => {
    const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;
    expect(parts(fixHint(both, drawingChecks(both)[0]!, O))).toEqual(parts(both));
  });
  it("an outlet with no pipe is not moved: its water falls on the gutter below — no fix is offered", () => {
    const d: Drawing = { ...both, downspouts: both.downspouts.map((s) => ({ ...s, outletOnly: true as const })) };
    const h = drawingChecks(d).find((x) => x.code === "far_ds")!;
    expect(fixHint(d, h, O)).toBe(d);
  });
  it("round a house with four at one corner: all by the rule, the ids kept", () => {
    const d: Drawing = { runs: box(36, 26), downspouts: [40, 80, 120, 160].map((x, i) => ds(`d${i}`, "s1w0", x)) };
    const h = drawingChecks(d).find((x) => x.code === "far_ds")!;
    const m = fixHint(d, h, O);
    expect(m.downspouts.map((s) => s.id)).toEqual(d.downspouts.map((s) => s.id));
    expect(drawingChecks(m)).toEqual([]);
  });
});

describe("unit:gutterStoryDs — what is saved does not change by itself", () => {
  // a house as the program left it before #5149: the middles of the walls, storey 2 with none of its own
  const old: Drawing = {
    runs: [...box(36, 26, 1), ...box(36, 26, 2)].map((r) => ({ ...r, attrs: { ...r.attrs, dsAuto: true as const } })),
    downspouts: [ds("o1", "s1w0", ft(18), { auto: true }), ds("o2", "s1w2", ft(18), { auto: true }), ds("o3", "s1w1", ft(13), { auto: true }), ds("o4", "s1w3", ft(13), { auto: true })],
  };
  it("С5: opened and saved: the same rows; an edit elsewhere leaves this house alone", () => {
    const back = fromElements(toElements(old, "m"));
    // (reading fills the mount's default, as before — read again, nothing else appears)
    expect(toElements(fromElements(toElements(back, "m")), "m")).toEqual(toElements(back, "m"));
    expect(back.downspouts.map((s) => [s.id, s.runId, s.atIn])).toEqual(old.downspouts.map((s) => [s.id, s.runId, s.atIn]));
    expect(commitAuto(back, back, false, O)).toBe(back);
    const more = commitAuto({ ...old, runs: [...old.runs, run("shed", [ft(80), 0], [ft(90), 0])] }, old, false, O);
    expect(more.downspouts.slice(0, 4)).toEqual(old.downspouts);
    expect(more.downspouts).toHaveLength(5);
  });
  it("it is said, not done: storey 2 lacks its four", () => {
    expect(shortChains(old, AUTO_DS_SPACING_IN).map((c) => [c.have, c.need])).toEqual([[0, 4]]);
    // «Поставить» for storey 2 moves nothing on storey 1
    const put = refillChain(old, shortChains(old, AUTO_DS_SPACING_IN)[0]!.runIds, O);
    expect(on(put, 1)).toEqual(old.downspouts);
    expect(on(put, 2)).toHaveLength(4);
  });
  it("a long path left as it is before #5149 is not asked about again as a lack", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [ft(60), 0], 1, { checkOk: ["far_ds:a:5"] })], downspouts: [ds("x", "a", ft(57))] };
    expect(waterPath(waterChains(d.runs)[0]!, d.downspouts)!.pathIn).toBe(ft(57));
    expect(drawingChecks(d)).toEqual([]);
  });
});

describe("unit:gutterStoryDs — the words: what is wrong, what it threatens", () => {
  const say = (dict: object, d: Drawing) => hintText(((key: string, p?: Record<string, string | number>) => ((dict as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(p?.[k] ?? ""))) as never, drawingChecks(d)[0]!, d, "ftin").title;
  const far: Drawing = { runs: [run("a", [0, 0], [ft(60), 0])], downspouts: [ds("x", "a", ft(60) - 1), ds("y", "a", ft(55))] };
  it("«Воде далеко до слива: 55′ (норма 40′), возможен перелив» — in every language with both numbers", () => {
    expect(say(ru, far)).toBe("Воде далеко до слива: 55′ (норма 40′), возможен перелив");
    for (const dict of [en, es]) expect(say(dict, far)).toMatch(/55′.*40′/);
  });
  it("the number: «Не хватает downspout: 1 из 2, возможен перелив»", () => {
    const d = { ...far, downspouts: far.downspouts.slice(0, 1) };
    expect(say(ru, d)).toBe("Не хватает downspout: 1 из 2, возможен перелив");
    for (const dict of [en, es]) expect(say(dict, d)).toMatch(/1 .* 2/);
  });
});
