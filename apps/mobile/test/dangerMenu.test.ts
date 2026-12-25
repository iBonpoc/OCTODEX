/**
 * #5432: a red item of a menu asks «Это нельзя отменить» only when that is true. Every red item of the app says which it is:
 * `ownAsk` (it opens its own sheet), `undoable` (its toast has «Вернуть») or `final` (for good — the template asks).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { asksFirst, confirmWord } from "../src/ui/templates/templateRules";

describe("unit:danger — who is asked first", () => {
  it("an item with «Вернуть» is not asked; one for good is", () => {
    expect(asksFirst({ key: "revoke", label: "Отозвать ссылку", destructive: true, undoable: true })).toBe(false);
    expect(asksFirst({ key: "close", label: "Закрыть лид", destructive: true, ownAsk: true })).toBe(false);
    expect(asksFirst({ key: "wipe", label: "Стереть", destructive: true, final: true })).toBe(true);
    // nothing said — asked (the safe side, rule 5)
    expect(asksFirst({ key: "x", label: "X", destructive: true })).toBe(true);
  });
  it("«Аннулировать…?» — no «…» before the question mark", () => {
    expect(confirmWord("Аннулировать…")).toBe("Аннулировать");
    expect(confirmWord("Void...")).toBe("Void");
    expect(confirmWord("Удалить")).toBe("Удалить");
  });
});

const src = join(__dirname, "..", "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
/** not menu items: the rule that derives the flag from a status move, and the Gutters module (its delete says `ownAsk` where it is a template item) */
const SKIP = [/ui\/statusMenuRule\.ts$/, /modules\/gutters\//];

describe("unit:danger — the guard", () => {
  it("every `destructive:` item says `ownAsk`, `undoable` or `final` on its line", () => {
    const silent = files(src)
      .filter((f) => !SKIP.some((s) => s.test(f)))
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .map((line, i) => ({ line, at: `${f.slice(src.length + 1)}:${i + 1}` }))
          .filter(({ line }) => /\bdestructive:/.test(line.replace(/\/\/.*|\/\*.*?\*\//g, "")) && !/\b(ownAsk|undoable|final)\b/.test(line))
          .map(({ at }) => at),
      );
    expect(silent).toEqual([]);
  });
});
