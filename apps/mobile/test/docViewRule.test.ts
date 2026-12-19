/** #4821 (DS Б11 «Просмотр документа»; founder 19.12: «Это должен быть четко А4 лист»): the sheet is A4 in whole pages, fitted to the
 *  screen, never grown; the paper keeps its margins on screen only; the view speaks the document's language. */
import { describe, expect, it } from "vitest";
import { print } from "@octo/design-tokens";
import { docLang, mmToPx, screenHtml, sheetHeight, sheetScale } from "../src/ui/docViewRule";

describe("document view", () => {
  it("the paper is A4", () => {
    expect(print.page).toEqual({ wMm: 210, hMm: 297 });
    expect(Math.round(mmToPx(print.page.wMm))).toBe(794);
  });
  it("whole A4 pages: a short document is one full page, a longer one the next whole page", () => {
    const page = mmToPx(print.page.hMm);
    expect(sheetHeight(400, page)).toBeCloseTo(page);
    expect(sheetHeight(page, page)).toBeCloseTo(page);
    expect(sheetHeight(page + 1, page)).toBeCloseTo(2 * page);
    expect(sheetHeight(0, page)).toBeCloseTo(page);
  });
  it("fits the sheet to the room, never above actual size; «Увеличить» — actual size", () => {
    expect(sheetScale(366, 794)).toBeCloseTo(366 / 794);
    expect(sheetScale(1248, 794)).toBe(1);
    expect(sheetScale(366, 794, true)).toBe(1);
    expect(sheetScale(366, 0)).toBe(1);
  });
  it("the page margins only on screen (printing has them from @page), inside <head>", () => {
    const html = screenHtml("<html><head><title>x</title></head><body>a</body></html>");
    expect(html).toContain(`@media screen{body{padding:${print.pagePadMm}mm}.foot{position:static}}`);
    expect(html.indexOf("@media screen")).toBeLessThan(html.indexOf("</head>"));
    expect(screenHtml("<p>a</p>")).toMatch(/^<style>.*<p>a<\/p>$/);
  });
  it("speaks the document's language (rule 7), none — the app's", () => {
    expect(docLang('<!doctype html><html lang="es"><head>')).toBe("es");
    expect(docLang("<!doctype html><html><head>")).toBeNull();
    expect(docLang('<html lang="de">')).toBeNull();
  });
});
