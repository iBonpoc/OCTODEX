import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * #4022 (founder 09.12.2026: «не должны быть все страницы чертежа сразу видно… свернуты, и их можно было бы разворачивать»): on screen
 * every attached page of an estimate (the drawing) is a folded `Collapsible` with a small picture; the PDF keeps every page open.
 */
const read = (p: string) => readFileSync(new URL(`../src/features/${p}`, import.meta.url), "utf8");
describe("the estimate's attached pages are folded on screen (#4022)", () => {
  const view = read("DocPagesView.tsx");
  it("each page is a Collapsible, shut by default (no defaultOpen / open), with the sheet as its preview", () => {
    expect(view).toMatch(/<Collapsible[^>]*testID=\{`doc-page-\$\{pg\.id\}-toggle`\}/);
    expect(view).toMatch(/<Collapsible[^>]*preview=\{pg\.items\.length \? <DocSheet sheet=\{pg\} \/> : undefined\}/);
    expect(view).not.toMatch(/<Collapsible[^>]*(defaultOpen|open=)/);
  });
  it("the PDF draws every page as before — paper is not tapped", () => {
    expect(read("docPages.ts")).not.toMatch(/Collapsible|<details/);
  });
});
