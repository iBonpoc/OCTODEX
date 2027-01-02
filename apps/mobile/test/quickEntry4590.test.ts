import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { insertAfter } from "../src/features/sectionLayout";

// #4590 PR-2 (DS §8.2а): quick entry in the estimate — Enter in a line's price makes the next line right after it
describe("insertAfter (#4590)", () => {
  const L = (id: string) => ({ id });
  it("right after the line, the rest after it", () => {
    expect(insertAfter([L("a"), L("b"), L("c")], "b", L("n")).map((x) => x.id)).toEqual(["a", "b", "n", "c"]);
    expect(insertAfter([L("a")], "a", L("n")).map((x) => x.id)).toEqual(["a", "n"]);
  });
  it("the line went meanwhile (a blank one settled away) — in its place; its place unknown — at the end", () => {
    expect(insertAfter([L("a"), L("c")], "gone", L("n"), 1).map((x) => x.id)).toEqual(["a", "n", "c"]);
    expect(insertAfter([L("a")], "gone", L("n")).map((x) => x.id)).toEqual(["a", "n"]);
    expect(insertAfter([L("a")], "gone", L("n"), 9).map((x) => x.id)).toEqual(["a", "n"]);
  });
});

// the lead 17.12 (#4590 PR-2): «Новая строка» on the iOS number bar only in the estimate line's quantity (#5571: it stands after the price); every other field keeps «Готово»
describe("«Новая строка» on the number bar — one place (#4590)", () => {
  const src = join(__dirname, "..", "src");
  const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
  it("`nextLabel=` is given in features/estimate/LineRow.tsx only: a new line — from the quantity; the price leads to the quantity", () => {
    const users = files(src).filter((f) => /nextLabel=\{/.test(readFileSync(f, "utf8")));
    expect(users.map((f) => f.slice(src.length + 1))).toEqual(["features/estimate/LineRow.tsx"]);
    const row = readFileSync(join(src, "features/estimate/LineRow.tsx"), "utf8");
    expect(row).toMatch(/kind="qty" label=[^\n]*p\.api\.nextLine\?\.\(l\.id\)[^\n]*nextLabel=\{[^\n]*t\("e4590\.nextLine"\)/);
    const price = row.split("\n").find((x) => x.includes('label={t("est.row.price")}'))!;
    expect(price).toContain('p.form.focus(rowFieldId(l.id, "qty"))');
    expect(price).not.toMatch(/nextLine/);
  });
});
