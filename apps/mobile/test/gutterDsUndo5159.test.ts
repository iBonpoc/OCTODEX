/**
 * #5159, the second review: «Вернуть» on the toasts about downspouts. The canvas here is the real one's order (`DrawScreen.commit`): the pass,
 * `dsStep`, `dsSeries`, then `withSeq` — the numbered drawing is made of new objects. Each «Вернуть» takes back its own step only, from the
 * drawing as it is now; what the person moved since stays; none is lost under another line's toast; a refusal is remembered.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { AUTO_DS_EDGE_IN, commitAuto, fixHint, refillChain, shortChains } from "../src/modules/gutters/canvas/autoDs";
import { drawingChecks as drawingChecksBy } from "../src/modules/gutters/canvas/checks";
import { dsSeries, dsStep, takeBackAll, takeBackDs, type DsStep } from "../src/modules/gutters/canvas/dsUndo";
import { moveDs, removeElement, setLength } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { withSeq } from "../src/modules/gutters/canvas/seq";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";

// a company of 40 ft a downspout (the rule by default until #5445; the default of 50 — gutterCounts5445.test.ts)
const AUTO_DS_SPACING_IN = 40 * 12;
const drawingChecks = (d: Parameters<typeof drawingChecksBy>[0], ft = 40, ...rest: [kept?: boolean]) => drawingChecksBy(d, ft, ...rest);

const ft = (n: number) => n * 12;
const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
let n = 0;
const O = { spacingIn: AUTO_DS_SPACING_IN, edgeIn: AUTO_DS_EDGE_IN, attrs: DEFAULT_DS_ATTRS, newId: () => `ds${++n}` };
const places = (d: Drawing) => d.downspouts.map((x) => `${x.id}@${x.runId}:${x.atIn}`).sort();
const off = (d: Drawing) => d.runs.reduce((s, r) => s + (Number(r.attrs.dsAutoOff) || 0), 0);

/** the canvas with its toasts, the newest first */
class Canvas {
  now: Drawing;
  toasts: DsStep[][] = [];
  constructor(d: Drawing = { runs: [], downspouts: [] }) { this.now = withSeq(d, { runs: [], downspouts: [] }); }
  edit(made: Drawing): this {
    const prev = this.now, next = commitAuto(made, prev, false, O), step = dsStep(prev, made, next);
    if (step) { const steps = dsSeries(this.toasts[0] ?? [], step); this.toasts = steps.length > 1 ? [steps, ...this.toasts.slice(1)] : [steps, ...this.toasts]; }
    this.now = withSeq(next, prev);
    return this;
  }
  add(r: DrawnRun) { return this.edit({ ...this.now, runs: [...this.now.runs, r] }); }
  len(id: string, inches: number) { return this.edit(setLength(this.now, id, inches)); }
  back(i = 0) { const [steps] = this.toasts.splice(i, 1); this.now = withSeq(takeBackAll(this.now, steps!, O.spacingIn), this.now); return this; }
}
const kinds = (c: Canvas) => c.toasts.map((t) => t.map((s) => s.kind));

describe("unit:gutterDsUndo5159 — «Вернуть» from the drawing as it is now", () => {
  it("fewer (60′ → 30′), then another line drawn: the one taken off comes back, the new line stays with its own", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(60), 0]));
    c.len("a", ft(30));
    expect([kinds(c), c.now.downspouts.length]).toEqual([[["off"]], 1]);
    c.add(run("b", [0, 900], [ft(20), 900])).back();
    expect(c.now.runs.map((r) => r.id)).toEqual(["a", "b"]);
    expect(["a", "b"].map((id) => c.now.downspouts.filter((x) => x.runId === id).length)).toEqual([2, 1]);
    expect(c.now.downspouts.every((x) => x.atIn <= ft(30))).toBe(true);
  });
  it("…its gutter deleted since — nothing to put it on; taken back twice — the same drawing", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(60), 0])).len("a", ft(30));
    const step = c.toasts[0]![0]!;
    const gone = removeElement(c.now, "a");
    expect(takeBackDs(gone, step, O.spacingIn)).toBe(gone);
    const once = takeBackDs(c.now, step, O.spacingIn);
    expect(takeBackDs(once, step, O.spacingIn)).toBe(once);
  });
});

describe("unit:gutterDsUndo5159 — no «Вернуть» is lost", () => {
  it("two lines made longer one after the other: two toasts, each takes back its own, in either order", () => {
    for (const order of [[0, 0], [1, 0]]) {
      const c = new Canvas().add(run("a", [0, 0], [ft(36), 0])).add(run("b", [0, 900], [ft(36), 900]));
      const was = places(c.now);
      c.len("a", ft(60)).len("b", ft(60));
      expect([kinds(c), c.now.downspouts.length]).toEqual([[["put"], ["put"]], 4]);
      c.back(order[0]);
      const left = order[0] === 0 ? "b" : "a";
      expect(c.now.downspouts.filter((x) => x.runId === left)).toHaveLength(1);
      expect(c.now.downspouts).toHaveLength(3);
      c.back(order[1]);
      expect(c.now.downspouts.map((x) => x.id)).toEqual(was.map((x) => x.split("@")[0]));
    }
  });
  it("one line, taken off and then put: two toasts, not one", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(60), 0])).len("a", ft(30)).len("a", ft(70));
    expect(kinds(c)).toEqual([["put"], ["off"]]);
  });
  it("a house wall by wall: one toast, its «Вернуть» takes back all it stands for — one downspout, four walls", () => {
    const p: P[] = [[0, 0], [ft(36), 0], [ft(36), ft(26)], [0, ft(26)]];
    const c = new Canvas();
    p.forEach((a, i) => c.add(run(`w${i}`, a, p[(i + 1) % 4]!)));
    expect([kinds(c), c.now.downspouts.length]).toEqual([[["put", "put", "put"]], 4]);
    c.back();
    expect([c.now.runs.length, c.now.downspouts.length, off(c.now)]).toEqual([4, 1, 3]);
    expect(shortChains(c.now, O.spacingIn)).toMatchObject([{ have: 1, need: 4 }]);
  });
});

describe("unit:gutterDsUndo5159 — the moved ones go back, the person's own stay", () => {
  /** a line whose automatic downspouts the pass moves when it adds one: 40′ + 44′, then longer */
  const moving = () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(20), 0])).add(run("b", [ft(20), 0], [ft(20), ft(30)])).add(run("c", [ft(20), ft(30)], [ft(50), ft(30)]));
    c.toasts = [];
    return c;
  };
  it("«Downspout стало N»: put ones off, moved ones where they stood after the edit", () => {
    let moved = 0;
    for (const id of ["a", "b", "c"]) for (const L of [40, 55, 70, 90, 120]) {
      const c = moving().len(id, ft(L));
      if (!c.toasts.length) continue;
      const { was, next } = c.toasts[0]![0]!;
      moved += next.downspouts.filter((x) => { const w = was.downspouts.find((y) => y.id === x.id); return w && (w.atIn !== x.atIn || w.runId !== x.runId); }).length;
      c.back();
      expect(places(c.now), `${id} ${L}`).toEqual(places(was));
    }
    expect(moved).toBeGreaterThan(0); // else the test says nothing
  });
  it("one the person moved since stays where he put it — a moved one and a put one", () => {
    const c = moving().len("c", ft(90));
    const { was, next } = c.toasts[0]![0]!;
    const shifted = next.downspouts.find((x) => { const w = was.downspouts.find((y) => y.id === x.id); return w && (w.atIn !== x.atIn || w.runId !== x.runId); })!;
    const put = next.downspouts.find((x) => !was.downspouts.some((y) => y.id === x.id))!;
    for (const x of [shifted, put]) {
      const r = c.now.runs.find((y) => y.id === x.runId)!;
      const u = [Math.sign(r.b[0] - r.a[0]), Math.sign(r.b[1] - r.a[1])] as const;
      const to = x.atIn > 60 ? x.atIn - 50 : x.atIn + 50;
      const now = moveDs(c.now, x.id, [r.a[0] + u[0] * to, r.a[1] + u[1] * to]);
      const his = now.downspouts.find((y) => y.id === x.id)!;
      expect(his.atIn).toBe(to);
      expect(takeBackDs(now, { was, next }, O.spacingIn).downspouts.find((y) => y.id === x.id)).toBe(his);
    }
  });
  it("«Поставить downspout» of a finding: numbered by the canvas, taken back — every place and mark as before", () => {
    // 100′ of the program: three, one taken off by hand
    const c = new Canvas().add(run("a", [0, 0], [ft(100), 0]));
    c.edit(removeElement(c.now, c.now.downspouts[1]!.id));
    const before = c.now;
    const next = fixHint(before, { code: "ds_short", runIds: ["a"] }, O);
    expect([before.downspouts.length, next.downspouts.length, off(before), off(next)]).toEqual([2, 3, 1, 0]);
    const back = takeBackDs(withSeq(next, before), { was: before, next }, O.spacingIn);
    expect([places(back), off(back)]).toEqual([places(before), 1]);
  });
});

describe("unit:gutterDsUndo5159 — a refusal is remembered as one taken off by hand", () => {
  it("36′ → 60′, «Вернуть», then 62′: not put again, nothing said; 85′ wants one more — put", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(36), 0])).len("a", ft(60)).back();
    expect([c.now.downspouts.length, off(c.now)]).toEqual([1, 1]);
    c.len("a", ft(62));
    expect([c.now.downspouts.length, c.toasts.length]).toEqual([1, 0]);
    c.len("a", ft(85));
    expect([c.now.downspouts.length, kinds(c)]).toEqual([2, [["put"]]]);
  });
  it("the same as `removeElement`; «Поставить» of the banner puts it again and forgets", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(36), 0])).len("a", ft(60));
    const put = c.toasts[0]![0]!.next.downspouts.at(-1)!.id;
    const hand = removeElement(c.now, put);
    c.back();
    expect([places(c.now).length, off(c.now)]).toEqual([places(hand).length, off(hand)]);
    const again = refillChain(c.now, ["a"], O);
    expect([again.downspouts.length, off(again)]).toEqual([2, 0]);
  });
  it("made shorter in between: counted no more than the rule would put", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(36), 0])).len("a", ft(60));
    const { was, next } = c.toasts[0]![0]!;
    const short = setLength(c.now, "a", ft(30)); // 1 is enough, 2 stand
    const back = takeBackDs(short, { was, next }, O.spacingIn);
    expect([back.downspouts.length, off(back)]).toEqual([1, 0]);
  });
  it("a length typed wrong, «Вернуть», the right length again: the only downspout stays (the count never takes off one that stands)", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(36), 0]));
    const own = c.now.downspouts[0]!.id;
    c.len("a", ft(60)).back();
    expect([c.now.downspouts.length, off(c.now)]).toEqual([1, 1]);
    for (const l of [36, 35, 20]) expect(c.len("a", ft(l)).now.downspouts.map((x) => x.id)).toEqual([own]);
    // longer again than one is enough for: the refusal still holds, nothing is put
    expect(c.len("a", ft(60)).now.downspouts).toHaveLength(1);
    // more than the refused one is wanted: the rest is put
    expect(c.len("a", ft(100)).now.downspouts).toHaveLength(2);
  });
  it("three walls drawn, «Вернуть», the exact lengths typed: never without a downspout, no more than the length wants", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(36), 0])).add(run("b", [ft(36), 0], [ft(36), ft(26)])).add(run("c", [ft(36), ft(26)], [0, ft(26)]));
    c.back();
    expect([c.now.downspouts.length, off(c.now)]).toEqual([1, 2]);
    for (const [id, l] of [["a", 30], ["b", 20], ["c", 28], ["a", 5], ["c", 5]] as const) expect(c.len(id, ft(l)).now.downspouts).toHaveLength(1);
  });
  it("taken off by hand, then made shorter: what stands stays while the length wants it; more than it wants — comes off", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(110), 0]));
    c.edit(removeElement(c.now, c.now.downspouts[0]!.id));
    expect([c.now.downspouts.length, off(c.now)]).toEqual([2, 1]);
    expect(c.len("a", ft(70)).now.downspouts).toHaveLength(2);
    expect(c.len("a", ft(36)).now.downspouts).toHaveLength(1);
  });
  it("lines joined (the counts of the old lines go to 0): «Вернуть» brings the counts back, not twice", () => {
    const c = new Canvas().add(run("a", [0, 0], [ft(36), 0])).add(run("b", [ft(56), 0], [ft(92), 0]));
    for (const id of ["a", "b"]) c.edit(removeElement(c.now, c.now.downspouts.find((x) => x.runId === id)!.id));
    expect([c.now.downspouts.length, off(c.now)]).toEqual([0, 2]);
    c.add(run("j", [ft(36), 0], [ft(56), 0]));
    expect([c.now.downspouts.length, off(c.now)]).toEqual([3, 0]);
    c.back();
    expect([c.now.downspouts.length, off(c.now)]).toEqual([0, 3]);
    expect(c.len("j", ft(21)).now.downspouts).toHaveLength(0);
  });
  it("by hand, not of the program: «Поставить» and «Вернуть» — as it was, no count", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [ft(56), 0])], downspouts: [ds("m", "a", 36)] };
    const next = fixHint(d, drawingChecks(d)[0]!, O);
    const back = takeBackDs(withSeq(next, d), { was: d, next }, O.spacingIn);
    expect([places(back), off(back)]).toEqual([places(d), 0]);
  });
});
