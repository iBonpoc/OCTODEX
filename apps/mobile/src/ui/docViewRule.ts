/** The document view's rules (#4821, DS Б11), without react-native — tested in test/docViewRule.test.ts. */
import { print as P } from "@octo/design-tokens";
import { DOC_LANGS, type DocLang } from "@/i18n/translate";

/** The paper on screen: its margins (`pad`, CSS — printing has them from @page) and the page's footer after the text (a long e-mail breaks inside its card), not pinned to
 *  the frame's bottom edge (design review #4821 п.5: it lay on the edge). */
export function screenHtml(html: string, pad = `${P.pagePadMm}mm`): string {
  const css = `<style>@media screen{body{padding:${pad}}.foot{position:static}.card{overflow-wrap:anywhere}}</style>`;
  return html.includes("</head>") ? html.replace("</head>", `${css}</head>`) : css + html;
}

/** On a screen narrower than the paper the document is read at the screen's width (the text keeps its size — design review #4821
 *  п.1: the whole sheet at 0.45 is 5–6 px text); the whole sheet is a press away. As wide as the paper or wider: the sheet itself. */
export function readsAtWidth(roomPx: number, sheetPx: number): boolean {
  return roomPx < sheetPx;
}

/** How much the whole sheet is drawn: fitted to the room, never above 1. */
export function sheetScale(roomPx: number, sheetPx: number): number {
  if (sheetPx <= 0) return 1;
  return Math.min(1, roomPx / sheetPx);
}

/** The document's own language — `<html lang="…">` that docPage writes (rule 7: a client document is in the client's language); the
 *  view speaks it too. A page without one (a shop drawing) — null: the app's language. */
export function docLang(html: string): DocLang | null {
  const m = /<html[^>]*\blang="([a-z]{2})"/i.exec(html);
  const l = m?.[1]?.toLowerCase();
  return l && (DOC_LANGS as string[]).includes(l) ? (l as DocLang) : null;
}
