/**
 * The supplier orders of a job (docs/specs/37 §6, 90 §3.1), on the job's «Детали»: the office makes the drafts («Заказ
 * поставщику» — one per supplier, in packs; a second tap brings the open draft to the need and opens it; with something
 * already decided about the materials — the list first) and opens «Материалы для работы»; everybody who sees the job sees its
 * orders as compact cards (the tech: where to pick up, no prices). The order itself — /purchase-order/[id].
 */
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Job } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { canEditOrders, ordersOfJob, PO_TONE, receivedCount } from "./purchaseOrders";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Button } from "@/ui/controls";
import { useDayWord } from "@/features/useDayWord";
import { SectionTitle } from "@/ui/surfaces";

export function JobOrdersBlock({ job }: { job: Job }) {
  const store = useStore();
  const { db, role } = store;
  const { t, tn } = useI18n();
  const dayWord = useDayWord();
  const toast = useToast();
  const orders = ordersOfJob(db, job.id).filter((o) => o.status !== "cancelled");
  const office = canEditOrders(role) && !db.purchaseOrdersLegacy;
  if (!office && !orders.length) return null;
  // #5318: what the job needs — the way into the list, for who orders
  const rows = office ? store.jobOrderPlan(job.id).rows : [];
  const toList = () => router.push(`/job/plan?jobId=${job.id}`);
  const make = () => {
    // something was decided about a material already: the list, then «Сделать заказы» there (spec 90 §3.1)
    if ((db.jobMaterials ?? []).some((m) => m.jobId === job.id)) {
      toList();
      return;
    }
    const { ids, made, updated, waits, unreadable, reason, undo } = store.makeJobOrders(job.id);
    const done = made ? t("po.made", { n: made }) : updated ? t("stock90.synced") : "";
    // why nothing (or not all) is ordered: said in its own words, the way out is in the list (rule 33)
    const why = reason === "job_closed" ? t("stock90.closed") : reason === "need_unknown" ? t("stock90.unknown") : waits.length ? t("stock90.waits", { n: waits.length }) : unreadable.length ? t("stock90.unreadable", { name: unreadable.join(", ") }) : "";
    if (why) {
      toast.show([done, why].filter(Boolean).join(". "), done ? undo : undefined);
      toList();
      return;
    }
    if (!ids.length) {
      // all of it is sent already, or nothing is to be ordered at all (our own, not ordered): no second order, the list says where it is
      if (rows.length) {
        const sent = rows.every((r) => r.skipped || Number(r.order) === 0) && rows.some((r) => r.inOrders.length || Number(r.ordered) > 0);
        toast.show(t(sent ? "stock90.allOrdered" : "stock90.nothing"));
        toList();
      } else toast.show(t("po.jobNone"));
      return;
    }
    // only what was made now (an open draft is opened, not counted — review SUP2-б №5); a draft brought to the need says so
    if (done) toast.show(done, undo);
    if (ids.length === 1) router.push(`/purchase-order/${ids[0]}`);
  };
  const skipped = rows.filter((r) => r.skipped).length;
  const toOrder = rows.filter((r) => !r.skipped && (Number(r.order) > 0 || !r.ready)).length;
  return (
    <View style={{ gap: space[2] }} testID="job-orders">
      <SectionTitle
        title={t("po.jobBlock")}
        right={office && job.status !== "done" ? <View testID="job-orders-make"><Button label={t("c5105.order")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={make} /></View> : undefined}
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
