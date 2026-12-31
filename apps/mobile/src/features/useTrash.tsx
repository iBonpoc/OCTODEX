import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import type { ID, TrashKind } from "@/data/types";
import { findJob } from "@/data/jobs";
import { useI18n, type DictKey } from "@/i18n";
import { canOpen } from "@/nav/roles";
import type { MenuItem } from "@/ui/overlays";
import { useToast } from "@/ui/overlays";
import { WhyNotSheet, type WhyNot } from "@/ui/whyNotSheet";
import { canTrash, trashBlock, type ClientHas, type TrashBlock } from "./trash";

/** what the toast says after «Удалить» */
export const TRASH_GONE = {
  estimate: "c5432.gone.estimate", lead: "c5432.gone.lead", customer: "c5432.gone.customer",
  task: "c5432.gone.task", expense: "c5432.gone.expense", catalog_item: "c5432.gone.catalog",
} as const satisfies Record<TrashKind, DictKey>;

/** the second line of the pale «Удалить» */
export const TRASH_NOTE = {
  signed: "c5432.note.signed", sentOnce: "c5432.note.sent", hasEstimate: "c5432.note.estimate", booked: "c5432.note.booked",
  wasBooked: "c5432.note.wasBooked", measured: "c5432.note.measured", hasDocs: "c5432.note.hasDocs",
} as const satisfies Record<TrashBlock, DictKey>;
/** …and what the press says; what to do — the screen's `way`, or the same words */
export const TRASH_WHY = {
  signed: "c5432.why.signed", sentOnce: "c5432.why.sent", hasEstimate: "c5432.why.estimate", booked: "c5432.why.booked",
  wasBooked: "c5432.why.wasBooked", measured: "c5432.why.measured", hasDocs: "c5432.why.archive",
} as const satisfies Record<TrashBlock, DictKey>;

/** what a client has, one word each: «Есть лиды, сметы.» */
export const CLIENT_HAS = {
  leads: "c5432.has.leads", visits: "c5432.has.visits", measured: "c5432.has.measured", estimates: "c5432.has.estimates", jobs: "c5432.has.jobs", money: "c5432.has.money",
} as const satisfies Record<ClientHas, DictKey>;

export interface TrashAction {
  /** «Удалить» for «⋯»: the last, red; pale with the reason when it cannot be done now; none — not this person's to delete (DS §12.2а) */
  items: MenuItem<"trash">[];
  /** the press of it */
  run: () => void;
  /** the sheet «Удалить нельзя» — drawn by the screen */
  sheet: ReactNode;
}

/**
 * #5432 (docs/specs/38-deletion.md §4.1, DS §12.2а, Б13 п.2): «Удалить» of one record — the same item, words, toast «Вернуть» and «Удалить
 * нельзя» on every screen. `after` — where the screen goes when the record is gone; `way` — what is done with a record that cannot be deleted
 * for this reason (DS §13.2, rule 33): the button of «Удалить нельзя» («Закрыть лид», «В архив»), the screen's own words for it.
 */
export function useTrash(kind: TrashKind, id: ID | undefined, { after, testID, way }: { after: () => void; testID: string; way?: (block: TrashBlock) => Partial<Pick<WhyNot, "text" | "go">> }): TrashAction {
  const { db, role, ...store } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [whyNot, setWhyNot] = useState<WhyNot | null>(null);
  const may = !!id && canTrash(db, role, kind, id);
  const block = may ? trashBlock(db, kind, id) : null;
  const run = () => {
    if (!may) return;
    if (!block) {
      toast.show(t(TRASH_GONE[kind]), store.trashRecords(kind, [id]));
      return after();
    }
    const words = [t(TRASH_WHY[block])];
    // what to do instead (DS §13.2)
    const job = block === "signed" ? db.jobs.find((j) => j.estimateId === id) : undefined;
    if (job) words.push(t("c5432.why.signedDo"));
    const own = way?.(block);
    setWhyNot({
      title: t("c5432.cant"),
      text: own?.text ?? words.join(" "),
      ...(job && findJob(db, job.id) && canOpen(role, `/job/${job.id}`) ? { go: { label: t("card.main.open_job"), onPress: () => router.push(`/job/${job.id}`) } } : own?.go ? { go: own.go } : {}),
    });
  };
  return {
    items: may ? [{ key: "trash", label: t("c5432.delete"), icon: "trash", destructive: true, undoable: true, ...(block ? { dim: true, note: t(TRASH_NOTE[block]) } : {}), testID }] : [],
    run,
    sheet: <WhyNotSheet why={whyNot} onClose={() => setWhyNot(null)} />,
  };
}
