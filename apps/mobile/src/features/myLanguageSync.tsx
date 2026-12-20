/**
 * #4901: my language is known to the company — the language of my app goes to my row of the team (public.users.locale,
 * `setMyLanguage`) when I sign in and when I change it in «Настройки»; the crew's papers (the work order) are printed in it
 * (rule 7: to the crew — the worker's language). Nothing on screen; the same language writes nothing.
 */
import { useEffect } from "react";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";

export function MyLanguageSync() {
  const store = useStore();
  const { lang } = useI18n();
  const me = store.db.members.find((m) => m.id === store.db.me);
  const known = me?.language;
  useEffect(() => {
    // my row is not loaded yet (the first cloud load) — wait for it; then only a difference is written
    if (!me || known === lang) return;
    store.setMyLanguage(lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, known, !!me]);
  return null;
}
