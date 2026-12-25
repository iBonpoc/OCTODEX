/**
 * «Материалы для работы» (docs/specs/90 §3.1, #5318 PR 90-2): everything the job needs, by supplier — how much to order, what is in an
 * order already, our own, what is not ordered («Вернуть в заказ»). A row opens its window; «Сделать заказы (N)» makes and brings up to
 * date the drafts, nothing is sent. The office only; no prices here.
 */
import { useCallback, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useDayWord } from "@/features/useDayWord";
import type { PurchaseOrder } from "@/data/types";
import { useHelp } from "@/features/help/useHelp";
import { JobMaterialSheet } from "@/features/JobMaterialSheet";
import { JobOrderNotices } from "@/features/JobOrderNotices";
import { materialsBlock, rowChoice, rowName, rowNoColor, rowOver, rowReceived, rowSupplier, overWords } from "@/features/jobMaterialsView";
import type { JobMaterialRow } from "@/features/jobMaterials";
import { canEditOrders, ordersOfJob } from "@/features/purchaseOrders";
import { useSyncDrafts } from "@/features/useSyncDrafts";
import { EditorScreen } from "@/ui/templates";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useDraftToast } from "@/features/useDraftToast";
import { Empty, Screen } from "@/ui/surfaces";
import { Banner } from "@/ui/banner";

export default function JobMaterials() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const store = useStore();
  const { db, role } = store;
  const { t, tn } = useI18n();
  const help = useHelp("jobMaterials");
  const toast = useDraftToast();
  const dayWord = useDayWord();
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
  const drafts = orders.filter((o) => o.status === "draft" && o.lines.length);
  const sent = orders.filter((o) => o.status !== "draft" && o.status !== "cancelled");
  const openOrder = (id: string) => router.push(`/purchase-order/${id}`);

  // numbers come from the server: an order not there yet is told in words
  const sentTo = (r: JobMaterialRow) => [...new Set(r.inOrders.flatMap((o) => o.number ?? []))].join(", ");
  const line = (r: JobMaterialRow) => {
    const unit = r.item.unit;
    const behind = plan.behind.find((b) => b.key === r.key);
    const came = rowReceived(db, r);
    const over = rowOver(r);
    const lines = [
      ...(r.two?.by ? [{ text: t(r.two.by === "order" ? "stock90.takenByOrder" : "stock90.takenByMeasured", { other: `${r.two[r.two.by === "order" ? "measured" : "order"]} ${unit}` }), icon: "check" as const, wrap: true, testID: `mat-taken-${r.item.id}` }] : []),
      ...(came ? [{ text: came.all ? t("stock90.cameAll") : t("stock90.cameOf", { got: came.got, of: `${came.of} ${unit}` }), icon: "check" as const, testID: `mat-came-${r.item.id}` }] : []),
      ...(over ? [{ text: t(overWords(r).key, overWords(r).vars), icon: "warn" as const, wrap: true, testID: `mat-over-${r.item.id}` }] : []),
      // with «лишних» the quantities are said there: without a number of an order there is nothing to add
      ...(r.inOrders.length && (!over || sentTo(r)) ? [{ text: sentTo(r) ? t("stock90.inOrderQty", { po: sentTo(r), qty: `${r.ordered} ${unit}` }) : t("stock90.orderedNoNum", { qty: `${r.ordered} ${unit}` }), icon: "send" as const, wrap: true, testID: `mat-in-order-${r.item.id}` }] : []),
      // «do not order» about what was still to order: some is ordered already
      ...(!r.skipped && Number(r.dropped) > 0 ? [{ text: t("stock90.notMore", { qty: `${r.dropped} ${unit}` }), icon: "minus" as const, testID: `mat-dropped-${r.item.id}` }] : []),
      ...(!r.skipped && !over && Number(r.own) > 0 ? [{ text: t("stock90.ownLine", { qty: `${r.own} ${unit}` }), icon: "box" as const, testID: `mat-own-${r.item.id}` }] : []),
    ];
    const extraStatus = !r.ready
      ? { status: "warn" as const, label: t("stock90.checkShort") }
      : r.two && !r.two.by && !r.skipped && !readOnly
        ? { status: "warn" as const, label: t("stock90.twoShort") }
      : behind
        ? { status: "warn" as const, label: behind.now === "0" ? t("stock90.behindNone", { qty: `${behind.qty}` }) : t("stock90.behindShort", { qty: `${behind.qty}`, now: `${behind.now}` }) }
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
        // «Нужно» only where it is another number than the one beside it
        subtitle={rowOver(r) || (figure && r.ready && r.order === r.need) || (!figure && r.inOrders.length && Number(r.ordered) === Number(r.need)) ? undefined : t("stock90.need", { qty: `${r.need} ${r.item.unit}` })}
        lines={lines}
        extraStatus={extraStatus}
        verb={otherNumber(r) ?? putBackVerb(r)}
        cols={figure && r.ready ? [{ label: t("stock90.toOrder"), value: `${r.order} ${r.item.unit}` }] : undefined}
        whole
        chevron
        onPress={() => setOpen(r.key)}
      />
    );
  };

  const toOrder = rows.filter((r) => !r.skipped && (Number(r.order) > 0 || !r.ready));
  const rest = rows.filter((r) => !toOrder.includes(r) && !r.skipped);
  // «0 by the drawing» was chosen: with what is not ordered, the other number can be taken there
  const none = (r: JobMaterialRow) => Number(r.need) === 0 && !Number(r.ordered);
  const ordered = rest.filter((r) => r.inOrders.length || Number(r.ordered) > 0);
  const own = rest.filter((r) => !ordered.includes(r) && !none(r));
  const skipped = rows.filter((r) => r.skipped || (rest.includes(r) && none(r)));
  const suppliers = [...new Set(toOrder.map((r) => rowSupplier(db, job.id, r) ?? ""))];
  /** a row of an order: how much is in it and where it stands («3 позиции · черновик», «3 позиции · отправлен сегодня») */
  const orderState = (o: PurchaseOrder) => [
    tn("c5105.posN" as never, o.lines.length, { n: o.lines.length }),
    [t(`po.status.${o.status}` as DictKey).toLowerCase(), o.status === "sent" && o.sentAt ? dayWord(o.sentAt, true).toLowerCase() : ""].filter(Boolean).join(" "),
  ].join(" · ");
  const supName = (id: string) => (db.suppliers ?? []).find((s) => s.id === id)?.name ?? t("po.noSupplier");

  const putBack = (r: JobMaterialRow) => {
    const res = store.setJobMaterial(job.id, { catalogItemId: r.item.id, ...(r.variant ? { variant: r.variant } : {}) }, { ownQty: r.skipped ? "0" : r.decision?.ownQty ?? "0" });
    if (res.ok) toast.show(t("stock90.returned", { name: rowName(r) }), res.undo);
    else toast.show(t("stock90.cannot"), undefined, "keep");
  };
  const putBackVerb = (r: JobMaterialRow) =>
    readOnly || !canEditOrders(role) || rowChoice(r) !== "skip" ? undefined : { label: t("stock90.putBack"), onPress: () => putBack(r), testID: `mat-back-${r.item.id}` };
  // #5318: the other of the two numbers, after one was chosen
  const otherNumber = (r: JobMaterialRow) => {
    if (!r.two?.by || r.skipped || readOnly || !canEditOrders(role)) return undefined;
    const by = r.two.by === "order" ? "measured" : "order";
    return {
      label: t(by === "order" ? "stock90.byOrder" : "stock90.byMeasured", { qty: `${r.two[by]} ${r.item.unit}` }),
      testID: `mat-other-${r.item.id}`,
      onPress: () => {
        const res = store.answerNeed(job.id, { catalogItemId: r.item.id, ...(r.variant ? { variant: r.variant } : {}) }, by);
        if (res.ok) toast.show(t("stock90.chosen", { name: rowName(r) }), res.undo);
        else toast.show(t("stock90.cannot"), undefined, "keep");
      },
    };
  };
  // everything is sent: said, with the way to every order
  const allOrdered = !block && !!sent.length && rows.length > 0 && !toOrder.length && ordered.length > 0;
  // «Сделать заказы (N)»: the drafts to make and to bring up to date; a colour not chosen keeps the order closed (§3.10)
  const pending = plan.make.length + plan.change.filter((c) => c.order.status !== "cancelled").length;
  const noColor = rows.filter((r) => rowNoColor(r) && !r.skipped);
  const make = () => {
    if (sending.current) return;
    sending.current = true;
    const { made, updated, undo, reason } = store.makeJobOrders(job.id);
    sending.current = false;
    if (reason || (!made && !updated)) toast.show(t("stock90.cannot"), undefined, "keep");
    else toast.show(made ? t("po.made", { n: made }) : t("stock90.synced"), undo);
  };
  // the one main step: the colour first, then the drafts, then the way into the only one
  const step = !readOnly && noColor.length
    ? { label: t("stock90.pickColor", { n: noColor.length }), testID: "mat-pick-color", onPress: () => setOpen(noColor[0]!.key) }
    : !readOnly && pending > 0
      ? { label: t("stock90.make", { n: pending }), icon: "cart" as const, testID: "mat-make", onPress: make }
      : drafts.length === 1
        ? { label: t("stock90.openDraft"), icon: "cart" as const, testID: "mat-open-draft", onPress: () => openOrder(drafts[0]!.id) }
        : undefined;
  return (
    <>
      <EditorScreen
        testID="job-materials"
        title={t("stock90.title")}
        state={[job.number, job.title].filter(Boolean).join(" · ")}
        help={help}
        back={back}
        big
        dirty={false}
        save={step}
      >
        {canEditOrders(role) ? <JobOrderNotices job={job} plan={plan} block={block} onRow={setOpen} /> : null}
        {allOrdered ? <Banner tone="info" testID="mat-all-ordered" title={t("stock90.allOrdered")} hint={t("stock90.allOrderedHint")} /> : null}
        {/* a sent order opens from here always — also while there is more to order */}
        {sent.length ? (
          <ListGroup title={t("po.jobBlock")} count={sent.length} separate testID="mat-sent">
            {sent.map((o, i) => (
              <GroupRow key={o.id} testID={`mat-sent-${i}`} title={[o.number, supName(o.supplierId ?? "")].filter(Boolean).join(" · ")} subtitle={orderState(o)} chevron onPress={() => openOrder(o.id)} />
            ))}
          </ListGroup>
        ) : null}
        {drafts.length > 1 && !pending && !noColor.length ? (
          <ListGroup title={t("stock90.drafts")} count={drafts.length} separate testID="mat-drafts">
            {drafts.map((o) => (
              <GroupRow key={o.id} testID={`mat-draft-${o.supplierId ?? "none"}`} title={supName(o.supplierId ?? "")} subtitle={orderState(o)} chevron onPress={() => openOrder(o.id)} />
            ))}
          </ListGroup>
        ) : null}
        {!rows.length && !block ? (
          <Banner
            tone="info"
            testID="mat-empty"
            title={t("stock90.empty")}
            hint={t("stock90.emptyHint")}
            action={job.estimateId ? { label: t("stock90.openEstimate"), onPress: () => router.push(`/estimate/${job.estimateId}`) } : { label: t("stock90.openJob"), onPress: () => router.push(`/job/${job.id}`) }}
          />
        ) : null}
        {suppliers.map((id) => {
          const list = toOrder.filter((r) => (rowSupplier(db, job.id, r) ?? "") === id);
          const draft = drafts.find((o) => (o.supplierId ?? "") === id);
          return (
            <ListGroup key={id || "none"} title={supName(id)} count={list.length} separate testID={`mat-group-${id || "none"}`} all={draft ? { label: t("stock90.draftLink"), onPress: () => openOrder(draft.id), testID: `mat-group-draft-${id || "none"}` } : undefined}>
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
                whole
                verb={otherNumber(r) ?? putBackVerb(r)}
              />
            ))}
          </ListGroup>
        ) : null}
      </EditorScreen>
      <JobMaterialSheet job={job} rows={rows} rowKey={open} onClose={() => setOpen(null)} readOnly={readOnly} />
    </>
  );
}
