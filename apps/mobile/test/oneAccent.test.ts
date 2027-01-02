/**
 * «Один залитый акцент на экран» (the founder 21.11, #2350; LAYOUT-RULES П3): a screen draws at most ONE filled accent button —
 * its main step. A `Button` with no `variant` (the default is `primary`) or `variant="primary"`, and a `MainStep` that is not
 * `outline`, count; an outlined / secondary one, the selected tab and day (a choice, not a button) do not. The templates keep it by
 * construction (`filledAccents`, screenTemplates.test.ts); this guard reads the screens and their parts (`src/app`, `src/features`).
 * Counted is what can be seen AT ONCE (#5151, `filledVisible.ts`): the two sides of a ternary, the returns of `if` / `switch` and
 * a window over the screen are apart; anything the code does not show as apart is added up. The number never goes above the plain
 * count of the file's text (`filledCount`), so nothing that passed before is red now. The files still over one are listed with
 * their count: it may only go DOWN; a new file over one is red. The showcase is a gallery of samples, not a screen, and is not read.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { visibleFilled } from "./filledVisible";

const SRC = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx$/.test(f)) files.push(p);
  }
};
walk(join(SRC, "app"));
walk(join(SRC, "features"));

/** the JSX opening tags `<Name …>` of a source, props and all (braces and strings skipped) */
export function tagsOf(src: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}\\b`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let i = m.index + name.length + 1;
    let depth = 0;
    let q: string | null = null;
    for (; i < src.length; i++) {
      const ch = src[i]!;
      if (q) {
        if (ch === q && src[i - 1] !== "\\") q = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") q = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (ch === ">" && depth === 0) break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

export function filledCount(src: string): number {
  const buttons = tagsOf(src, "Button").filter((t) => !/\bvariant=/.test(t) || /\bvariant=["']primary["']/.test(t)).length;
  const steps = tagsOf(src, "MainStep").filter((t) => !/\boutline\b/.test(t)).length;
  // a StatTile `accent` or a chosen `Segmented accent` still counts as a yellow fill (tiles are never yellow since q77 Б, DS §12.12)
  const yellow = [...tagsOf(src, "StatTile"), ...tagsOf(src, "Segmented")].filter((t) => /\baccent\b/.test(t)).length;
  return buttons + steps + yellow;
}

/** what can be seen at once, never above the text's count */
export const together = (src: string) => Math.min(filledCount(src), visibleFilled(src));

/** found on 21.11 — may only go down */
const DEBT: Record<string, number> = {
  "app/client/import.tsx": 3,
  "app/company/[section].tsx": 3,
  "app/p/[token].tsx": 2,
  "app/settings/profile.tsx": 2,
  "features/EstimateCard.tsx": 4,
  "features/estimate/EstimateBuilder.tsx": 2,
};

describe("one filled accent on a screen", () => {
  it("the scanner: a default / primary Button and a not-outlined MainStep count, the rest do not", () => {
    expect(filledCount(`<Button label="a" onPress={() => go(x > 1)} />`)).toBe(1);
    expect(filledCount(`<Button variant="primary" label="a" />`)).toBe(1);
    expect(filledCount(`<Button variant="secondary" label="a" /><Button variant={"danger"} label="b" />`)).toBe(0);
    expect(filledCount(`<MainStep placement="top" main={m} /><MainStep placement="top" outline main={m} />`)).toBe(1);
    expect(filledCount(`<StatTile label="a" value={1} accent /><StatTile label="b" value={2} /><Segmented accent items={x} />`)).toBe(2);
  });
  const B = `<Button label="a" />`;
  it("red: two main actions seen together are counted as two", () => {
    for (const [what, code] of [
      ["side by side", `export function A() { return <View>${B}${B}</View>; }`],
      ["two conditions", `export function A() { return <View>{x && ${B}}{y && ${B}}</View>; }`],
      ["a part of the file beside a button", `const P = () => ${B}; export function A() { return <View><P />${B}</View>; }`],
      ["a kept element beside a button", `export function A() { const add = ${B}; return <View>{add}${B}</View>; }`],
      ["in one window", `export function A() { return <Sheet footer={${B}}>${B}</Sheet>; }`],
      ["an early return, two after it", `export function A() { if (x) return null; return <View>${B}${B}</View>; }`],
      ["pushed one after another", `export function A() { const o = []; if (x) o.push(${B}); o.push(${B}); return o; }`],
      ["a switch that only picks a part", `export function A() { let a; switch (k) { case 1: a = ${B}; break; default: a = null; } return <View>{a}${B}</View>; }`],
      ["parts kept in an object", `export function A() { const P = { X: () => ${B}, Y: () => ${B} }; return <View><P.X /><P.Y /></View>; }`],
      ["a bare return inside a loop", `export function A() { const o = []; xs.forEach((x) => { if (x) { o.push(${B}); return; } o.push(${B}); }); return o; }`],
      ["a conditional break in a switch", `export function A() { const o = []; switch (k) { case 1: o.push(${B}); if (x) break; return o; default: break; } o.push(${B}); return o; }`],
      ["two exported parts of one file", `export function A() { return ${B}; } export function C() { return ${B}; }`],
    ])
      expect([what, together(code!)]).toEqual([what, 2]);
  });
  it("apart: the sides of a ternary, the returns of if / switch, a window over the screen", () => {
    for (const code of [
      `export function A() { return x ? ${B} : ${B}; }`,
      `export function A() { if (x) return ${B}; return ${B}; }`,
      `export function A() { switch (k) { case 1: return ${B}; default: return ${B}; } }`,
      `export function A() { return <View>${B}<Sheet footer={${B}}><T /></Sheet></View>; }`,
      `export function A() { return <Sheet>${B}</Sheet>; } export function C() { return <Sheet>${B}</Sheet>; }`,
    ])
      expect([code, together(code)]).toEqual([code, 1]);
  });
  const now = files
    .map((f) => [relative(SRC, f).split("\\").join("/"), together(readFileSync(f, "utf8"))] as const)
    .filter(([rel]) => !rel.startsWith("features/showcase/"));
  it("no screen file has more than one, except the debt of 21.11 — which may only go down", () => {
    const over = now.filter(([rel, n]) => n > (DEBT[rel] ?? 1)).map(([rel, n]) => `${rel}: ${n} filled (allowed ${DEBT[rel] ?? 1}) — one main step per screen; the rest secondary / outline`);
    expect(over, over.join("\n")).toEqual([]);
  });
  it("a fixed place leaves the list (no stale line stays as room for a new button)", () => {
    const stale = Object.entries(DEBT).map(([rel, n]) => [rel, n, now.find(([r]) => r === rel)?.[1] ?? 0] as const).filter(([, n, have]) => have < n);
    expect(stale, "lower DEBT (a line of 1 goes away), then GEN=1 npx vitest run test/dsExceptions.test.ts").toEqual([]);
  });
});
