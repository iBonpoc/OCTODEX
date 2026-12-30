/**
 * #5522, second review: a downspout put back comes back as IT went — at its price, with its discount and what was kept for its materials — whatever else was
 * put on and taken off meanwhile. So the work as signed again is $0 in all documents together. `CHAINS=5000 SEED=3` — more of them.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { DB } from "../src/data/types";
import type { Drawing } from "../src/modules/gutters/geometry";
import { gutterSignedChange } from "../src/modules/gutters/signedChange";
import { agree, drain, edit, house, key, make, NINE, NO_LABOR, run, TAX, TEN, world } from "./support/signedHouse";

/** the signed nine and two put on later: «d9», «d10» */
const WORLD = { tax: TAX, discount: TEN };
const of = (all: Drawing, ids: Iterable<string>): Drawing => { const on = new Set(ids); return { ...all, downspouts: all.downspouts.filter((x) => on.has(x.id)) }; };
const SIGNED = NINE.downspouts.map((x) => x.id);
/** gutters of other lengths: feet more or less than drawn; a gutter that is off takes its downspout along */
const long = (d: Drawing, feet: Map<string, number>, off: ReadonlySet<string>): Drawing => ({
  ...d, runs: d.runs.filter((x) => !off.has(x.id)).map((x) => (feet.get(x.id) ? { ...x, b: [x.b[0] + feet.get(x.id)! * 12, x.b[1]] as typeof x.b } : x)), downspouts: d.downspouts.filter((x) => !off.has(x.runId)) });
/** steps by what goes («-d2», «-r2») and what comes («+d9»), «r2=10» — the gutter is 10 ft longer than signed; each agreed before the next; `keep` — left for the materials */
type Step = { move: string; keep?: number };
const walk = (start: DB, all: Drawing, signed: string[], steps: Step[]) => {
  let db = start, on = new Set(signed), before = of(all, on);
  const feet = new Map<string, number>(), noRun = new Set<string>();
  const docs: number[] = [], lines: number[] = [], states: string[][] = [];
  for (const { move, keep } of steps) {
    on = new Set(on);
    for (const m of move.split(" ")) {
      const id = m.slice(1), eq = /^(r\d+)=(-?\d+)$/.exec(m);
      if (eq) feet.set(eq[1]!, Number(eq[2]));
      else if (id[0] === "r") (m[0] === "-" ? noRun.add(id) : noRun.delete(id));
      else if (m[0] === "-") on.delete(id); else on.add(id);
    }
    const now = long(of(all, on), feet, noRun), step = [edit(now, before)];
    // nothing to agree on: no document
    const g = gutterSignedChange(db, "J", step, { keepCents: keep ?? 0 });
    if (g?.lines.length) { run(db, step, { keepCents: keep ?? 0 }); db = agree(db, g); }
    docs.push(g?.amountCents ?? 0);
    lines.push(g?.lines.length ?? 0);
    states.push([...on, ...[...feet].filter(([, f]) => f > 0).map(([id]) => `${id}+`)].sort());
    before = now;
  }
  return { db, docs, states, sum: docs.reduce((a, x) => a + x, 0) };
};
const S = (...moves: (string | [string, number])[]): Step[] => moves.map((m) => (typeof m === "string" ? { move: m } : { move: m[0], keep: m[1] }));

describe("unit:gutterSignedChains5522 — which one came back", () => {
  const w = () => world({ settings: WORLD }), all = house(11);
  it("the review's chain: +D10, −D3, −D10, +D3 — $0; the last two in one edit — $0", () => {
    expect(walk(w(), all, SIGNED, S("+d9", "-d3", "-d9", "+d3")).docs).toEqual([16317, -14685, -16317, 14685]);
    expect(walk(w(), all, SIGNED, S("+d9", "-d3", "-d9 +d3")).docs).toEqual([16317, -14685, -1632]);
  });
  it("…with $50 kept of D3", () => {
    const x = walk(w(), all, SIGNED, S("+d9", ["-d3", 5000], "-d9", "+d3"));
    expect([x.docs, x.sum]).toEqual([[16317, -9173, -16317, 9173], 0]);
    expect(walk(w(), all, SIGNED, S("+d9", ["-d3", 5000], "-d9 +d3")).sum).toBe(0);
    // kept of the added one: it goes back with that one, not with D3
    const y = walk(w(), all, SIGNED, S("+d9", "-d3", ["-d9", 5000], "+d3", "+d9", "-d9"));
    expect(y.docs[3]).toBe(14685);
    expect(y.sum).toBe(0);
  });
  it("a gutter made 10 ft longer, D3 off, the 10 ft off again: the 10 ft come off at what they came on for — D3's money is off, not a cent more", () => {
    const x = walk(w(), all, SIGNED, S("r5=10", "-d3", "r5=0", "+d3"));
    expect(x.docs[2]).toBe(-x.docs[0]!);
    expect([x.docs[1], x.docs[3], x.sum]).toEqual([-14685, 14685, 0]);
    // …another gutter made shorter is a signed one: with the discount
    const y = walk(w(), all, SIGNED, S("r5=10", "r6=-10", "r5=0", "r6=0"));
    expect(y.docs[1]).toBe(-Math.round(y.docs[0]! * 0.9));
    expect([y.docs[2], y.docs[3]]).toEqual([-y.docs[0]!, -y.docs[1]!]);
    // …and the gutter itself taken off: with the 10 ft it was given
    const z = walk(w(), all, SIGNED, S("r5=10", "-d3", "-r5", "+r5 r5=0", "+d3"));
    expect(Math.abs(z.sum)).toBeLessThanOrEqual(1);
    expect(z.docs[2]).toBe(-z.docs[0]! + walk(w(), all, SIGNED, S("-r5")).docs[0]!);
  });
  it("$50 kept of a downspout that was added since: the work as signed again, the $50 and its tax stay", () => {
    expect(walk(w(), all, SIGNED, S("+d9", ["-d9", 5000])).sum).toBe(5512);
    expect(walk(w(), all, SIGNED, S("+d9", "-d3", ["-d9", 5000], "+d3")).sum).toBe(5512);
  });
  it("D10 in the place of D3 for $0, D3 back beside it, D10 off — in any order", () => {
    for (const steps of [S("-d3 +d9", "-d9", "+d3"), S("-d3 +d9", "+d3", "-d9"), S("-d3 +d9", "-d9 +d3"), S("-d3 +d9", ["-d5", 5000], "+d3", "+d5", "-d9"), S("-d3 +d9", "-d9", "+d9", "+d3", "-d9")]) {
      const x = walk(w(), all, SIGNED, steps);
      expect([x.docs[0], Math.abs(x.sum) <= 1], JSON.stringify([steps, x.docs])).toEqual([0, true]);
    }
  });
  it("two off by one change, one of them back: the money of that one; another kind of it — its own parts", () => {
    const kinds = house(11, { 3: drain }), db = world({ settings: WORLD, lines: make(of(kinds, SIGNED)), signed: { m: of(kinds, SIGNED) } });
    const x = walk(db, kinds, SIGNED, S("-d3", "+d3", "-d3 -d5", "+d5", "+d3"));
    expect(x.docs[1]).toBe(-x.docs[0]!);
    expect(x.docs[3]).toBe(14685);
    expect(Math.abs(x.sum)).toBeLessThanOrEqual(1);
  });
  it("fewer elbows were signed than are drawn, or more: nobody pays for what was not taken off", () => {
    for (const q of ["5", "30"]) {
      const db = world({ settings: { tax: TAX }, lines: make(NINE).map((l) => (/part=elbow/.test(key(l)) ? { ...l, quantity: q } : l)) });
      const x = walk(db, all, SIGNED, S("-d1", "-d2", "-d3", "+d3", "+d2", "+d1"));
      expect(x.sum, q).toBe(0);
      expect([x.docs[3], x.docs[4], x.docs[5]], q).toEqual([-x.docs[2]!, -x.docs[1]!, -x.docs[0]!]);
      expect(Math.abs(walk(db, all, SIGNED, S(SIGNED.map((i) => `-${i}`).join(" "), SIGNED.map((i) => `+${i}`).join(" "))).sum)).toBeLessThanOrEqual(1);
    }
  });
  it("it is not known how it went — said at the line: taken off without the client before the first change; a change that does not name the thing", () => {
    const now = of(all, SIGNED), before = of(all, SIGNED.filter((i) => i !== "d3"));
    // …and he paid for it: nothing to add
    const g = gutterSignedChange(w(), "J", [edit(of(all, [...SIGNED, "d9"]), before)])!;
    expect(g.drifted).toBe(true);
    expect(g.checks.every((c) => c.why === "how_it_went")).toBe(true);
    expect(g.amountCents).toBe(16317);
    const start = w(), one = run(start, [edit(before, now)]);
    const bare = agree(start, { ...one, lines: one.lines.map((l) => (l.made?.role === "part" ? { ...l, made: { ...l.made, own: undefined } } : l)) });
    const back = run(bare, [edit(now, before)]);
    expect(back.amountCents).toBe(14685);
    expect(back.checks.length).toBeGreaterThan(0);
    expect(back.checks.every((c) => c.why === "how_it_went")).toBe(true);
    // known — nothing to look at
    expect(run(agree(start, one), [edit(now, before)]).checks).toEqual([]);
  });
});

describe("unit:gutterSignedChains5522 — any chain back to what was signed", () => {
  const N = Number(process.env.CHAINS ?? 240);
  let seed = Number(process.env.SEED ?? 1) * 7919;
  const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  // four gutters: the count is of seconds
  const small = (more: Parameters<typeof house>[1]) => { const d = house(6, more); return { ...d, runs: d.runs.slice(0, 6) } as Drawing; };
  const FIRST = ["d0", "d1", "d2", "d3"], ADDED = ["d4", "d5"];
  it(`${N} chains of 3–6 changes: $0 in all, a cent a document at most; with less than signed the client never pays more than signed`, () => {
    for (let i = 0; i < N; i++) {
      const kind = () => (r(4) ? {} : r(2) ? drain : { size: "3x4" as const });
      const all = small(Object.fromEntries([1, 2, 3, 4, 5].map((k) => [k, kind()]))), signed = of(all, FIRST);
      const typed = r(4) ? null : String(1 + r(20));
      const lines = make(signed).map((l) => (typed && /part=elbow/.test(key(l)) ? { ...l, quantity: typed } : l));
      const settings = { tax: [TAX, NO_LABOR, undefined][r(3)], discount: [null, TEN, { kind: "pct" as const, value: "0.0733" }, { kind: "fixed" as const, cents: 10000 }][r(4)] };
      const db = world({ settings: JSON.parse(JSON.stringify(settings)), lines, signed: { m: signed } });
      const on = new Set(FIRST), steps: Step[] = [], len = 3 + r(4), flip = (id: string) => { const was = on.has(id); if (was) on.delete(id); else on.add(id); return `${was ? "-" : "+"}${id}`; };
      const ids = ["d1", "d2", "d3", ...ADDED], feet = new Map<string, number>();
      const stretch = (id: string, f = [0, 5, 10, -10][r(4)]!) => { feet.set(id, f); return `${id}=${f}`; };
      for (let k = 1; k < len; k++) {
        const pick = [...new Set(Array.from({ length: 1 + r(3) }, () => ids[r(ids.length)]!))];
        const len2 = r(3) ? [] : [stretch(`r${r(4)}`)];
        const move = [...pick.map(flip), ...len2].join(" ");
        // what is kept of a downspout ADDED since and taken off (or of a gutter's added feet) is the client's to pay also when the work is as signed: only of the signed ones here
        steps.push({ move, ...(r(2) || len2.length || ADDED.some((x) => move.includes(`-${x}`)) ? {} : { keep: 1 + r(9000) }) });
      }
      const left = [...FIRST.filter((id) => !on.has(id)), ...ADDED.filter((id) => on.has(id))];
      const back = [...feet].filter(([, f]) => f).map(([id]) => `${id}=0`);
      if (left.length || back.length) steps.push({ move: [...left.map(flip), ...back].join(" ") });
      const x = walk(db, all, FIRST, steps), what = JSON.stringify({ i, steps, docs: x.docs, settings, typed, kinds: all.downspouts.map((d) => [d.id, d.bottom, d.size]) });
      expect(Math.abs(x.sum), what).toBeLessThanOrEqual(steps.length);
      x.states.forEach((s, k) => { if (s.every((id) => FIRST.includes(id))) expect(x.docs.slice(0, k + 1).reduce((a, c) => a + c, 0), `${k} ${what}`).toBeLessThanOrEqual(k + 1); });
    }
  }, 120_000);
});
