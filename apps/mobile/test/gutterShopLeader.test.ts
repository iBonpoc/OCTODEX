/**
 * #1374 п.3: the check before saving catches a leader through a line. A tag's leader (an end cap, a miter, a downspout) may
 * cross no corner's arc and no other leader: through the arc it reads as pointing at the arc, and two crossed leaders do
 * not say which tag is whose. A leader across a gutter's wall or a dimension's line is fine — it points at a part on the
 * gutter, as on any shop drawing.
 */
import { describe, expect, it } from "vitest";
import { shopSheets } from "@/modules/gutters/view/shop";
import { Sheet, type Part, type Pt } from "@/modules/gutters/view/shop/sheet";
import { HARD, REF, ctxOf } from "./gutterShopFixture";

const sheet = () => new Sheet(11, 17, 0.375);
/** the leader of a tag, as the plan draws it */
const leader = (p: Part, a: Pt, b: Pt) => p.line(a, b, { leader: true } as object);

describe("the check before saving: a leader through a line (#1374 п.3)", () => {
  it("a tag's leader through a corner's arc — a problem", () => {
    const s = sheet();
    s.draw("angle at 1-1", (p) => p.arc([3, 3], 0.5, 0, 90));
    s.draw("miter 1-1", (p) => leader(p, [3, 3], [4, 4]));
    expect(s.problems()).toEqual(["arc of angle at 1-1 × leader of miter 1-1"]);
  });
  it("two leaders crossing — a problem", () => {
    const s = sheet();
    s.draw("cap 2-3", (p) => leader(p, [2, 2], [3, 3]));
    s.draw("miter 2-2", (p) => leader(p, [2, 3], [3, 2]));
    expect(s.problems()).toEqual(["leader of cap 2-3 × leader of miter 2-2"]);
  });
  it("a leader across a gutter's wall or a dimension's line, or touching the arc's end — no problem", () => {
    const s = sheet();
    s.draw("run 1", (p) => p.poly([[1, 2], [6, 2]]));
    s.draw("dim 1-1", (p) => p.line([1, 2.5], [6, 2.5]));
    s.draw("DS1 tag", (p) => leader(p, [3, 1.5], [3, 3]));
    s.draw("angle at 1-2", (p) => p.arc([8, 3], 0.5, 0, 90));
    s.draw("miter 1-2", (p) => leader(p, [8.5, 3], [9.5, 3]));
    expect(s.problems()).toEqual([]);
  });
  it("a leader through a downspout's outlet on the gutter — a problem: it reads as pointing at the outlet", () => {
    const s = sheet();
    s.draw("DS1 outlet", (p) => p.mark([[2.9, 1.9], [3.1, 1.9], [3.1, 2.1], [2.9, 2.1]]));
    s.draw("miter 1-1", (p) => leader(p, [2, 1.5], [4, 2.5]));
    expect(s.problems()).toEqual(["DS1 outlet × leader of miter 1-1"]);
    // the outlet's own tag: its leader starts there
    const t = sheet();
    t.draw("DS1 outlet", (p) => p.mark([[2.9, 1.9], [3.1, 1.9], [3.1, 2.1], [2.9, 2.1]], "DS1 tag"));
    t.draw("DS1 tag", (p) => leader(p, [3.05, 2.05], [4, 3]));
    expect(t.problems()).toEqual([]);
  });
  it("a leader along a gutter's wall — a problem: it reads as pointing at the wall's far end", () => {
    const s = sheet();
    s.draw("run 2", (p) => p.poly([[5, 2], [5, 4]]));
    s.draw("miter 2-2", (p) => leader(p, [5, 4.04], [5, 1.5]));
    expect(s.problems()).toEqual(["line of run 2 along leader of miter 2-2"]);
  });
  it("a label is put where its leader crosses nothing", () => {
    const s = sheet();
    s.draw("angle at 1-1", (p) => p.arc([3, 3], 0.5, 0, 90));
    const got = s.place("miter 1-1", [(p) => leader(p, [3, 3], [4, 4]), (p) => leader(p, [3, 3], [2, 2])]);
    expect([s.notes, s.problems(), got.segs[0]!.b]).toEqual([[], [], [2, 2]]);
  });
});

/** the leaders and arcs of a sheet by its parts' names: the same on the code before the fix */
const isTag = (w: string) => /^(cap |miter |DS\d+ tag)/.test(w), isArc = (w: string) => w.startsWith("angle at ");
const crossIn = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0]! * q[1]! - r[1]! * q[0]!;
  if (Math.abs(den) < 1e-12) return false;
  const w = [c[0] - a[0], c[1] - a[1]], t = (w[0]! * q[1]! - w[1]! * q[0]!) / den, u = (w[0]! * r[1]! - w[1]! * r[0]!) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
};
/** a leader along a line: parallel, near, sharing a stretch */
const along = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const dist = (v: Pt) => Math.abs(u[0]! * (v[1] - a[1]) - u[1]! * (v[0] - a[0])), at = (v: Pt) => (v[0] - a[0]) * u[0]! + (v[1] - a[1]) * u[1]!;
  return dist(c) < 0.03 && dist(d) < 0.03 && Math.min(L, Math.max(at(c), at(d))) - Math.max(0, Math.min(at(c), at(d))) > 0.03;
};
/** the leader of a tag: the one line of its part (the plan draws a tag as a leader, a ring or a hexagon, a letter) */
const leaderOf = (p: Part) => p.segs[0]!;
/** an outlet's square on the plan, from its drawing (it is a ghost: no line, no shape of its own on the old code) */
const outletBox = (s: Sheet, p: Part): [Pt, Pt] | null => {
  const m = p.svg.join("").match(/<polygon points="([\d.]+),([\d.]+) ([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/);
  if (!m) return null;
  const px = 96, X = (v: string) => Number(v) / px, Y = (v: string) => s.h - Number(v) / px;
  const xs = [X(m[1]!), X(m[3]!), X(m[5]!)], ys = [Y(m[2]!), Y(m[4]!), Y(m[6]!)];
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
};
const throughBox = (a: Pt, b: Pt, [lo, hi]: [Pt, Pt]) => {
  for (let k = 1; k < 40; k++) { const t = k / 40, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (x > lo[0] && x < hi[0] && y > lo[1] && y < hi[1]) return true; }
  return false;
};
function crossings(s: Sheet): string[] {
  const out: string[] = [];
  for (const p of s.parts) if (isTag(p.what)) {
    const g = leaderOf(p);
    for (const o of s.parts) {
      if (o === p) continue;
      if ((isArc(o.what) || (isTag(o.what) && o.what > p.what)) && o.segs.some((h) => crossIn(g.a, g.b, h.a, h.b))) out.push(`${p.what} × ${o.what}`);
      if (o.segs.some((h) => along(g.a, g.b, h.a, h.b))) out.push(`${p.what} along ${o.what}`);
      const box = / outlet$/.test(o.what) && !p.what.startsWith(o.what.replace(/ outlet$/, " ")) ? outletBox(s, o) : null;
      if (box && throughBox(g.a, g.b, box)) out.push(`${p.what} through ${o.what}`);
    }
  }
  return [...new Set(out)];
}

describe("the plans: no tag's leader through a corner's arc, another leader, an outlet, or along a line (#1374 п.3)", () => {
  for (const [name, d] of [["the reference job", REF], ["the hard measurement", HARD]] as const)
    for (const lang of ["en", "ru", "es"] as const)
      it(`${name}, ${lang}`, () => {
        const set = shopSheets(d, ctxOf(d, lang));
        expect(set.drawings.flatMap((s) => crossings(s))).toEqual([]);
        expect(set.problems).toEqual([]);
      });
});
