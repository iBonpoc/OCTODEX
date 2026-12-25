/**
 * What the drafts of a job do not say by themselves (docs/specs/90 §3.9, #5318 PR 90-2; rule 33: what is wrong, what to do, a button
 * there). The list of materials shows all of them; a draft — the ones about itself (its lines say theirs under the line).
 */
import { router } from "expo-router";
import { useStore } from "@/data/store";
import type { Job } from "@/data/types";
import { useI18n } from "@/i18n";
import type { JobOrderPlan } from "@/features/jobOrderPlan";
import { rowNoColor, type MaterialsBlock } from "@/features/jobMaterialsView";
import { Banner } from "@/ui/banner";
import { useDraftToast } from "@/features/useDraftToast";

export function JobOrderNotices({ job, plan, block, onRow }: { job: Job; plan: JobOrderPlan; block: MaterialsBlock | null; onRow: (key: string) => void }) {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useDraftToast();
  const openOrder = (id: string) => router.push(`/purchase-order/${id}`);
  const toEstimate = job.estimateId
    ? { label: t("stock90.openEstimate"), onPress: () => router.push(`/estimate/${job.estimateId}`) }
    : { label: t("stock90.openJob"), onPress: () => router.push(`/job/${job.id}`) };
  if (block === "job_closed") return <Banner tone="info" testID="mat-job-closed" title={t("stock90.closed")} hint={t("stock90.closedHint")} />;
  if (block === "need_unknown") return <Banner tone="warn" testID="mat-unknown" title={t("stock90.unknown")} hint={t("stock90.unknownHint")} action={toEstimate} />;
  const waits = plan.rows.filter((r) => !r.ready && !r.skipped);
  const noColor = plan.rows.filter((r) => rowNoColor(r) && !r.skipped);
  const nameOf = (id: string | undefined) => (db.suppliers ?? []).find((s) => s.id === id)?.name ?? t("po.noSupplier");
  const move = (orderId: string, lineId: string) => {
    const r = store.settleDraftLine(orderId, lineId, "move");
    if (r.ok) toast.show(t("stock90.moved"), r.undo);
    else toast.show(t("stock90.cannotMove"), undefined, "keep");
  };
  return (
    <>
      {waits.length ? (
        <Banner tone="warn" testID="mat-waits" title={t("stock90.waits", { n: waits.length })} hint={t("stock90.checkHint")} action={{ label: t("stock90.answer"), onPress: () => onRow(waits[0]!.key) }} />
      ) : null}
      {noColor.length ? <Banner tone="warn" testID="mat-color" title={t("stock90.noColorN", { n: noColor.length })} hint={t(job.estimateId ? "stock90.noColorHint" : "stock90.noColorHintJob")} action={toEstimate} /> : null}
      {plan.unreadable.length ? <Banner tone="warn" testID="mat-unreadable" title={t("stock90.unreadable", { name: plan.unreadable.join(", ") })} hint={t("stock90.unreadableHint")} action={toEstimate} /> : null}
      {plan.noVariant.map((x) => (
        <Banner key={x.lineId} tone="warn" testID="mat-line-color" title={t("stock90.draftNoColor", { name: x.name })} hint={t("stock90.draftNoColorHint")} action={{ label: t("stock90.openOrder"), onPress: () => openOrder(x.orderId) }} />
      ))}
      {plan.elsewhere.filter((x) => x.supplierId).map((x) => (
        <Banner key={x.lineId} tone="warn" testID="mat-elsewhere" title={t("stock90.elsewhere", { name: x.name })} hint={t("stock90.elsewhereHint", { supplier: nameOf(x.supplierId) })} action={{ label: t("stock90.move"), onPress: () => move(x.orderId, x.lineId) }} />
      ))}
      {plan.spare.map((x) => (
        <Banner key={x.orderId} tone="info" testID="mat-spare" title={t("stock90.spare")} hint={t("stock90.spareHint")} action={{ label: t("stock90.openOrder"), onPress: () => openOrder(x.orderId) }} />
      ))}
      {plan.extra.map((x) => (
        <Banner
          key={x.lineId}
          tone="warn"
          testID="mat-extra"
          title={t("stock90.extra", { name: x.name, qty: `${x.qty} ${x.unit}` })}
          hint={t("stock90.extraHint")}
          action={{ label: x.number ? t("stock90.openPo", { po: x.number }) : t("stock90.openOrder"), onPress: () => openOrder(x.orderId) }}
        />
      ))}
    </>
  );
}
