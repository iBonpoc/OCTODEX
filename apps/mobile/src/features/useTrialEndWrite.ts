/** #2166: «Написать нам» of a module whose trial is over — the hook the screens call (the pure parts — `trialEnd.ts`) */
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { moduleDef } from "@/modules/registry";
import { useToast } from "@/ui/overlays";
import { openTrialEndMail, trialEndMail } from "./trialEnd";

/** the screens' one call: «Написать нам» for this module (the letter filled from the store; no mail app → the address copied) */
export function useTrialEndWrite(moduleKey: string): () => void {
  const store = useStore();
  const { t, day } = useI18n();
  const toast = useToast();
  return () => {
    const d = moduleDef(moduleKey);
    const c = store.db.company;
    const m = trialEndMail(
      c ? { id: c.id, name: c.name, dba: c.dba } : undefined,
      { name: d ? t(d.nameKey ?? d.titleKey) : moduleKey, trialEndsAt: c?.modules?.[moduleKey]?.trialEndsAt },
      t,
      day,
    );
    void openTrialEndMail(m, (email) => toast.show(t("mod.trialEnd.copied", { email })));
  };
}
