/**
 * #4901: my language is known to the company — the language of my app goes to my row of the team (public.users.locale,
 * `setMyLanguage`) when I sign in on this device and when I change it in «Настройки» (`languageStep`); the crew's papers (the work
 * order) are printed in it (rule 7: to the crew — the worker's language). Only in the cloud: the demo knows mine from the seed.
 * Nothing on screen; a refused write is quiet (QUIET_REJECTED) and is not tried again until the language changes.
 */
import { useEffect } from "react";
import { useStore } from "@/data/store";
import { usePersistentState } from "@/data/persist";
import { useI18n } from "@/i18n";
import { languageStep, type LanguageSent } from "./myLanguageRule";

export function MyLanguageSync() {
  const store = useStore();
  const { lang } = useI18n();
  const [sent, setSent, ready] = usePersistentState<LanguageSent>("octo.langSent.v1", {});
  const cloud = store.mode === "cloud";
  const meId = store.db.members.some((m) => m.id === store.db.me) ? store.db.me : undefined;
  const known = store.db.members.find((m) => m.id === meId)?.language;
  useEffect(() => {
    if (!cloud || !ready) return;
    const step = languageStep(sent, meId, lang, known);
    if (step === "none") return;
    if (step === "write") store.setMyLanguage(lang);
    setSent({ ...sent, [meId!]: lang });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, ready, meId, lang, known, sent]);
  return null;
}
