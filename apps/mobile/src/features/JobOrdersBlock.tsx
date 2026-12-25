/**
 * The supplier orders of a job (docs/specs/37 §6, 90 §3.1), on the job: for the office — «Материалы для работы» and «+ Заказ», both
 * to the list where the drafts are made; everybody who sees the job sees its orders as compact cards (the tech: where to pick up,
 * no prices). The order itself — /purchase-order/[id].
 */
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Job } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { canEditOrders, ordersOfJob, PO_TONE, receivedCount } from "./purchaseOrders";
import { T } from "@/ui/primitives";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Button } from "@/ui/controls";
import { useDayWord } from "@/features/useDayWord";
import { SectionTitle } from "@/ui/surfaces";

export function JobOrdersBlock({ job }: { job: Job }) {
  const store = useStore();
  const { db, role } = store;
  const { t, tn } = useI18n();
  const dayWord = useDayWord();
  const orders = ordersOfJob(db, job.id).filter((o) => o.status !== "cancelled");
  const office = canEditOrders(role) && !db.purchaseOrdersLegacy;
  if (!office && !orders.length) return null;
  // #5318: what the job needs; «+ Заказ» and the row lead to the same list — orders are made there (one rule, spec 90 §3.10)
  const rows = office ? store.jobOrderPlan(job.id).rows : [];
  const toList = () => router.push(`/job/plan?jobId=${job.id}`);
  const skipped = rows.filter((r) => r.skipped).length;
  const toOrder = rows.filter((r) => !r.skipped && (Number(r.order) > 0 || !r.ready)).length;
  return (
    <View style={{ gap: space[2] }} testID="job-orders">
      <SectionTitle
        title={t("po.jobBlock")}
        right={office && job.status !== "done" ? <View testID="job-orders-make"><Button label={t("c5105.order")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={toList} /></View> : undefined}
      />
      {rows.length ? (
        <ListGroup separate>
          <GroupRow
            testID="job-materials-open"
            lead={{ icon: "box" }}
            title={t("stock90.entry")}
            subtitle={[t("stock90.entryToOrder", { n: toOrder }), skipped ? t("stock90.entrySkipped", { n: skipped }) : undefined].filter(Boolean).join(" · ")}
            chevron
            onPress={toList}
          />
        </ListGroup>
      ) : null}
      {orders.length ? (
        <ListGroup separate>
          {orders.map((o) => {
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
          })}
        </ListGroup>
      ) : (
        <T v="caption" tone="mut">{t("c5105.noOrders")}</T>
      )}
    </View>
  );
}
