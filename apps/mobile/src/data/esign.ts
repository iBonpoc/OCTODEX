/**
 * #5330: which E-SIGN consent the client was shown — the version of its words and the language of the block. The phone names them, the
 * server writes the text from its own list (app.esign_consents, migration 20261226330000). Taken when the client signs and kept in the
 * queued op: the words may change before the signature reaches the server.
 */
import type { DocLang } from "@/i18n/translate";

/** the version of `portal.consent`, `portal.consentNote`, `portal.consentNoteUs`: other words — a new row on the server and its date here (esignConsent.test.ts) */
export const ESIGN_VERSION = "2026-12-25";

export type ConsentShown = { version: string; lang: DocLang };
