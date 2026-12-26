/**
 * The document view's state (#4821, DS Б11) without react-native: `showDocument` is called by `features/estimatePdf.ts` (and so by
 * unit tests in node), the view (`docViewer.tsx`) listens. One document at a time.
 */
import type { DocLang } from "@/i18n/translate";

export interface ShownDoc {
  /** the document as one HTML page (`sheetPage`, DS §19.2б) */
  html: string;
  /** the name over the sheet and the file name «Save as PDF» offers */
  title: string;
  /** the paper, mm, when it is not A4 (the shop drawings' 11 × 17 in) */
  page?: { wMm: number; hMm: number };
  /** #5378: the client's page `/p/` — the window's own buttons in the client's language (rule 7); none — the app's */
  lang?: DocLang;
}

let current: ShownDoc | null = null;
/** how many times a document was opened — the view is mounted anew at each opening, so it stands over a sheet opened before it
 *  (a later window is drawn over an earlier one); at the close it stays, so it fades out */
let opened = 0;
export const openedCount = () => opened;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const subscribeDocument = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const readDocument = () => current;

/** Opens the document in the viewer (web). Nothing prints. */
export function showDocument(doc: ShownDoc): void {
  current = doc;
  opened++;
  emit();
}
export function closeDocument(): void {
  current = null;
  emit();
}
