/**
 * Guard (#3557, review of #5363): a drawing is read in one place — `canvas/readDrawing.ts` (`drawingOf`, `drawnNow`), which puts the gutters of a photo where
 * the ruler of now has them. `fromElements` gives the rows alone: outside `canvas/` a reader of it counts an old length after the ruler was corrected on
 * another phone.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../src");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

describe("a drawing is read through drawingOf / drawnNow", () => {
  it("no `fromElements` outside modules/gutters/canvas", () => {
    const bad = files(SRC)
      .filter((f) => !f.includes(join("modules", "gutters", "canvas")))
      .filter((f) => /\bfromElements\b/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    expect(bad, "read the drawing by drawingOf / drawnNow (canvas/readDrawing.ts)").toEqual([]);
  });
});
