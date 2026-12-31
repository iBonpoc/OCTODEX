/**
 * #5555 (DS §19.2а): the marks of the client's page — a drawing over ANY photo of a house: seen on its light and on its dark places, told apart by colour and
 * without it, the words not smaller than the rules let them be.
 */
import { describe, expect, it } from "vitest";
import { print as P } from "../src/index";

const rgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.replace("#", "").slice(i, i + 2), 16));
const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c: number[]) => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const F = P.photo;
const marks: [string, string][] = [...F.story.map((s, i): [string, string] => [`story${i + 1}`, s]), ["downspout", F.downspout], ["corner", F.corner]];
const photo: number[][] = [];
for (let g = 0; g <= 255; g += 5) photo.push([g, g, g]);
for (const r of [0, 128, 255]) for (const g of [0, 128, 255]) for (const b of [0, 128, 255]) photo.push([r, g, b]);

describe("print.photo — the drawing over the photo of a house", () => {
  it.each(marks)("%s or its dark edge is ≥ 3:1 over every colour of a photo, as it is and under the veil; the colour to its own edge too", (_n, c) => {
    const edge = rgb(F.edge);
    for (const o of [0, F.veil]) for (const x of photo) {
      const under = x.map((v) => v * (1 - o) + 255 * o);
      expect(Math.max(ratio(rgb(c), under), ratio(edge, under)), `${o} ${x}`).toBeGreaterThanOrEqual(3);
    }
    expect(ratio(rgb(c), edge)).toBeGreaterThanOrEqual(3);
  });
  it("a word on its plate — white or of a mark's colour — is ≥ 4.5:1", () => {
    for (const [n, c] of [...marks, ["paper", P.paper] as [string, string]]) expect(ratio(rgb(F.edge), rgb(c)), n).toBeGreaterThanOrEqual(4.5);
  });
  it("the veil leaves the photo a photo", () => {
    expect(F.veil).toBeGreaterThan(0);
    expect(F.veil).toBeLessThanOrEqual(0.3);
  });
  it("six marks — six colours", () => expect(new Set(marks.map(([, c]) => c.toLowerCase())).size).toBe(6));
  it("the smallest word: 12 px on a phone of 390, the contract's 10 pt on the paper — whose layout is not wider than the paper's inner width, else it is printed smaller", () => {
    expect(F.phone.fs).toBeGreaterThanOrEqual(12);
    expect(F.phone.w).toBeLessThanOrEqual(390 - 32);
    const inner = ((P.page.wMm - 2 * P.doc.page.sideMm) / 25.4) * 72;
    expect(F.paper.w).toBeLessThanOrEqual(inner);
    expect(F.paper.fs).toBeGreaterThanOrEqual(P.contract.minPt);
  });
});
