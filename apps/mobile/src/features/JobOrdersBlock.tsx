/**
 * The supplier orders of a job (docs/specs/37 §6, 90 §3.1), on the job: for the office — «Материалы для работы» and «+ Заказ», both
 * to the list where the drafts are made; everybody who sees the job sees its orders as compact cards (the tech: where to pick up,
 * no prices). The order itself — /purchase-order/[id].
 */
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Job, PurchaseOrder } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { canEditOrders, isEmptyDraft, ordersOfJob, PO_TONE, receivedCount } from "./purchaseOrders";
import { rowChoice } from "./jobMaterialsView";
import { modulePurchaseHold } from "@/modules/registry";
import { useToast } from "@/ui/overlays";
import { OrderHold } from "./JobOrderNotices";
import { T } from "@/ui/primitives";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Button } from "@/ui/controls";
import { Collapsible } from "@/ui/collapsible";
import { useDayWord } from "@/features/useDayWord";
import { SectionTitle } from "@/ui/surfaces";

export function JobOrdersBlock({ job }: { job: Job }) {
  const store = useStore();
  const { db, role } = store;
  const { t, tn } = useI18n();
  const dayWord = useDayWord();
  const toast = useToast();
  const all = ordersOfJob(db, job.id).filter((o) => !isEmptyDraft(o));
  const orders = all.filter((o) => o.status !== "cancelled");
  // cancelled ones stay to be seen, folded
  const cancelled = all.filter((o) => o.status === "cancelled" && o.lines.length);
  const office = canEditOrders(role) && !db.purchaseOrdersLegacy;
  if (!office && !orders.length && !cancelled.length) return null;
  // #5318: what the job needs; «+ Заказ» and the row lead to the same list — orders are made there (one rule, spec 90 §3.10)
  const rows = office ? store.jobOrderPlan(job.id).rows : [];
  // #5314 (founder: «не сформирован закупочный лист»): a choice is open — no order, what is missing and the way to choose
  const hold = office && job.status !== "done" ? modulePurchaseHold(db, job.id) : null;
  const toList = () => router.push(`/job/plan?jobId=${job.id}`);
  const order = () => {
    if (!hold) return toList();
    toast.show(t("po.heldOut", { what: hold.what(t) }), undefined, { tone: "bad" });
    router.push(hold.href as Href);
  };
  const skipped = rows.filter((r) => rowChoice(r) === "skip").length;
  const toOrder = rows.filter((r) => !r.skipped && (Number(r.order) > 0 || !r.ready)).length;
  const row = (o: PurchaseOrder) => {
    const name = (db.suppliers ?? []).find((s) => s.id === o.supplierId)?.name ?? o.supplierName ?? t("po.noSupplier");
    return (
      <GroupRow
        key={o.id}
        testID={`job-po-${o.id}`}
        lead={{ icon: "cart" }}
        title={[o.number, name].filter(Boolean).join(" · ")}
        subtitle={[
          tn("c5105.posN" as never, o.lines.length, { n: o.lines.length }),
          o.fulfillment === "pickup" ? t("c5105.pickup") : t("c5105.delivery"),
          o.status === "draft" || !receivedCount(o) ? undefined : t("po.receivedOf", { done: receivedCount(o), n: o.lines.length }),
        ].filter(Boolean).join(" · ")}
        subtitleLines={2}
        // spec 37 §6: where to pick it up, on the row (the tech) — the address is never cut
        lines={[
          { text: dayWord(o.sentAt ?? o.createdAt, true) },
          ...(o.fulfillment === "pickup" && o.status !== "draft" && (o.supplierAddress || !office) ? [{ text: t("po.pickupAt", { where: [o.supplierName, o.supplierAddress].filter(Boolean).join(", ") }), wrap: true }] : []),
        ]}
        extraStatus={{ status: PO_TONE[o.status], label: t(`po.status.${o.status}` as DictKey) }}
        wrap
        chevron
        onPress={() => router.push(`/purchase-order/${o.id}`)}
      />
    );
  };
  return (
    <View style={{ gap: space[2] }} testID="job-orders">
      <SectionTitle
        title={t("po.jobBlock")}
        right={office && job.status !== "done" ? <View testID="job-orders-make"><Button label={t("c5105.order")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={order} /></View> : undefined}
      />
      {rows.length ? (
        <ListGroup separate>
          <GroupRow
            testID="job-materials-open"
            lead={{ icon: "box" }}
            title={t("stock90.entry")}
            subtitle={[toOrder ? t("stock90.entryToOrder", { n: toOrder }) : t(rows.some((r) => Number(r.ordered) > 0) ? "stock90.allOrdered" : "stock90.entryNone"), skipped ? t("stock90.entrySkipped", { n: skipped }) : undefined].filter(Boolean).join(" · ")}
            chevron
            onPress={toList}
          />
        </ListGroup>
      ) : null}
      {hold ? <OrderHold job={job} testID="job-orders-hold" /> : null}
      {orders.length ? (
        <ListGroup separate>
          {orders.map(row)}
        </ListGroup>
      ) : hold ? null : (
        <T v="caption" tone="mut">{t("c5105.noOrders")}</T>
      )}
      {cancelled.length ? (
        <Collapsible testID="job-po-cancelled" title={t("stock90.cancelledOrders")} count={cancelled.length}>
          <ListGroup separate>{cancelled.map(row)}</ListGroup>
        </Collapsible>
      ) : null}
    </View>
  );
}
