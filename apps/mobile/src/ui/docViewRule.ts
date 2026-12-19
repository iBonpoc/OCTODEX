/** The document view's rules (#4821, DS Б11), without react-native — tested in test/docViewRule.test.ts. */
import { print as P } from "@octo/design-tokens";
import { DOC_LANGS, type DocLang } from "@/i18n/translate";

/** The paper on screen keeps its margins (printing has them from @page). */
export function screenHtml(html: string): string {
  const css = `<style>@media screen{body{padding:${P.pagePadMm}mm}}</style>`;
  return html.includes("</head>") ? html.replace("</head>", `${css}</head>`) : css + html;
}

/** How much the sheet is drawn: fitted to the room (never above 1), or its actual size. */
export function sheetScale(roomPx: number, sheetPx: number, actual: boolean): number {
  if (actual || sheetPx <= 0) return 1;
  return Math.min(1, roomPx / sheetPx);
}

/** The document's own language — `<html lang="…">` that docPage writes (rule 7: a client document is in the client's language); the
 *  view speaks it too. A page without one (a shop drawing) — null: the app's language. */
export function docLang(html: string): DocLang | null {
  const m = /<html[^>]*\blang="([a-z]{2})"/i.exec(html);
  const l = m?.[1]?.toLowerCase();
  return l && (DOC_LANGS as string[]).includes(l) ? (l as DocLang) : null;
}
