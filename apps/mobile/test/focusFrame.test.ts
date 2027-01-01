/**
 * #5562 (founder 31.12, question 73): «where I am» is a yellow frame — the field with the cursor and the field opened by a press —
 * in the theme colour `focus` (light theme: the dark yellow), never `ink`. An error or an attention frame wins.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { component, themes } from "@octo/design-tokens";
import { fieldFrame } from "../src/ui/floatLabelRule";

const src = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");

describe("unit:focus-frame", () => {
  for (const c of [themes.dark, themes.light]) {
    it("at rest the field's own frame, with the cursor the `focus` one, wider", () => {
      expect(fieldFrame(c, false)).toEqual({ color: c.bdField, width: component.hairline });
      expect(fieldFrame(c, true)).toEqual({ color: c.focus, width: component.floatField.focusW });
    });
    it("an error stays red with the cursor in the field", () => {
      expect(fieldFrame(c, true, c.status.bad.text)).toEqual({ color: c.status.bad.text, width: component.hairline });
    });
  }
  it("the text field, the choice field and the chosen colour take it; no `ink` frame of a focus", () => {
    expect(src("ui/controls.tsx")).toMatch(/fieldFrame\(c, focused, toned\)/);
    expect(src("ui/controls.tsx")).not.toMatch(/focusFrame \? c\.ink/);
    expect(src("ui/selectField.tsx")).toMatch(/fieldFrame\(c, opened, /);
    expect(src("ui/arcColorPicker.tsx")).toMatch(/chosen \? c\.focus/);
  });
});

// a field whose list the screen opens itself must say when it is open, or it stays grey while its list stands (design review)
describe("unit:focus-frame — every field opened by its screen says so", () => {
  const root = join(__dirname, "..", "src");
  const files = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : []; });
  it("`SelectField` with `onOpen` has `expanded`", () => {
    const silent: string[] = [];
    for (const f of files(root)) {
      const sf = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const walk = (n: ts.Node) => {
        if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText() === "SelectField") {
          const names = n.attributes.properties.map((a) => (ts.isJsxAttribute(a) ? a.name.getText() : ""));
          if (names.includes("onOpen") && !names.includes("expanded")) silent.push(`${relative(root, f)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
        }
        ts.forEachChild(n, walk);
      };
      walk(sf);
    }
    expect(silent).toEqual([]);
  });
});
