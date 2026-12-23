/**
 * #5132 (DS §13 «Скелетон»): the company's first read on this device — signed in, nothing of the company on the phone yet, the
 * server not answered. Then a screen has nothing to show and must not say «пусто». The rule — `firstLoadRule.ts`.
 */
import { useStore } from "@/data/store";
import { firstLoadWaiting } from "./firstLoadRule";

export function useFirstLoad(): boolean {
  const { mode, online, syncError, db } = useStore();
  return firstLoadWaiting({ mode, online, failed: !!syncError, company: !!db.company, records: db.customers.length + db.leads.length + db.jobs.length + db.estimates.length });
}
