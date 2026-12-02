/**
 * #2215 (founder 02.12: «подпись в пдф должна выглядеть так же, рисуется рукой»): the PDF draws a signature with the same ink as
 * the field and the saved preview — the paths and widths of `inkPaths`, not one even line.
 */
import { describe, expect, it } from "vitest";
import { component } from "@octo/design-tokens";
import { inkPaths, signatureSvg } from "../src/features/signatureInk";
import { SIG_BOX } from "../src/features/signaturePath";

/** a stored stroke: slow at first (short steps), then fast (long steps) — the ink is thick, then thin */
const stroke = (() => {
  const pts: string[] = [];
  let x = 20;
  for (let i = 0; i < 30; i++) {
    x += i < 15 ? 1 : 20;
    pts.push(`${i ? "L" : "M"}${x.toFixed(1)} ${(80 + Math.sin(i / 3) * 20).toFixed(1)} `);
  }
  return pts.join("");
})();

describe("signature in the PDF", () => {
  it("is the same ink as the field: every path and width of inkPaths, in the 400 × 160 box", () => {
    const svg = signatureSvg(stroke, "#27272A", SIG_BOX, { w: 200, h: 80 });
    const ink = inkPaths(stroke, component.signStroke);
    expect(svg.startsWith(`<svg viewBox="0 0 ${SIG_BOX.w} ${SIG_BOX.h}" width="200" height="80">`)).toBe(true);
    for (const p of ink) {
      expect(svg).toContain(`d="${p.d}"`);
      expect(svg).toContain(`stroke-width="${p.w}"`);
    }
    expect((svg.match(/<path /g) ?? []).length).toBe(ink.length);
  });

  it("looks drawn by hand: more than one width, and smoothed curves (no single even line)", () => {
    const ink = inkPaths(stroke, component.signStroke);
    expect(new Set(ink.map((p) => p.w)).size).toBeGreaterThan(1);
    expect(signatureSvg(stroke, "#000", SIG_BOX, { w: 200, h: 80 })).toContain("Q");
  });

  it("escapes what goes into the markup", () => {
    expect(signatureSvg("M1 1 L2 2", 'a"b', SIG_BOX, { w: 1, h: 1 })).toContain('stroke="a&quot;b"');
  });
});
