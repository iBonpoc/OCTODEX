/**
 * «Выезжаю» — the ONE handler of the step «On my way» for every card (#4812 / #4851, rule 34: one action — one place, one work):
 * the location question (once, `useConsentQuestion`), the visit's step is set (`store.advanceVisit`, the toast carries «Вернуть»),
 * then the phone's SMS to the client with the time of THAT visit in the client's language (rule 7). With no phone the step is still set and
 * the toast says the SMS did not go. The visit's own screen does the same by its own copy (visit/[id].tsx `enRoute`).
 * A hook: it stands above the screen's early returns; `consentVisit` is the visit the question is about (today's mine, else the next).
 */
import { Linking } from "react-native";
import type { Visit } from "@/data/types";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { enRouteSms } from "@/features/jobHistory";
import { useConsentQuestion } from "@/features/LocationParts";
import { smsWithBody } from "@/features/sms";
import { haptics } from "@/ui/haptics";
import { useToast } from "@/ui/overlays";
export function useEnRoute(consentVisit: Visit | undefined) {
  const store = useStore();
  const { t, time } = useI18n();
  const toast = useToast();
  const consent = useConsentQuestion(consentVisit);
  const run = (v: Visit | undefined, o: { customerId?: string; tel: string }) =>
    consent.ask(() => {
      if (!v) return;
      haptics.medium();
      const undo = store.advanceVisit(v.id);
      toast.show(store.online ? (o.tel ? t("proto.visit.enRouteDone") : t("job4812.enRouteNoPhone")) : t("offline.queued"), undo);
      if (o.tel) Linking.openURL(smsWithBody(o.tel, enRouteSms(store.db, o.customerId, time(v.start)))).catch(() => {});
    });
  return { run, sheet: consent.sheet };
}
