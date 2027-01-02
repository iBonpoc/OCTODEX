/**
 * «Две кнопки всегда рядом, равной ширины» (founder 01.01.2027, #5151): two `Button`s next to each other on a screen stand in a
 * `ButtonPair`, never one over another by hand. The scanner reads the JSX: a parent whose children hold two or more buttons —
 * directly, under a condition, or each in its own wrapper `View`. Exceptions: a dialog of three answers and what stood on
 * 02.01.2027 — the debt by file, which may only go DOWN.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const SRC = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx$/.test(f)) files.push(p);
  }
};
walk(SRC);

const tagOf = (n: ts.Node) => (ts.isJsxElement(n) ? n.openingElement.tagName.getText() : ts.isJsxSelfClosingElement(n) ? n.tagName.getText() : null);

/** what a child of a JSX parent draws: is there a `Button` in it (through conditions, `&&`, a wrapper `View` of that one button) */
function drawsButton(n: ts.Node): boolean {
  const tag = tagOf(n);
  if (tag === "Button") return true;
  if (tag === "View" && ts.isJsxElement(n)) return n.children.filter(drawsButton).length === 1;
  if (ts.isJsxExpression(n)) return !!n.expression && drawsButton(n.expression);
  if (ts.isParenthesizedExpression(n)) return drawsButton(n.expression);
  if (ts.isConditionalExpression(n)) return drawsButton(n.whenTrue) || drawsButton(n.whenFalse);
  if (ts.isBinaryExpression(n)) return drawsButton(n.right);
  if (ts.isJsxFragment(n)) return n.children.filter(drawsButton).length === 1;
  return false;
}

/** the lines of the JSX parents where two buttons stand next to each other in the code (nothing but comments between them) */
export function loosePairs(source: string): number[] {
  const file = ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: number[] = [];
  const visit = (n: ts.Node) => {
    const kids = ts.isJsxElement(n) || ts.isJsxFragment(n) ? n.children.filter((k) => !(ts.isJsxText(k) && k.containsOnlyTriviaWhiteSpaces) && !(ts.isJsxExpression(k) && !k.expression)) : [];
    if (kids.some((k, i) => i > 0 && drawsButton(k) && drawsButton(kids[i - 1]!))) out.push(file.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    ts.forEachChild(n, visit);
  };
  visit(file);
  return out;
}

const DEBT: Record<string, number> = {
  "app/company/[section].tsx": 3,
  "app/company/checklist/[id].tsx": 1,
  "features/ServiceCategoryPicker.tsx": 1,
  "features/SignatureFullscreen.tsx": 1,
  "features/estimate/EstimateBuilder.tsx": 1,
  "features/estimate/LineRow.tsx": 1,
  "features/estimate/sign/CountersignCard.tsx": 1,
  "modules/gutters/bench/BenchScreen.tsx": 1,
  "modules/gutters/draw/ActionRow.tsx": 2,
  "modules/gutters/draw/BarNumber.tsx": 1,
  "modules/gutters/draw/CornerSketch.tsx": 1,
  "modules/gutters/draw/DrawScreen.tsx": 1,
  "modules/gutters/draw/LengthBody.tsx": 1,
  "modules/gutters/draw/PhotoDim.tsx": 1,
  "modules/gutters/draw/RulerCheck.tsx": 1,
  "modules/gutters/view/DeleteMeasurementSheet.tsx": 1,
  "ui/pairs.tsx": 1,
  "ui/pctUsdField.tsx": 1,
  "ui/photoCrop.tsx": 1,
  "ui/unsavedAsk.tsx": 1,
};

describe("two buttons stand in a ButtonPair", () => {
  it("the scanner is red on a column made by hand and quiet on a pair", () => {
    expect(loosePairs(`const a = <Card><Button label="a" /><Button label="b" /></Card>;`)).toEqual([1]);
    expect(loosePairs(`const a = <View><View testID="x"><Button label="a" /></View>{ok ? <Button label="b" /> : null}</View>;`)).toEqual([1]);
    expect(loosePairs(`const a = <>{cur && <Button label="a" />}<Button label="b" /></>;`)).toEqual([1]);
    expect(loosePairs(`const a = <Card><ButtonPair main={{ label: "a" }} second={{ label: "b" }} /></Card>;`)).toEqual([]);
    expect(loosePairs(`const a = <Card><Button label="a" /><T>text</T><Button label="b" /></Card>;`)).toEqual([]);
    // one button or another in one place — one button
    expect(loosePairs(`const a = <Card>{ok ? <Button label="a" /> : <Button label="b" />}</Card>;`)).toEqual([]);
  });

  it("no screen has a new one; the debt only goes down", () => {
    const found: Record<string, number[]> = {};
    for (const f of files) {
      const rel = relative(SRC, f).split("\\").join("/");
      if (rel.startsWith("features/showcase/")) continue;
      const lines = loosePairs(readFileSync(f, "utf8"));
      if (lines.length) found[rel] = lines;
    }
    const over = Object.entries(found)
      .filter(([rel, l]) => l.length > (DEBT[rel] ?? 0))
      .map(([rel, l]) => `${rel}: lines ${l.join(", ")} (allowed ${DEBT[rel] ?? 0}) — two buttons stand in a ButtonPair`);
    expect(over, over.join("\n")).toEqual([]);
    const stale = Object.keys(DEBT).filter((rel) => (found[rel]?.length ?? 0) < DEBT[rel]!);
    expect(stale, `the debt went down — lower it: ${stale.join(", ")}`).toEqual([]);
  });
});
