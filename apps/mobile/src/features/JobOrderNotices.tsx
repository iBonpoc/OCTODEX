/**
 * What the drafts of a job do not say by themselves (docs/specs/90 §3.9, #5318 PR 90-2; rule 33: what is wrong, what to do, a button
 * there). The list of materials shows all of them; a draft — the ones about itself (its lines say theirs under the line).
 */
import { router, type Href } from "expo-router";
import { useStore } from "@/data/store";
import type { Job } from "@/data/types";
import { useI18n } from "@/i18n";
import type { JobOrderPlan } from "@/features/jobOrderPlan";
import { rowName, rowNoColor, type MaterialsBlock } from "@/features/jobMaterialsView";
import { modulePurchaseHold } from "@/modules/registry";
import { Banner } from "@/ui/banner";
import { useDraftToast } from "@/features/useDraftToast";

/** #5314: something in the job's drawing is not chosen (a colour) — nothing of it is ordered; what, and the way to choose it (`said` — the screen's main button is that way) */
export function OrderHold({ job, testID, said }: { job: Job; testID: string; said?: boolean }) {
  const { db } = useStore();
  const { t } = useI18n();
  const hold = modulePurchaseHold(db, job.id);
  return hold ? <Banner tone="info" testID={testID} title={t(hold.titleKey, { what: hold.what(t) })} hint={t("po.holdHint")} action={said ? undefined : { label: t("po.holdChoose"), onPress: () => router.push(hold.href as Href) }} /> : null;
}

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
  if (block === "not_chosen") return <OrderHold job={job} testID="mat-hold" />;
  const waits = plan.rows.filter((r) => !r.ready && !r.skipped);
  // #5318: an approved change order and the drawing do not agree, nobody said which counts
  const two = plan.rows.filter((r) => r.two && !r.two.by && !r.skipped);
  const answer = (r: (typeof two)[number], by: "order" | "measured") => {
    const res = store.answerNeed(job.id, { catalogItemId: r.item.id, ...(r.variant ? { variant: r.variant } : {}) }, by);
    if (res.ok) toast.show(t("stock90.chosen", { name: rowName(r) }), res.undo);
    else toast.show(t("stock90.cannot"), undefined, "keep");
  };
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
      {two.map((r) => (
        <Banner
          key={r.key}
          tone="warn"
          testID={`mat-two-${r.item.id}`}
          title={t("stock90.two", { order: `${r.two!.order} ${r.item.unit}`, measured: `${r.two!.measured} ${r.item.unit}` })}
          hint={t("stock90.twoHint", { name: rowName(r) })}
          action={{ label: t("stock90.pickOrder"), onPress: () => answer(r, "order") }}
          dismiss={{ label: t("stock90.pickMeasured"), onPress: () => answer(r, "measured") }}
        />
      ))}
      {noColor.length ? <Banner tone="warn" testID="mat-color" title={t("stock90.noColorN", { n: noColor.length })} hint={t(job.estimateId ? "stock90.noColorHint" : "stock90.noColorHintJob")} action={toEstimate} /> : null}
      {plan.unreadable.length ? <Banner tone="warn" testID="mat-unreadable" title={t("stock90.unreadable", { name: plan.unreadable.join(", ") })} hint={t("stock90.unreadableHint")} action={toEstimate} dismiss={job.estimateId ? { label: t("stock90.openJob"), onPress: () => router.push(`/job/${job.id}`) } : undefined} /> : null}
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
