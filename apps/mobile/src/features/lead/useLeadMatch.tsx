/**
 * #4841 «Тот же клиент / Новый клиент»: the one question before a lead without a client gets one — the inspection, the estimate, «Сделать
 * клиентом», an estimate from a module's thing. WHEN to ask is the rule's (`leadClientMatch`, act `ask`); a sure match is linked by itself,
 * nothing found — a new client, both without a question. The answer goes into the action itself: one write, one «Вернуть»; a closed
 * question changes nothing. Two outcomes stop the action: the question closed, and a client marked «do not service» — the lead is linked
 * to it (with «Вернуть») and the reason is said. A tech is never asked (he cannot change a lead's client).
 *   const match = useLeadMatch(); … const r = await match.ask(leadId); if (r.go) store.bookLead(id, at, r.answer); … {match.sheet}
 */
import { useCallback, useRef, type ReactNode } from "react";
import { NO_UNDO } from "@/data/undo";
import { useStore } from "@/data/store";
import type { Customer, DB, Lead } from "@/data/types";
import { canServe } from "@/features/clients";
import { leadClientMatch, type LeadClientAnswer } from "@/features/leads";
import { useI18n } from "@/i18n";
import { useConfirm } from "@/ui/confirmDialog";
import { useToast } from "@/ui/overlays";
import { linkedMeanwhile } from "./matchFacts";
import { useMatchQuestion } from "./matchQuestion";
import { matchReason, reasonText } from "./matchReason";

export type LeadMatchResult = { go: true; answer?: LeadClientAnswer } | { go: false; /** the reason and its «Вернуть» are on a toast already */ said?: true; /** the lead got its client while the question waited: said, nothing done — a form under the question stays */ linked?: true; /** the screen has gone with the question open («Назад» of the browser): go nowhere from here */ gone?: true };

/** «Не обслуживаем» — «Тот же клиент» asks first, with the reason; true — link the lead all the same */
export function useRefusedConfirm(): [ReactNode, (c: Customer) => Promise<boolean>] {
  const { t } = useI18n();
  const [dialog, ask] = useConfirm();
  const confirm = useCallback(
    async (c: Customer) => {
      const reason = c.statusReason?.trim().replace(/[.!\s]+$/, "");
      const key = await ask({
        title: t("leadMatch.confirm.title", { name: c.name }),
        text: reason ? t("leadMatch.confirm.textWhy", { reason }) : t("leadMatch.confirm.text"),
        actions: [{ key: "back", label: t("k1.back"), tone: "cancel", testID: "lead-refused-back" }, { key: "link", label: t("leadMatch.confirm.yes"), testID: "lead-refused-yes" }],
        testID: "lead-refused-ask",
      });
      return key === "link";
    },
    [ask, t],
  );
  return [dialog, confirm];
}

export function useLeadMatch(): { ask: (leadId: string, not?: readonly string[]) => Promise<LeadMatchResult>; sheet: ReactNode; asking: boolean; /** the question is not over yet — also while the client is looked at */ pending: boolean } {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [dialog, confirmRefused] = useRefusedConfirm();
  const latest = useRef(store);
  latest.current = store;
  /** the lead has its client already (linked meanwhile): said, and nothing is done with the old question */
  const saidLinked = (leadId: string): LeadMatchResult | undefined => {
    const name = linkedMeanwhile(latest.current.db, leadId);
    if (!name) return undefined;
    toast.show(t("leadMatch.alreadyLinked", { name }), undefined, { tone: "bad" });
    return { go: false, linked: true };
  };
  const { ask: question, ...shown } = useMatchQuestion<{ id: string; lead?: Lead }, LeadMatchResult>({
    find: ({ id }, not) => {
      const { db, role } = latest.current;
      const lead = db.leads.find((l) => l.id === id);
      const match = lead && role !== "tech" ? leadClientMatch(db as DB, lead, not) : null;
      return match?.act === "ask" ? match.ask : null;
    },
    over: ({ id }) => saidLinked(id),
    // `lead` — as it was asked: it may be gone while the sheet is still drawn
    why: ({ id, lead: was }, found) => {
      const lead = latest.current.db.leads.find((l) => l.id === id) ?? was!;
      const reason = matchReason(lead, found);
      return { text: reasonText(reason, lead.name, t), said: reason.said };
    },
    pick: async ({ id }, c) => {
      if (canServe(latest.current.db, c.id)) return { go: true, answer: { link: c.id } };
      // «не обслуживаем»: asked first; yes — the lead is his, and nothing new is made for him (the reason is on the lead's card too)
      if (!(await confirmRefused(c))) return undefined;
      const linked = saidLinked(id);
      if (linked) return linked;
      const undo = latest.current.linkLeadToClient(id, c.id);
      if (undo !== NO_UNDO) toast.show(t("leadMatch.stopped", { name: c.name }), undo);
      return { go: false, said: true };
    },
    pickNew: (_id, not) => ({ go: true, answer: { not } }),
    closed: { go: false },
    gone: { go: false, gone: true },
    inside: dialog,
  });
  const ask = useCallback(
    (leadId: string, not: readonly string[] = []) => question({ id: leadId, lead: latest.current.db.leads.find((l) => l.id === leadId) }, not) ?? Promise.resolve<LeadMatchResult>(not.length ? { go: true, answer: { not: [...not] } } : { go: true }),
    [question],
  );
  return { ask, ...shown };
}
