/** #4821 (DS Б11 «Просмотр документа»): the sheet fits the screen, never grows; the paper keeps its margins on screen only. */
import { describe, expect, it } from "vitest";
import { print } from "@octo/design-tokens";
import { docLang, screenHtml, sheetScale } from "../src/ui/docViewRule";

describe("document view", () => {
  it("fits the sheet to the room, never above actual size", () => {
    expect(sheetScale(366, 816, false)).toBeCloseTo(366 / 816);
    expect(sheetScale(1248, 816, false)).toBe(1);
    expect(sheetScale(366, 816, true)).toBe(1);
    expect(sheetScale(366, 0, false)).toBe(1);
  });
  it("the page margins only on screen (printing has them from @page), inside <head>", () => {
    const html = screenHtml("<html><head><title>x</title></head><body>a</body></html>");
    expect(html).toContain(`@media screen{body{padding:${print.pagePadMm}mm}}`);
    expect(html.indexOf("@media screen")).toBeLessThan(html.indexOf("</head>"));
    expect(screenHtml("<p>a</p>")).toMatch(/^<style>.*<p>a<\/p>$/);
  });
  it("speaks the document's language (rule 7), none — the app's", () => {
    expect(docLang('<!doctype html><html lang="es"><head>')).toBe("es");
    expect(docLang("<!doctype html><html><head>")).toBeNull();
    expect(docLang('<html lang="de">')).toBeNull();
  });
});
