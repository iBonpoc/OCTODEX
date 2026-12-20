/**
 * #4901: when the phone writes my language to my row of the team — pure (no react-native), tested in test/myLanguage.test.ts.
 * Only when I sign in on this device and when I change the language: the phone remembers the language it last sent for each
 * person. Never «whatever differs from the server»: two devices in two languages would overwrite each other on every load, and
 * a refused write would come back after every reload.
 */
import type { DocLang } from "@/i18n/translate";

export type LanguageSent = Record<string, DocLang>;

/** what to do now: nothing, only remember (the server already has it), or write */
export function languageStep(sent: LanguageSent, me: string | undefined, lang: DocLang, known: DocLang | undefined): "none" | "remember" | "write" {
  // my row is not loaded yet (the first cloud load): wait
  if (!me) return "none";
  if (sent[me] === lang) return "none";
  return known === lang ? "remember" : "write";
}
