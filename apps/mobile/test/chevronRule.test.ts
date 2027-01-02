/**
 * Arrows as Apple's (founder 01.01.2027, #5151): «›» only at what opens the next screen — a row or a card, never a button and never a
 * letter in the words; a choice field shows «⌄», open «⌃»; a block that unfolds — «⌄» / «⌃».
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const SRC = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) files.push(p);
  }
};
walk(SRC);
const rel = (f: string) => relative(SRC, f).split("\\").join("/");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

/** an arrow given to a button: `<Button … icon="chevron…">` or a button's data `{ label, icon: "chevronRight" }` */
export function buttonArrows(src: string): number {
  const tags = src.match(/<Button\b(?:[^<>]|=>|<[^<>]*>)*?icon=(\{[^}]*)?"chevron(Right|Down|Up)"/g) ?? [];
  const data = src.match(/\blabel:[^\n]*?,\s*icon: [^\n,]*"chevron(Right)"/g) ?? [];
  return tags.length + data.length;
}
/** «… ›» written as a letter: at the end of a string (a path «A › B» and «‹ back» are not it) */
export const endsWithArrow = (s: string) => /\s›\s*$/.test(s);

/** stays: «Скрытые · N» unfolds the list under it (a disclosure drawn as a button) */
const DEBT: Record<string, number> = { "features/lead/SourcePicker.tsx": 1, "modules/gutters/view/ViewScreen.tsx": 1 /* another chat's zone */ };

describe("arrows (#5151)", () => {
  it("the scanner is red on a button with an arrow and on a «›» in the words", () => {
    expect(buttonArrows(`<Button label={t("a")} icon="chevronRight" onPress={() => go(1)} />`)).toBe(1);
    expect(buttonArrows(`main={{ label: t("a"), icon: "chevronRight", onPress: go }}`)).toBe(1);
    expect(buttonArrows(`<Button label="a" icon={open ? "chevronDown" : "chevronRight"} />`)).toBe(1);
    expect(buttonArrows(`<Button label="a" icon="check" /><Icon name="chevronRight" />`)).toBe(0);
    expect(endsWithArrow("{job} ›")).toBe(true);
    expect(endsWithArrow("Настройки › Оплата")).toBe(false);
  });
  it("no button has an arrow", () => {
    const over = files
      .filter((f) => !rel(f).startsWith("features/showcase/") && !rel(f).startsWith("i18n/"))
      .map((f) => [rel(f), buttonArrows(readFileSync(f, "utf8"))] as const)
      .filter(([f, n]) => n > (DEBT[f] ?? 0))
      .map(([f, n]) => `${f}: ${n}`);
    expect(over, over.join("\n")).toEqual([]);
  });
  it("no words end with a «›»", () => {
    for (const [lang, d] of [["ru", ru], ["en", en], ["es", es]] as const)
      expect(Object.entries(d).filter(([, v]) => endsWithArrow(String(v))).map(([k]) => `${lang} ${k}`)).toEqual([]);
    const code = files.filter((f) => /\{[^}\n]+\} ›\s*$|\} ›`/m.test(readFileSync(f, "utf8"))).map(rel);
    expect(code).toEqual([]);
  });
  it("a card that opens a window says so — no «›»", () => {
    expect(read("ui/listCard.tsx")).toContain("p.onPress && !p.sheet");
    for (const f of ["app/team.tsx", "app/estimate/templates.tsx", "features/ServiceCategoryPicker.tsx", "features/client/ClientDuplicates.tsx"]) expect(read(f), f).toMatch(/<ListCard\b[^>]*?\bsheet\b/);
  });
  it("a choice field shows «⌄», open «⌃»; a folded group the same", () => {
    expect(read("ui/selectField.tsx")).not.toContain('"chevronRight"');
    expect(read("ui/selectField.tsx")).toMatch(/\? "chevronUp" : "chevronDown"/);
    expect(read("ui/groupedList.tsx")).toContain('fold.open ? "chevronUp" : "chevronDown"');
  });
});
