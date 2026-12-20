/** The document view's rules (#4821, DS Б11), without react-native — tested in test/docViewRule.test.ts. */
import { print as P } from "@octo/design-tokens";
import { DOC_LANGS, type DocLang } from "@/i18n/translate";

/** CSS units — not design values */
export const CSS_PX_PER_IN = 96;
const MM_PER_IN = 25.4;
export const mmToPx = (mm: number) => (mm * CSS_PX_PER_IN) / MM_PER_IN;

/** The paper on screen: its margins (printing has them from @page) and the page's footer after the text, not pinned to the frame's
 *  bottom edge (design review #4821 п.5). */
export function screenHtml(html: string): string {
  const css = `<style>@media screen{body{padding:${P.pagePadMm}mm}.foot{position:static}}</style>`;
  return html.includes("</head>") ? html.replace("</head>", `${css}</head>`) : css + html;
}

/** The sheet's height: whole pages of the paper (founder 19.12: «четко А4 лист») — a short invoice is one full page, a long estimate
 *  two or three; never a strip cut at the text's end. */
export function sheetHeight(contentPx: number, pagePx: number): number {
  return Math.max(1, Math.ceil(contentPx / pagePx - 1e-6)) * pagePx;
}

/** How much the sheet is drawn: the whole sheet's width fitted to the room (never above 1), or its actual size. */
export function sheetScale(roomPx: number, sheetPx: number, actual = false): number {
  if (actual || sheetPx <= 0) return 1;
  return Math.min(1, roomPx / sheetPx);
}

/** The document's own language — `<html lang="…">` that `sheetPage` writes (rule 7: a client document is in the client's language); the
 *  view speaks it too. A page without one (a shop drawing) — null: the app's language. */
export function docLang(html: string): DocLang | null {
  const m = /<html[^>]*\blang="([a-z]{2})"/i.exec(html);
  const l = m?.[1]?.toLowerCase();
  return l && (DOC_LANGS as string[]).includes(l) ? (l as DocLang) : null;
}
