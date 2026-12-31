/**
 * #5432: a red item of a menu never runs without a way back. Every red item of the app says which way: `ownAsk` (it opens its own
 * question) or `undoable` (its toast has «Вернуть»). The template's «⋯» asks nothing of its own (#5562: that window was never met).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..", "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
/** not menu items: the rule that derives the flag from a status move, and the Gutters module (its delete says `ownAsk` where it is a template item) */
const SKIP = [/ui\/statusMenuRule\.ts$/, /modules\/gutters\//];

describe("unit:danger — the guard", () => {
  it("every `destructive:` item says `ownAsk` or `undoable` on its line", () => {
    const silent = files(src)
      .filter((f) => !SKIP.some((s) => s.test(f)))
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .map((line, i) => ({ line, at: `${f.slice(src.length + 1)}:${i + 1}` }))
          .filter(({ line }) => /\bdestructive:/.test(line.replace(/\/\/.*|\/\*.*?\*\//g, "")) && !/\b(ownAsk|undoable)\b/.test(line))
          .map(({ at }) => at),
      );
    expect(silent).toEqual([]);
  });
});
