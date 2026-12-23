/**
 * #5119 «Похоже, клиент уже есть» before a client made by hand is written: the same question as a lead's (../lead/matchQuestion). «Новый
 * клиент» — made as typed; «Тот же клиент» — his card opens, or he goes to the estimate / the measurement that waits (`goes`), with the
 * typed address when he has none like it. Another phone or email is only named: it is not written to him.
 */
import { useCallback, useRef, type ReactNode } from "react";
import type { GuardedUndo } from "@/data/undo";
import { useStore } from "@/data/store";
import type { DB, ID } from "@/data/types";
import { uid } from "@/features/estimateDoc";
import { matchReasonOf, reasonText } from "@/features/lead/matchReason";
import { useMatchQuestion } from "@/features/lead/matchQuestion";
import { newClientMatch, sameClientPlan, type TypedClient } from "@/features/newClientMatch";
import { useI18n, type DictKey } from "@/i18n";
import { useToast } from "@/ui/overlays";

export type NewClientAnswer =
  | { go: "new" }
  /** closed, or nothing may be made for him (said): the form stays */
  | { go: "no" }
  /** `said` — what was written to him, with its «Вернуть»; nothing written — neither */
  | { go: "same"; customerId: ID; propertyId?: ID; name: string; said?: string; undo?: GuardedUndo };

interface Asked { who: TypedClient; goes: boolean }

export function useNewClientMatch(): { ask: (who: TypedClient, goes: boolean) => Promise<NewClientAnswer>; sheet: ReactNode } {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const latest = useRef(store);
  latest.current = store;
  const { ask: question, sheet } = useMatchQuestion<Asked, NewClientAnswer>({
    find: ({ who }, not) => {
      const { db, role } = latest.current;
      const found = newClientMatch(db as DB, role, who, not);
      return found.length ? found : null;
    },
    why: ({ who }, found) => {
      const r = matchReasonOf(who, found);
      return { text: reasonText(r, undefined, t), said: r.said };
    },
    tail: ({ who, goes }, c) => {
      const plan = sameClientPlan(latest.current.db as DB, latest.current.role, who, c.id, goes);
      return [
        ...(plan.add ? [t("newMatch.add", { address: [plan.add.address, plan.add.city].filter(Boolean).join(", ") })] : []),
        ...(plan.left.length ? [t("newMatch.left", { list: plan.left.join(", ") })] : []),
      ];
    },
    pickA11y: (c) => t("newMatch.sameA11y", { name: c.name }),
    pick: ({ who, goes }, c) => {
      // of what is true now: he may have been merged or marked while the question stood
      const s = latest.current;
      const plan = sameClientPlan(s.db as DB, s.role, who, c.id, goes);
      if (plan.stop) {
        toast.show(t(plan.stop === "refused" ? "leadMatch.refused" : "newMatch.gone"));
        return { go: "no" };
      }
      const propertyId = plan.add ? uid() : plan.propertyId;
      const undos = [
        ...(plan.add ? [s.saveProperty({ id: propertyId!, customerId: c.id, ...plan.add, stories: 1 })] : []),
        ...(plan.activate ? [s.setCustomerStatus(c.id, "active")] : []),
      ];
      const said: DictKey = plan.add ? (plan.activate ? "newMatch.addedActive" : "newMatch.added") : "newMatch.active";
      return { go: "same", customerId: c.id, propertyId, name: c.name, ...(undos.length ? { said: s.online ? t(said, { name: c.name }) : t("offline.queued"), undo: s.undoTogether(undos) } : {}) };
    },
    pickNew: () => ({ go: "new" }),
    closed: { go: "no" },
    gone: { go: "no" },
  });
  const ask = useCallback((who: TypedClient, goes: boolean) => question({ who, goes }) ?? Promise.resolve<NewClientAnswer>({ go: "new" }), [question]);
  return { ask, sheet };
}
