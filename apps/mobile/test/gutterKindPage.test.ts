import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { ru } from "../src/i18n/ru";

const screen = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
const panel = readFileSync(join(__dirname, "../src/modules/gutters/draw/AttrPanel.tsx"), "utf8");
const kindText = readFileSync(join(__dirname, "../src/modules/gutters/draw/kindText.ts"), "utf8");

// #4154, #4155 (founder 10.12): the gutter's window is titled by its kind; the kind of ONE line is changed on a page behind «Сменить вид ›»
describe("the gutter's window — kind as the title, the kind on a page (#4154, #4155)", () => {
  it("С1. the title is «<profile> <size>″» — K-Style 5″", () => {
    expect(ru["mod.gutters.win.runKind"].replace("{p}", ru["mod.gutters.attr.p.k"]).replace("{s}", "5")).toBe("K-Style 5″");
    expect(en["mod.gutters.win.runKind"].replace("{p}", en["mod.gutters.attr.p.fascia"]).replace("{s}", "6")).toBe("Fascia 6″");
    // #4159: the kind's words are one helper — the window's title and the downspout's «Gutter № 2 · K-Style 5″ · …» say it alike
    // #4177: the helper is one function for the window and the drawing's checks (`draw/kindText.ts`), the screen calls it
    expect(kindText).toContain('return attrs.size && !open.includes("size") ? t("mod.gutters.win.runKind" as DictKey, { p, s: attrs.size }) : p;');
    expect(screen).toContain("const runKindText = (r: DrawnRun) => kindTextOf(t, r.attrs);");
    expect(screen).toContain('const selTitle = sel && "a" in sel ? runKindText(sel)');
  });
  it("С1. a drawn line: «Сменить вид ›» in place of the tiles; the «Для новых» windows and a new drawing keep the tiles (no onKind there)", () => {
    expect(panel).toMatch(/onKind && !forNew \? \(/);
    expect(screen).toMatch(/<RunAttrsView key=\{sel\.id\}[^\n]*onKind=\{\(\) => setKindPage\(true\)\}/);
    // #4158: a drawn downspout has its page too (its window — the only other one); «Для новых» and a new drawing have none
    expect(screen.match(/onKind=\{\(\) => setKindPage/g)).toHaveLength(2);
    expect(screen).toMatch(/<DsAttrsView key=\{sel\.id\}[^\n]*onKind=\{\(\) => setKindPage\(true\)\}/);
  });
  it("С2. the page: the sheet's «‹ Назад» on the phone, its own «‹» in the column; a new pick closes it", () => {
    expect(screen).toContain("onBack={kindPage ? () => setKindPage(false) : undefined}");
    expect(screen).toContain('testID="attr-kind-back"');
    expect(screen).toContain("useEffect(() => setKindPage(false), [selected, sheet]);");
    // #4158: a gutter or a downspout — but not the short window of a downspout just set down (it has no «Сменить вид ›»)
    expect(screen).toContain('const kindPage = kindPage0 && !!sel && ("a" in sel || dsBrief !== sel.id);');
  });
});
