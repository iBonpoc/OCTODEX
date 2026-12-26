/**
 * #4260 / #4295 «Наряд» — the one way the screens make it: the job's paper, or one visit's (its window, crew, checklist), in the crew's
 * language (#4901: the first of the crew whose language is known), else in the app's; what goes in — `workOrderData` (the same rights: the gate code by `canSeeGateCode`, no money for anyone). A refused save — a toast.
 */
import { useStore } from "@/data/store";
import type { ID } from "@/data/types";
import { useI18n } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { useToast } from "@/ui/overlays";
import { companyForPortal } from "@/cloud/portal";
import { APP_NAME } from "@/config/product";
import { docDay } from "./docPdf";
import { saveEstimatePdf } from "./estimatePdf";
import { workOrderData, workOrderHtml } from "./workOrderPdf";

export function useWorkOrder(): (jobId: ID, visitId?: ID) => Promise<void> | undefined {
  const store = useStore();
  const { t, lang } = useI18n();
  const toast = useToast();
  return (jobId, visitId) => {
    const db = store.db;
    const w = workOrderData(db, jobId, { role: store.role, mode: store.mode, me: db.me, visitId });
    if (!w) return;
    // #4901 (rule 7): the crew's paper in the crew's language (the first of the visit's crew whose language is known), else mine
    const html = workOrderHtml(w, companyForPortal(db, store.companyName ?? APP_NAME), { lang: w.language ?? lang });
    // a visit's paper: its day in the file name too («Наряд JOB-0001 12-14-2026») — two visits' files do not collide
    // the file is the crew's paper too: its name in the paper's language
    const name = [tFor(w.language ?? lang)("wo.title"), w.number, w.visitDay ? docDay(w.visitDay).replace(/\//g, "-") : ""].filter(Boolean).join(" ");
    return saveEstimatePdf(html, name).catch(() => {
      toast.show(t("err.pdfSave"), undefined, { tone: "bad" });
    });
  };
}
