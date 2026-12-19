/** #4821 (DS Б11 «Просмотр документа»): the sheet fits the screen, never grows; the paper keeps its margins on screen only. */
import { describe, expect, it } from "vitest";
import { print } from "@octo/design-tokens";
import { docLang, readsAtWidth, screenHtml, sheetScale } from "../src/ui/docViewRule";

describe("document view", () => {
  it("fits the sheet to the room, never above actual size", () => {
    expect(sheetScale(366, 816)).toBeCloseTo(366 / 816);
    expect(sheetScale(1248, 816)).toBe(1);
    expect(sheetScale(366, 0)).toBe(1);
  });
  it("a phone reads at the screen's width (the text keeps its size), a wide screen shows the sheet", () => {
    expect(readsAtWidth(366, 816)).toBe(true);
    expect(readsAtWidth(796, 816)).toBe(true);
    expect(readsAtWidth(1248, 816)).toBe(false);
  });
  it("the page margins only on screen (printing has them from @page), inside <head>", () => {
    const html = screenHtml("<html><head><title>x</title></head><body>a</body></html>");
    expect(html).toContain(`@media screen{body{padding:${print.pagePadMm}mm}.foot{position:static}.card{overflow-wrap:anywhere}}`);
    expect(screenHtml("<head></head>", "12px")).toContain("body{padding:12px}");
    expect(html.indexOf("@media screen")).toBeLessThan(html.indexOf("</head>"));
    expect(screenHtml("<p>a</p>")).toMatch(/^<style>.*<p>a<\/p>$/);
  });
  it("speaks the document's language (rule 7), none — the app's", () => {
    expect(docLang('<!doctype html><html lang="es"><head>')).toBe("es");
    expect(docLang("<!doctype html><html><head>")).toBeNull();
    expect(docLang('<html lang="de">')).toBeNull();
  });
});
