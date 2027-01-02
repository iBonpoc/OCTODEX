/** #5707 (founder 02.01.2027): «сам знак… волнистое равно, его можно убрать»; «пока я не отпустил… линия была тоненькой»; «линию… на пару пикселей… меньше». */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawing, drawSign } from "@octo/design-tokens";
import { buildScene } from "../src/modules/gutters/canvas/scene";
import { legendRows } from "../src/modules/gutters/draw/legendRows";
import type { Drawing } from "../src/modules/gutters/geometry";

const root = join(__dirname, "../src/modules/gutters");
const d = { runs: [{ id: "a", a: [0, 0], b: [480, 0], byPhoto: true, attrs: { story: 1 } }], downspouts: [] } as unknown as Drawing;

describe("unit:gutterCanvas5707 — no «≈» on the canvas", () => {
  it("a length read off the photo is said as it is (red before)", () => {
    const o = { view: { k: 0.4, ox: 20, oy: 200 }, viewport: { w: 390, h: 800 }, fontSize: 12, padX: 4, dsText: (n: number) => `D${n}`, storyText: (n: number) => `эт ${n}`, approx: true };
    expect(buildScene(d, o as never).labels.map((l) => l.text)).toEqual(["40′"]);
  });
  it("the plate's figures too", () => expect(legendRows(d.runs)).toEqual([{ key: "gutter", story: 1, ft: 40 }]));
  it("no part of the drawing screen and of 3D writes it: only a document does", () => {
    const of = ["draw", "canvas", "three"].flatMap((dir) => readdirSync(join(root, dir)).filter((f) => /\.tsx?$/.test(f) && f !== "format.ts").map((f) => join(root, dir, f)));
    expect(of.filter((f) => /\bABOUT\b/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});

describe("unit:gutterCanvas5707 — the line is thin while it is led", () => {
  it("led < ready from far < ready near < picked; ready is thinner than it was (3 → 4, 5 from the 2nd storey)", () => {
    expect(drawing.penW).toBeLessThan(drawSign.run[0]);
    expect(drawSign.run[0]).toBeLessThan(drawSign.run[1]);
    expect(drawSign.run).toEqual([2, 3]);
    expect(drawSign.run2).toBe(4);
    expect(drawSign.run2Gap).toBeLessThan(drawSign.run2 / 3); // the two lines of an upper storey stay lines
  });
});
