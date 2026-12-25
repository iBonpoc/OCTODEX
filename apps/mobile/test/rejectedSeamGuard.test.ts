/**
 * #5362 (seam with #5351): a refused change's card is kept only through the store's `refused(...)` — it takes the name the change was
 * about at that moment. A new refusal written as `setRejected(keepRejected(...))` loses it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(__dirname, "../src/data/store.tsx"), "utf8");

/** the calls of `keepRejected(` that do not stand inside the arguments of a `refused(` call */
export function bare(text: string): number[] {
  const inside: [number, number][] = [];
  for (const m of text.matchAll(/\brefused\(/g)) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < text.length && depth; i++) depth += text[i] === "(" ? 1 : text[i] === ")" ? -1 : 0;
    inside.push([m.index, i]);
  }
  return [...text.matchAll(/\bkeepRejected\(/g)].map((m) => m.index).filter((at) => !inside.some(([a, b]) => at > a && at < b));
}

describe("#5362: refusals go through `refused`", () => {
  it("the guard sees a bare one", () => {
    expect(bare("setRejected((prev) => keepRejected(prev, rej, now));")).toHaveLength(1);
    expect(bare("refused(op, (prev) => keepRejected(prev, rej, Date.now()));")).toHaveLength(0);
  });
  it("the store has none", () => {
    expect(source).toMatch(/\brefused\(/);
    expect(bare(source)).toEqual([]);
  });
});
