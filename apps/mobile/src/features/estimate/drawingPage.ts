/**
 * #5555: the client's page with the drawing — what the person has chosen for this estimate, kept in its document (calc_inputs). The core knows only the choice; the page is
 * the module's (`ModuleDef.estimatePages`). No key — the page puts itself in: over the photo of the house when there is one that fits, else on white (the founder, 30.12).
 */
import type { Estimate, EstimateDoc } from "@/data/types";
import type { DocAttachPage } from "@/features/docPages";

export const DRAWING_PAGES = ["none", "scheme", "photo"] as const;
export type DrawingPage = (typeof DRAWING_PAGES)[number];
/** whose picture it is: a map asks to be named under it */
export const DRAWING_SOURCES = ["google", "own"] as const;
export type DrawingSource = (typeof DRAWING_SOURCES)[number];

/** the page is the drawing on white, there is no photo to ask for (the document's shape wants an id: this one is nobody's) */
export const NO_PHOTO = "00000000-0000-0000-0000-000000000000";
export const hasPhoto = (pg: Pick<DocAttachPage, "photo">): boolean => !!pg.photo && pg.photo.file !== NO_PHOTO;

type Doc = Pick<EstimateDoc, "drawingPage" | "drawingSource">;
/** what the page is now; `fits` — there is a photo it can stand on */
export const drawingPageOf = (doc: Doc, fits: boolean): DrawingPage =>
  doc.drawingPage === "none" || doc.drawingPage === "scheme" ? doc.drawingPage : fits ? "photo" : "scheme";

/** the source of this estimate's picture; none said — the last one chosen in the company by hand (the choice of the page is kept beside it; one the app wrote itself is no choice), else a map: that is where a straight picture of a roof is taken from */
export function drawingSourceOf(doc: Doc, estimates: readonly Pick<Estimate, "doc">[]): DrawingSource {
  const own = doc.drawingSource;
  if (own === "google" || own === "own") return own;
  let last: { at: string; s: DrawingSource } | undefined;
  for (const { doc: d } of estimates) {
    const s = d?.drawingSource, at = d?.savedAt ?? "";
    if (d?.drawingPage && (s === "google" || s === "own") && (!last || at > last.at)) last = { at, s };
  }
  return last?.s ?? "google";
}
