/**
 * «Чертёж по фото» (#3557, spec 83 §5.4): the plan under the drawing is pale enough that every drawing colour (the node and the four
 * storeys) stays ≥ 3:1 at the worst point — over the plan's white paper and over its black ink — in both themes; and not paler than needed
 * (the next step up, +0.05, would break it), so the plan is as visible as the rule allows.
 */
import { describe, expect, it } from "vitest";
import { drawing, themes } from "../src/index";

const rgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.replace("#", "").slice(i, i + 2), 16));
const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c: number[]) => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** the least contrast of a drawing colour over the plan at this opacity, on the theme's canvas */
function worst(t: "light" | "dark", o: number) {
  const th = themes[t];
  const bg = rgb(th.bg);
  let w = Infinity;
  for (const paper of [[255, 255, 255], [0, 0, 0]]) {
    const under = bg.map((c, i) => c * (1 - o) + paper[i]! * o);
    for (const c of [th.drawing.node, ...th.drawing.story]) w = Math.min(w, ratio(rgb(c), under));
  }
  return w;
}

describe("drawing.underlayOpacity — the plan under the drawing", () => {
  it("every drawing colour ≥ 3:1 over white paper and black ink, both themes", () => {
    expect(worst("light", drawing.underlayOpacity)).toBeGreaterThanOrEqual(3);
    expect(worst("dark", drawing.underlayOpacityDark)).toBeGreaterThanOrEqual(3);
  });
  it("as visible as that allows: a step more would break it", () => {
    expect(worst("light", drawing.underlayOpacity + 0.05)).toBeLessThan(3);
    expect(worst("dark", drawing.underlayOpacityDark + 0.05)).toBeLessThan(3);
  });
});

describe("drawing.edgeW — a mark over a photo (design review #4713 №2)", () => {
  // the photo can be any colour: greys, the primaries and their mixes, the plan's paper and ink
  const photo: number[][] = [];
  for (let g = 0; g <= 255; g += 5) photo.push([g, g, g]);
  for (const r of [0, 128, 255]) for (const gr of [0, 128, 255]) for (const b of [0, 128, 255]) photo.push([r, gr, b]);
  it("the mark (`drawing.node`) or its edge (`bg`) is ≥ 3:1 over every colour of a photo, both themes", () => {
    for (const t of ["light", "dark"] as const) {
      const th = themes[t];
      for (const x of photo) expect(Math.max(ratio(rgb(th.drawing.node), x), ratio(rgb(th.bg), x)), `${t} ${x}`).toBeGreaterThanOrEqual(3);
    }
  });
  it("the aim (#3557, founder 25.12.2026: a very bright red ring, cross and dot) is the same in both themes, and the red, its light or its dark edge is ≥ 3:1 over every colour of a photo; the red to its edges too", () => {
    const { mark, edge, shade } = themes.light.drawing.photoAim;
    expect(themes.dark.drawing.photoAim).toEqual({ mark, edge, shade });
    const [r, g, b] = rgb(mark);
    expect([r, g! < 32, b! < 32]).toEqual([255, true, true]); // red itself, not a pink or a brick
    for (const x of photo) expect(Math.max(...[mark, edge, shade].map((c) => ratio(rgb(c), x))), `${x}`).toBeGreaterThanOrEqual(3);
    for (const c of [edge, shade]) expect(ratio(rgb(mark), rgb(c))).toBeGreaterThanOrEqual(3);
  });
  it("the aim's dot stands free: nothing of the cross or the ring reaches it", () => {
    const dot = drawing.aimDot / 2 + 2 * drawing.aimEdgeW, tick = drawing.aim / 2 - drawing.aimTick / 2;
    expect(tick - dot).toBeGreaterThanOrEqual(4);
  });
  it("a gutter over a photo of a house (its storey's colour or the edge round it) is ≥ 3:1 at the default and with nothing transparent, both themes", () => {
    for (const [t, o] of [["light", drawing.underlayShot], ["light", 1], ["dark", drawing.underlayShotDark], ["dark", 1]] as const) {
      const th = themes[t];
      const bg = rgb(th.bg);
      for (const x of photo) {
        const under = bg.map((c, i) => c * (1 - o) + x[i]! * o);
        for (const c of [th.drawing.node, ...th.drawing.story]) expect(Math.max(ratio(rgb(c), under), ratio(rgb(c), bg)), `${t} ${o} ${x} ${c}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
