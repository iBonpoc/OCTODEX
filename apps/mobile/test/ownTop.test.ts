/**
 * #4015 (founder 09.12: «не хочу, чтобы шапка была кастомная… глобализировать»; «археолог» — опись всех экранов): no screen builds
 * its own top. The head of a screen is the shared parts only (DS §12.13: the templates' header, ObjectHeader, ContactRow,
 * HeadSummary, MainStep in its template place). The guard reads the code (TypeScript AST) of `src/app`, `src/features`,
 * `src/modules` — not `src/ui` (the shared parts themselves) and not the showcase — and flags:
 *  R2 own header slots: `<Screen right=… | head=… | footer=…>` outside `ui/templates` (the template fills them);
 *  R3 own «⋯»: `<IconButton icon="more">` (the templates give «⋯» from `more`);
 *  R6 own step bar: `<ActionBar>` or `<MainStep placement="bar">` (the template places the step);
 *  R3 and R6 count only in a file that draws a screen or a panel head (`Screen`, `ObjectScreen`, `EditorScreen`, `ListPanel`, a
 *  `…Head.tsx`, `…Screen.tsx`): a row's «⋯» (a note, an estimate section) and a sheet's own bottom bar are not a screen's top;
 *  R7 own full screen: `<Modal>` without `transparent` (FullscreenOverlay is the one full screen).
 * `OWN_TOP_ALLOWED` — the files that do it today (green today), each with why. The list ONLY SHRINKS: a new file — red; a listed file
 * that no longer does it — red until it leaves the list. Forever: the Gutters canvas (DS §19а, named in DS §12.13).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");

const OWN_TOP_ALLOWED: Record<string, string> = {
  // forever — the canvas has its own one-row top (DS §19а; founder 12.11, #1274)
  "modules/gutters/draw/DrawScreen.tsx": "forever: Gutters canvas",
  // temporary (#4015 plan PR 4–13) — only shrinks
  "app/receipt/[id].tsx": "own head on a plain Screen, own ⋯, own bottom bar — plan 10",
  "app/purchase-order/[id].tsx": "own ⋯ and head slots — plan 10б",
  "app/property/[id].tsx": "own head on a plain Screen — plan 10",
  "app/estimate/new.tsx": "editor head and step bar on a plain Screen — plan 10в (EditorScreen)",
  "features/EstimateCard.tsx": "1280 panel head with own ⋯ — plan 5/10а",
  "modules/gutters/view/CardHead.tsx": "measurement panel head with own ⋯ — plan 12 (Gutters)",
  "modules/gutters/list/MeasurementsScreen.tsx": "own ⋯ and right= on a plain Screen — plan 12 (Gutters)",
  "features/SignatureFullscreen.tsx": "own full-screen Modal — to FullscreenOverlay, plan 13",
  // lists and pages that set their own header buttons (right=) on a plain Screen — to ListScreen / the template's `more`/`create`, plan 10в
  "app/catalog/index.tsx": "right= on a plain Screen",
  "app/money.tsx": "right= on a plain Screen",
  "app/notifications.tsx": "right= on a plain Screen",
  "app/purchase-orders/index.tsx": "right= on a plain Screen",
  "app/suppliers/index.tsx": "right= on a plain Screen",
  "app/team.tsx": "right= on a plain Screen",
  "app/settings/design-system/[section].tsx": "right= theme button of the showcase",
};

type Hit = { file: string; line: number; rule: string };

const attr = (el: ts.JsxOpeningLikeElement, name: string) =>
  el.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name);
const strAttr = (el: ts.JsxOpeningLikeElement, name: string) => {
  const a = attr(el, name);
  const i = a?.initializer;
  if (!i) return a ? true : undefined;
  if (ts.isStringLiteral(i)) return i.text;
  if (ts.isJsxExpression(i) && i.expression && ts.isStringLiteral(i.expression)) return i.expression.text;
  return true;
};

/** the rules over one file's text */
export function ownTopHits(file: string, text: string): Hit[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: Hit[] = [];
  const screenish = /<(Screen|ObjectScreen|EditorScreen|ListPanel)\b/.test(text) || /(Head|Screen)\.tsx$/.test(file);
  const hit = (n: ts.Node, rule: string) => out.push({ file, line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, rule });
  const visit = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n.tagName.getText();
      if (tag === "Screen" && ["right", "head", "footer"].some((a) => attr(n, a))) hit(n, "R2 own header slots on a plain Screen");
      if (screenish && tag === "IconButton" && strAttr(n, "icon") === "more") hit(n, "R3 own «⋯»");
      if (screenish && (tag === "ActionBar" || (tag === "MainStep" && strAttr(n, "placement") === "bar"))) hit(n, "R6 own step bar");
      if (tag === "Modal" && !attr(n, "transparent")) hit(n, "R7 own full-screen Modal");
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : n.endsWith(".tsx") ? [p] : [];
  });
}
const files = ["app", "features", "modules"]
  .flatMap((d) => walk(join(SRC, d)))
  .map((f) => relative(SRC, f).replace(/\\/g, "/"))
  .filter((f) => !f.startsWith("features/showcase/"));
const hits = files.flatMap((f) => ownTopHits(f, readFileSync(join(SRC, f), "utf8")));
const byFile = new Map<string, string[]>();
for (const h of hits) byFile.set(h.file, [...(byFile.get(h.file) ?? []), `${h.line} ${h.rule}`]);

describe("no screen builds its own top (#4015, DS §12.13)", () => {
  it("reads the code (the guard is not idle)", () => {
    expect(files.length).toBeGreaterThan(150);
  });
  it("no new file builds a top of its own — use the shared parts (templates, ObjectHeader, ContactRow, HeadSummary)", () => {
    const fresh = [...byFile.entries()].filter(([f]) => !OWN_TOP_ALLOWED[f]).map(([f, why]) => `${f}: ${why.join("; ")}`);
    expect(fresh).toEqual([]);
  });
  it("the list only shrinks: a file that no longer builds its own top leaves OWN_TOP_ALLOWED", () => {
    expect(Object.keys(OWN_TOP_ALLOWED).filter((f) => !byFile.has(f))).toEqual([]);
  });
});

describe("the guard itself", () => {
  const one = (code: string) => ownTopHits("x.tsx", code).map((h) => h.rule.split(" ")[0]);
  it("each rule fires on its case", () => {
    expect(one(`<Screen title="A" right={<B/>}>x</Screen>`)).toEqual(["R2"]);
    expect(one(`<Screen title="A"><IconButton icon="more" label="⋯" onPress={f} /></Screen>`)).toEqual(["R3"]);
    expect(one(`<Screen title="A"><ActionBar main={m} /></Screen>`)).toEqual(["R6"]);
    expect(one(`<ObjectScreen><MainStep placement="bar" main={m} /></ObjectScreen>`)).toEqual(["R6"]);
    expect(one(`<Modal visible>x</Modal>`)).toEqual(["R7"]);
  });
  it("and stays quiet on the shared ways", () => {
    expect(one(`<Screen title="A" up={u}>x</Screen>`)).toEqual([]);
    expect(one(`<ListRow title="A" right={<B/>} />`)).toEqual([]);
    expect(one(`<IconButton icon="plus" label="+" onPress={f} />`)).toEqual([]);
    // a row's «⋯» and a sheet's bottom bar: not a screen's top
    expect(one(`<GroupHead actions={<IconButton icon="more" label="⋯" onPress={f} />} />`)).toEqual([]);
    expect(one(`<Sheet visible><MainStep placement="bar" main={m} /></Sheet>`)).toEqual([]);
    expect(one(`<MainStep placement="top" main={m} />`)).toEqual([]);
    expect(one(`<Modal transparent visible>x</Modal>`)).toEqual([]);
  });
});
