/**
 * #5562 (founder 31.12, DS Б1): the main button of a window stands in its pinned `footer` — never in the body, where it scrolls
 * away. Read from the sources: a `Button` of the main look (no `variant`, or "primary") drawn inside a `<Sheet>`'s content,
 * through the components of the same file. `DEBT` only shrinks.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..", "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
const tagOf = (n: ts.Node) => (ts.isJsxElement(n) ? n.openingElement.tagName.getText() : ts.isJsxSelfClosingElement(n) ? n.tagName.getText() : null);
const attrsOf = (n: ts.JsxElement | ts.JsxSelfClosingElement) => (ts.isJsxElement(n) ? n.openingElement.attributes : n.attributes).properties;

/** a `Button` with no `variant`, or with "primary" in it */
function mainLook(n: ts.JsxElement | ts.JsxSelfClosingElement): boolean {
  const v = attrsOf(n).find((a) => ts.isJsxAttribute(a) && a.name.getText() === "variant") as ts.JsxAttribute | undefined;
  return !v || /["']primary["']/.test(v.initializer?.getText() ?? "");
}

export function bodyButtons(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const local = new Map<string, ts.Node>();
  const collect = (n: ts.Node) => {
    if (ts.isFunctionDeclaration(n) && n.name) local.set(n.name.text, n);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isArrowFunction(n.initializer)) local.set(n.name.text, n.initializer);
    ts.forEachChild(n, collect);
  };
  collect(sf);
  const out: string[] = [];
  const walk = (n: ts.Node, seen: Set<string>) => {
    const tag = tagOf(n);
    // a sheet inside is looked at on its own; `SheetFooter` is the window's bottom already
    if (tag === "Sheet" || tag === "SheetFooter") return;
    // a pair carries its main one in a prop
    if (tag === "ButtonPair" && attrsOf(n as ts.JsxElement).some((a) => ts.isJsxAttribute(a) && a.name.getText() === "main")) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
    if (tag === "Button" && mainLook(n as ts.JsxElement)) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
    const called = tag ?? (ts.isCallExpression(n) && ts.isIdentifier(n.expression) ? n.expression.text : null);
    if (called && local.has(called) && !seen.has(called)) walk(local.get(called)!, seen.add(called));
    ts.forEachChild(n, (c) => walk(c, seen));
  };
  const find = (n: ts.Node) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "Sheet") n.children.forEach((c) => walk(c, new Set()));
    ts.forEachChild(n, find);
  };
  find(sf);
  return [...new Set(out)];
}

/** main buttons of a window's bottom drawn with «✓» — the word says the step (#5562) */
export function tickedButtons(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const local = new Map<string, ts.Node>();
  const collect = (n: ts.Node) => {
    if (ts.isFunctionDeclaration(n) && n.name) local.set(n.name.text, n);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) local.set(n.name.text, n.initializer);
    ts.forEachChild(n, collect);
  };
  collect(sf);
  const out = new Set<string>();
  const at = (n: ts.Node) => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const walk = (n: ts.Node, seen: Set<string>) => {
    const tag = tagOf(n);
    if (tag === "Button" && mainLook(n as ts.JsxElement) && attrsOf(n as ts.JsxElement).some((a) => a.getText().includes('"check"'))) out.add(at(n));
    if (ts.isJsxAttribute(n) && n.name.getText() === "main" && /icon:[^,}]*"check"/.test(n.getText())) out.add(at(n));
    const read = ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !ts.isJsxAttribute(n.parent) && !ts.isPropertyAssignment(n.parent);
    const called = tag ?? (read ? (n as ts.Identifier).text : null);
    if (called && local.has(called) && !seen.has(called)) walk(local.get(called)!, seen.add(called));
    ts.forEachChild(n, (c) => walk(c, seen));
  };
  const find = (n: ts.Node) => {
    // a name that is a property (`x.save`, `save=`) is not the local value of that name
    if (ts.isJsxAttribute(n) && n.name.getText() === "footer" && n.initializer) walk(n.initializer, new Set());
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "SheetFooter") n.children.forEach((c) => walk(c, new Set()));
    ts.forEachChild(n, find);
  };
  find(sf);
  return [...out];
}

/** a window's only bottom button that is narrower or lower than the window's main one: alone in a row (it does not stretch), or
 *  a quiet `footer` button («Готово · N») without `size="bar"` — 44 and the whole width (rule 3) */
export function smallLone(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const at = (n: ts.Node) => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const real = (n: ts.JsxElement) => n.children.filter((c) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces));
  const find = (n: ts.Node) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "SheetFooter")
      for (const c of real(n)) if (tagOf(c) === "RowView" && ts.isJsxElement(c) && real(c).length === 1 && tagOf(real(c)[0]!) === "Button") out.push(at(c));
    if (ts.isJsxAttribute(n) && n.name.getText() === "footer" && n.initializer && ts.isJsxExpression(n.initializer)) {
      const walk = (x: ts.Node) => {
        if (tagOf(x) === "Button") {
          const words = attrsOf(x as ts.JsxElement).map((a) => a.getText());
          if (words.some((w) => w === 'variant="secondary"') && !words.some((w) => w === 'size="bar"')) out.push(at(x));
          return;
        }
        // two buttons side by side are a pair, not a lone one
        if (ts.isJsxElement(x) && real(x).filter((c) => tagOf(c) !== null).length > 1) return;
        ts.forEachChild(x, walk);
      };
      walk(n.initializer);
    }
    ts.forEachChild(n, find);
  };
  find(sf);
  return out;
}

/** windows whose main button still stands in the body — by file and count; take a line away, never add one */
const DEBT: Record<string, number> = {};

/** pairs that are answers of one block inside the window, not the window's own buttons — by file, each with why */
const IN_BLOCK: Record<string, number> = {
  "app/estimate/templates.tsx": 2, // the template's own actions around its name field, none is the window's main one (#5151)
  "features/JobMaterialSheet.tsx": 1, // «count the earlier one?» — a question in the middle of the window
  "features/lead/LeadSheets.tsx": 1, // «Что дальше?» — its first choices, the reminder's terms stand under them
  "modules/gutters/draw/LinkSheet.tsx": 1, // «Создать заявку и привязать» — the button of the new lead's own block, under its fields
};

describe("unit:sheet-footer", () => {
  it("sees a button in the body, not one in the footer", () => {
    expect(bodyButtons("a.tsx", `const A = () => <Sheet><Button label="x" /></Sheet>;`)).toEqual(["a.tsx:1"]);
    expect(bodyButtons("a.tsx", `const F = () => <Button label="x" />; const A = () => <Sheet><F /></Sheet>;`)).toEqual(["a.tsx:1"]);
    expect(bodyButtons("a.tsx", `const A = () => <Sheet><SheetFooter><Button label="x" /></SheetFooter></Sheet>;`)).toEqual([]);
    expect(bodyButtons("a.tsx", `const A = () => <Sheet><ButtonPair main={{ label: "x" }} /></Sheet>;`)).toEqual(["a.tsx:1"]);
    expect(bodyButtons("a.tsx", `const A = () => <Sheet footer={<Button label="x" />}><Button variant="secondary" label="y" /></Sheet>;`)).toEqual([]);
  });
  it("no main button of a window's bottom carries «✓»", () => {
    expect(tickedButtons("a.tsx", `const A = () => <Sheet footer={<Button icon="check" label="x" />} />;`)).toEqual(["a.tsx:1"]);
    expect(tickedButtons("a.tsx", `const A = () => <SheetFooter><ButtonPair main={{ label: "x", icon: "check" }} /></SheetFooter>;`)).toEqual(["a.tsx:1"]);
    const found = files(src).flatMap((f) => (/features\/showcase\//.test(f) ? [] : tickedButtons(relative(src, f), readFileSync(f, "utf8"))));
    expect(found).toEqual([]);
  });
  it("the only button of a window's bottom is 44 and the whole width", () => {
    expect(smallLone("a.tsx", `const A = () => <SheetFooter><RowView><Button label="x" /></RowView></SheetFooter>;`)).toEqual(["a.tsx:1"]);
    expect(smallLone("a.tsx", `const A = () => <Sheet footer={<Button variant="secondary" full label="x" />} />;`)).toEqual(["a.tsx:1"]);
    const found = files(src).flatMap((f) => (/features\/showcase\//.test(f) ? [] : smallLone(relative(src, f), readFileSync(f, "utf8"))));
    expect(found).toEqual([]);
  });
  it("#5571: the send check stands in the windows of the send and of the PDF from a file of its own — one pair, no «✓», as when it was seen inside them", () => {
    const own = readFileSync(join(src, "features/estimate/send/SendCheck.tsx"), "utf8");
    expect(bodyButtons("a.tsx", `${own}\nconst W = () => <Sheet><SendCheck /></Sheet>;`)).toHaveLength(1);
    expect(tickedButtons("a.tsx", `${own}\nconst W = () => <SheetFooter><SendCheck /></SheetFooter>;`)).toEqual([]);
  });
  it("no window draws its main button in the body", () => {
    const found: Record<string, string[]> = {};
    for (const f of files(src)) {
      const name = relative(src, f);
      if (/^features\/showcase\//.test(name)) continue;
      const hits = bodyButtons(name, readFileSync(f, "utf8"));
      if (hits.length) found[name] = hits;
    }
    expect(Object.entries(found).filter(([f, h]) => h.length > (DEBT[f] ?? 0) + (IN_BLOCK[f] ?? 0)).flatMap(([, h]) => h)).toEqual([]);
    // the list only shrinks: a paid line is taken away
    expect(Object.entries({ ...DEBT, ...IN_BLOCK }).filter(([f, n]) => (found[f]?.length ?? 0) < n).map(([f]) => f)).toEqual([]);
  });
});

/** a window's bottom with its answers one over another: two or more separate `Button`s sent to the same `SheetFooter` / `footer`,
 *  not in a row and not a `ButtonPair` (founder: two buttons never in a column, except with a large text — `ButtonPair` decides) */
export function stackedAnswers(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const at = (n: ts.Node) => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  // how many buttons can stand one over another: siblings add up, the branches of a condition do not; a row or a pair is one line
  const count = (n: ts.Node): number => {
    const tag = tagOf(n);
    if (tag === "Button") return 1;
    if (tag === "ButtonPair") return 1;
    if (ts.isConditionalExpression(n)) return Math.max(count(n.whenTrue), count(n.whenFalse));
    let sum = 0;
    ts.forEachChild(n, (c) => void (sum += ts.isJsxAttributes(c) ? 0 : count(c)));
    return tag === "RowView" ? Math.min(sum, 1) : sum;
  };
  const find = (n: ts.Node) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "SheetFooter" && n.children.reduce((s, c) => s + count(c), 0) > 1) out.push(at(n));
    if (ts.isJsxAttribute(n) && n.name.getText() === "footer" && n.initializer && count(n.initializer) > 1) out.push(at(n));
    ts.forEachChild(n, find);
  };
  find(sf);
  return out;
}

describe("unit:sheet-footer — no column of answers", () => {
  it("sees two buttons one over another, not a pair and not the branches of a condition", () => {
    expect(stackedAnswers("a.tsx", `const A = () => <SheetFooter><Button /><Button /></SheetFooter>;`)).toEqual(["a.tsx:1"]);
    expect(stackedAnswers("a.tsx", `const A = () => <SheetFooter>{x ? <Button /> : <Button />}</SheetFooter>;`)).toEqual([]);
    expect(stackedAnswers("a.tsx", `const A = () => <SheetFooter><ButtonPair main={m} second={s} /></SheetFooter>;`)).toEqual([]);
  });
  it("no window's bottom stacks its answers", () => {
    const found = files(src).flatMap((f) => (/features\/showcase\//.test(f) ? [] : stackedAnswers(relative(src, f), readFileSync(f, "utf8"))));
    expect(found).toEqual([]);
  });
});
