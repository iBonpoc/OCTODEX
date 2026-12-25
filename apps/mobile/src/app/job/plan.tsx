/**
 * «Материалы для работы» (docs/specs/90 §3.1, #5318 PR 90-2): everything the job needs, by supplier — how much to order, what is in an
 * order already, our own, what is not ordered («Вернуть в заказ»). A row opens its window; «Сделать заказы (N)» makes and brings up to
 * date the drafts, nothing is sent. The office only; no prices here.
 */
import { useCallback, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { JobMaterialSheet } from "@/features/JobMaterialSheet";
import { JobOrderNotices } from "@/features/JobOrderNotices";
import { materialsBlock, rowName, rowNoColor, rowSupplierId } from "@/features/jobMaterialsView";
import type { JobMaterialRow } from "@/features/jobMaterials";
import { canEditOrders, ordersOfJob } from "@/features/purchaseOrders";
import { useSyncDrafts } from "@/features/useSyncDrafts";
import { EditorScreen } from "@/ui/templates";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { Empty, Screen } from "@/ui/surfaces";
import { Banner } from "@/ui/banner";

export default function JobMaterials() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const store = useStore();
  const { db, role } = store;
  const { t } = useI18n();
  const help = useHelp("jobMaterials");
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const job = db.jobs.find((j) => j.id === jobId);
  const back = () => (router.canGoBack() ? router.back() : router.replace(job ? `/job/${job.id}` : "/jobs"));
  useSyncDrafts(job?.id, canEditOrders(role));
  const sending = useRef(false);
  useFocusEffect(useCallback(() => { sending.current = false; }, []));
  if (!job) {
    return (
      <Screen title={t("stock90.title")} back={back}>
        <Empty icon="wrench" title={t("clients.empty")} />
      </Screen>
    );
  }
  const plan = store.jobOrderPlan(job.id);
  const block = materialsBlock(db, job, store.mode === "cloud");
  const readOnly = !!block || !!db.jobMaterialsLegacy || !!db.purchaseOrdersLegacy;
  const rows = plan.rows;
  const orders = ordersOfJob(db, job.id);

  // numbers come from the server: an order not there yet is told in words
  const sentTo = (r: JobMaterialRow) => [...new Set(r.inOrders.flatMap((o) => o.number ?? []))].join(", ");
  const draftOf = (r: JobMaterialRow) => [...new Set(r.draftIds.flatMap((id) => orders.find((o) => o.id === id)?.number ?? []))].join(", ");
  const line = (r: JobMaterialRow) => {
    const unit = r.item.unit;
    const behind = plan.behind.find((b) => b.key === r.key);
    const lines = [
      ...(r.inOrders.length ? [{ text: sentTo(r) ? t("stock90.inOrderQty", { po: sentTo(r), qty: `${r.ordered} ${unit}` }) : t("stock90.orderedNoNum", { qty: `${r.ordered} ${unit}` }), icon: "send" as const, wrap: true, testID: `mat-in-order-${r.item.id}` }] : []),
      ...(!r.skipped && Number(r.own) > 0 ? [{ text: t("stock90.ownLine", { qty: `${r.own} ${unit}` }), icon: "box" as const, testID: `mat-own-${r.item.id}` }] : []),
      ...(r.draftIds.length && !r.skipped && Number(r.order) > 0 && !behind ? [{ text: draftOf(r) ? t("stock90.inDraft", { po: draftOf(r) }) : t("stock90.inDraftNoNum"), testID: `mat-in-draft-${r.item.id}` }] : []),
    ];
    const extraStatus = !r.ready
      ? { status: "warn" as const, label: t("stock90.checkShort") }
      : behind
        ? { status: "warn" as const, label: t("stock90.behindShort", { qty: `${behind.qty}`, now: `${behind.now}` }) }
        : rowNoColor(r) && !r.skipped
          ? { status: "warn" as const, label: t("stock90.noColor") }
          : undefined;
    return { lines, extraStatus };
  };
  const row = (r: JobMaterialRow, figure: boolean) => {
    const { lines, extraStatus } = line(r);
    return (
      <GroupRow
        key={r.key}
        testID={`mat-row-${r.item.id}`}
        title={rowName(r)}
        subtitle={t("stock90.need", { qty: `${r.need} ${r.item.unit}` })}
        lines={lines}
        extraStatus={extraStatus}
        cols={figure && r.ready ? [{ label: t("stock90.toOrder"), value: `${r.order} ${r.item.unit}` }] : undefined}
        wrap
        chevron
        onPress={() => setOpen(r.key)}
      />
    );
  };

  const toOrder = rows.filter((r) => !r.skipped && (Number(r.order) > 0 || !r.ready));
  const rest = rows.filter((r) => !toOrder.includes(r) && !r.skipped);
  const ordered = rest.filter((r) => r.inOrders.length || Number(r.ordered) > 0);
  const own = rest.filter((r) => !ordered.includes(r));
  const skipped = rows.filter((r) => r.skipped);
  const suppliers = [...new Set(toOrder.map((r) => rowSupplierId(r) ?? ""))];
  const supName = (id: string) => (db.suppliers ?? []).find((s) => s.id === id)?.name ?? t("po.noSupplier");

  const putBack = (r: JobMaterialRow) => {
    const res = store.setJobMaterial(job.id, { catalogItemId: r.item.id, ...(r.variant ? { variant: r.variant } : {}) }, { skipped: false });
    if (res.ok) toast.show(t("stock90.returned", { name: rowName(r) }), res.undo);
    else toast.show(t("stock90.cannot"));
  };
  // everything is sent: said, with the way to the order (the newest one)
  const lastSent = orders.find((o) => o.status !== "draft" && o.status !== "cancelled");
  const allOrdered = !block && !!lastSent && rows.length > 0 && !toOrder.length && ordered.length > 0;
  // «Сделать заказы (N)»: the drafts to make and to bring up to date; a colour not chosen keeps the order closed (§3.10)
  const pending = plan.make.length + plan.change.filter((c) => c.order.status !== "cancelled").length;
  const colorOpen = rows.some((r) => rowNoColor(r) && !r.skipped);
  const make = () => {
    if (sending.current) return;
    sending.current = true;
    const { ids, made, updated, undo, reason } = store.makeJobOrders(job.id);
    if (reason || (!made && !updated)) {
      sending.current = false;
      toast.show(t("stock90.cannot"));
      return;
    }
    toast.show(made ? t("po.made", { n: made }) : t("stock90.synced"), undo);
    if (ids.length === 1) router.push(`/purchase-order/${ids[0]}`);
    else sending.current = false;
  };
  return (
    <>
      <EditorScreen
        testID="job-materials"
        title={t("stock90.title")}
        state={[job.title, job.number].filter(Boolean).join(" · ")}
        help={help}
        back={back}
        dirty={false}
        save={!readOnly && !colorOpen && pending > 0 ? { label: t("stock90.make", { n: pending }), icon: "cart", testID: "mat-make", onPress: make } : undefined}
      >
        {canEditOrders(role) ? <JobOrderNotices job={job} plan={plan} block={block} onRow={setOpen} /> : null}
        {allOrdered ? (
          <Banner tone="info" testID="mat-all-ordered" title={t("stock90.allOrdered")} hint={t("stock90.allOrderedHint")} action={{ label: lastSent!.number ? t("stock90.openPo", { po: lastSent!.number }) : t("stock90.openOrder"), onPress: () => router.push(`/purchase-order/${lastSent!.id}`) }} />
        ) : null}
        {!rows.length && !block ? <Empty testID="mat-empty" icon="box" title={t("stock90.empty")} hint={t("stock90.emptyHint")} /> : null}
        {suppliers.map((id) => {
          const list = toOrder.filter((r) => (rowSupplierId(r) ?? "") === id);
          return (
            <ListGroup key={id || "none"} title={supName(id)} count={list.length} separate testID={`mat-group-${id || "none"}`}>
              {list.map((r) => row(r, true))}
            </ListGroup>
          );
        })}
        {ordered.length ? (
          <ListGroup title={t("stock90.group.ordered")} count={ordered.length} separate testID="mat-group-ordered">
            {ordered.map((r) => row(r, false))}
          </ListGroup>
        ) : null}
        {own.length ? (
          <ListGroup title={t("stock90.group.own")} count={own.length} separate testID="mat-group-own">
            {own.map((r) => row(r, false))}
          </ListGroup>
        ) : null}
        {skipped.length ? (
          <ListGroup title={t("stock90.group.skip")} count={skipped.length} separate testID="mat-group-skip">
            {skipped.map((r) => (
              <GroupRow
                key={r.key}
                testID={`mat-row-${r.item.id}`}
                title={rowName(r)}
                subtitle={t("stock90.need", { qty: `${r.need} ${r.item.unit}` })}
                wrap
                verb={readOnly ? undefined : { label: t("stock90.putBack"), onPress: () => putBack(r), testID: `mat-back-${r.item.id}` }}
              />
            ))}
          </ListGroup>
        ) : null}
      </EditorScreen>
      <JobMaterialSheet job={job} rows={rows} rowKey={open} onClose={() => setOpen(null)} readOnly={readOnly} />
    </>
  );
}
