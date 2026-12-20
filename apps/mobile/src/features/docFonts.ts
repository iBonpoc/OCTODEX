/**
 * #4852 (DS §19.2б п.1): the documents' one font — Inter, embedded into the document itself, so a PDF made on any phone or
 * browser looks the same. A document's HTML stays a pure function of the data: its stylesheet carries only the mark
 * `DOC_FONTS_MARK`; the faces are put in at the moment the document is shown or saved (`withDocFonts`, estimatePdf.ts).
 * Two faces only — 400 and 600 (bold and semibold both draw with 600): the HTML stays under ~1 MB, the PDF keeps only the
 * letters it uses. A face that cannot be read leaves the system fallback (-apple-system, Helvetica, Arial) — never a failed PDF.
 */
import { Image, Platform } from "react-native";

import { DOC_FONTS_MARK } from "./docSheet";

export { DOC_FONTS_MARK };

type FontModule = number | string | { uri?: string; default?: string };

/** the URL a face is read from: the web — the bundled file's absolute address (the document view is an iframe `srcdoc`, a
 *  relative path resolves nowhere); a phone — the file itself as a data URL (expo-print's web view loads no app asset) */
async function faceSrc(mod: FontModule): Promise<string> {
  if (Platform.OS === "web") {
    const u = typeof mod === "string" ? mod : typeof mod === "object" ? (mod.uri ?? mod.default ?? "") : "";
    return new URL(u, globalThis.location?.href).href;
  }
  const uri = Image.resolveAssetSource(mod as number)?.uri ?? "";
  if (/^https?:/i.test(uri)) {
    // a development build reads its assets from the dev server: the web view loads them itself
    return uri;
  }
  const { File } = await import("expo-file-system");
  return `data:font/ttf;base64,${await new File(uri).base64()}`;
}

/** the @font-face rules of the two faces */
export async function docFontFaces(): Promise<string> {
  // required here, not at the top: a unit test of a document never loads the font files
  const inter = require("@expo-google-fonts/inter") as Record<string, FontModule>;
  const faces: [number, FontModule | undefined][] = [
    [400, inter.Inter_400Regular],
    [600, inter.Inter_600SemiBold],
  ];
  const rules = await Promise.all(
    faces.map(async ([w, mod]) => (mod === undefined ? "" : `@font-face { font-family: "Inter"; font-style: normal; font-weight: ${w}; src: url("${await faceSrc(mod)}") format("truetype"); }`)),
  );
  return rules.filter(Boolean).join("\n");
}

let faces: Promise<string> | undefined;

/** the document with its font faces in; a document without the mark (an older layout) goes as it is */
export async function withDocFonts(html: string): Promise<string> {
  if (!html.includes(DOC_FONTS_MARK)) return html;
  try {
    faces ??= docFontFaces();
    return html.replace(DOC_FONTS_MARK, await faces);
  } catch {
    faces = undefined;
    return html;
  }
}
