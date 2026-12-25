/**
 * The supplier orders of a job (docs/specs/37 §6), on the job's «Детали»: the office makes the drafts («Заказ
 * поставщику» — one per supplier, in packs; a second tap opens the open draft); everybody who sees the job sees its
 * orders as compact cards (the tech: where to pick up, no prices). The order itself — /purchase-order/[id].
 */
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Job } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { canEditOrders, ordersOfJob, PO_TONE, receivedCount } from "./purchaseOrders";
import { modulePurchaseHold } from "@/modules/registry";
import { Banner } from "@/ui/banner";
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
  // #5314 (founder: «не сформирован закупочный лист»): a choice is open — no order, what is missing and the way to choose
  const hold = office && job.status !== "done" ? modulePurchaseHold(db, job.id) : null;
  const make = () => {
    const { ids, made, undo } = store.makeJobOrders(job.id);
    if (!ids.length) {
      // #5314: the drawing's material waits for a choice — something else is ordered by hand, for this job
      if (hold) toast.show(t("po.heldOut", { what: hold.what(t) }));
      if (hold) return router.push(`/purchase-order/new?job=${job.id}` as Href);
      toast.show(t("po.jobNone"));
      return;
    }
    // only what was made now (an open draft is opened, not counted — review SUP2-б №5)
    // #5314: what did not go in is said, never left out in silence
    const out = hold ? t("po.heldOut", { what: hold.what(t) }) : "";
    if (made) toast.show([t("po.made", { n: made }), out].filter(Boolean).join(". "), undo);
    else if (out) toast.show(out);
    if (ids.length === 1) router.push(`/purchase-order/${ids[0]}`);
  };
  return (
    <View style={{ gap: space[2] }} testID="job-orders">
      <SectionTitle
        title={t("po.jobBlock")}
        right={office && job.status !== "done" ? <View testID="job-orders-make"><Button label={t("c5105.order")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={make} /></View> : undefined}
      />
      {hold ? <Banner tone="info" testID="job-orders-hold" title={t(hold.titleKey, { what: hold.what(t) })} hint={t("po.holdHint")} action={{ label: t("po.holdChoose"), onPress: () => router.push(hold.href as never) }} /> : null}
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
      ) : hold ? null : (
        <T v="caption" tone="mut">{t("c5105.noOrders")}</T>
      )}
    </View>
  );
}
