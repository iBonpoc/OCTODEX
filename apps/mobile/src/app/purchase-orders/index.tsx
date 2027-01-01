/**
 * «Ещё → Закупки» (docs/specs/87 §3): the supplier orders and the suppliers, one screen with two views, the open orders first.
 * Owner, admin, office only (nav/roles.ts; the server reads no suppliers for the tech and sales). The cards of both lists are here:
 * «Заказы» (37 §6 — the tech sees the orders of his jobs on the job) and «Поставщики» (36 §7 — active by default, the archive one tap away).
 */
import { useMemo, useState, type ReactNode } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import type { PurchaseOrder, Supplier } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { isEmptyDraft, PO_DRAFT, PO_TONE, receivedCount } from "@/features/purchaseOrders";
import { itemsOfSupplier, sortedSuppliers, suppliersOf } from "@/features/suppliers";
import { Button, ViewSwitch } from "@/ui/controls";
import { FilterBar, useFilterHeader } from "@/ui/filterBar";
import { filterStoreKey } from "@/ui/filterBarRules";
import { usePersistentState } from "@/data/persist";
import { CardList, Empty, Screen } from "@/ui/surfaces";
import { CardGrid, ListCard } from "@/ui/listCard";
import { useDevice } from "@/theme/ThemeProvider";
import { useHelp } from "@/features/help/useHelp";

/** «Закупки»: one screen, two views — the supplier orders and the suppliers (docs/specs/87 §3; 36 §7; 37 §6). */
export default function Purchasing() {
  const { t } = useI18n();
  const view = useLocalSearchParams().view === "suppliers" ? "suppliers" : "orders";
  const views = (
    <ViewSwitch
      testID="purchasing-view"
      value={view}
      // the address keeps the view: a reload and a link open the same one, without a step in the history
      onChange={(v) => router.setParams({ view: v })}
      items={[
        { key: "orders", label: t("more.buy.orders") },
        { key: "suppliers", label: t("more.buy.suppliers") },
      ]}
    />
  );
  return view === "suppliers" ? <Suppliers views={views} /> : <Orders views={views} />;
}

type OrderLane = "open" | "done";
const OPEN = new Set(["draft", "sent", "partially_received"]);

function Orders({ views }: { views: ReactNode }) {
  const { db } = useStore();
  const { t, day } = useI18n();
  const help = useHelp("purchaseOrders");
  const { device } = useDevice();
  const [q, setQ] = useState("");
  const [kept, setLane] = usePersistentState<OrderLane>(`${filterStoreKey("purchase-orders")}.lane`, "open");
  const lane: OrderLane = kept === "done" ? "done" : "open";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));
  // an emptied draft is not listed — nor counted (#5318)
  const all = useMemo(() => (db.purchaseOrders ?? []).filter((o) => !isEmptyDraft(o)), [db.purchaseOrders]);
  const supName = (o: PurchaseOrder) => (db.suppliers ?? []).find((s) => s.id === o.supplierId)?.name ?? o.supplierName;
  const jobOf = (o: PurchaseOrder) => (o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined);
  const list = useMemo(
    () =>
      all
        .filter((o) => (lane === "open" ? OPEN.has(o.status) : !OPEN.has(o.status)))
        .filter((o) => !q.trim() || [o.number, supName(o), jobOf(o)?.title, jobOf(o)?.number].some((w) => (w ?? "").toLowerCase().includes(q.trim().toLowerCase())))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, lane, q, db.suppliers, db.jobs],
  );
  // the order is made on its first «Сохранить» / «Отправить», not here (review SUP2-б №4)
  const newOrder = () => router.push("/purchase-order/new");
  const fh = useFilterHeader({ search: { value: q }, searchA11y: t("tpl.searchIn", { x: t("more.buy.orders") }), testID: "po" });
  const card = (o: PurchaseOrder) => {
    const job = jobOf(o);
    return (
      <ListCard
        key={o.id}
        testID={`po-card-${o.id}`}
        title={o.number ?? t(o.status === "draft" ? "stock90.draftTitle" : "po.order")}
        lead={{ kind: "icon", icon: "truck" }}
        status={{ tone: PO_TONE[o.status], label: t(`po.status.${o.status}` as DictKey), draft: PO_DRAFT[o.status] }}
        facts={{
          supplier: supName(o) ?? t("po.noSupplier"),
          work: job ? [job.number, job.title].filter(Boolean).join(" · ") : t("po.stock"),
          due: o.neededOn ? day(`${o.neededOn}T12:00:00Z`) : undefined,
          lines: o.status === "draft" || o.status === "cancelled" ? undefined : t("po.receivedOf", { done: receivedCount(o), n: o.lines.length }),
        }}
        onPress={() => router.push(`/purchase-order/${o.id}`)}
      />
    );
  };
  return (
    <Screen
      title={t("more.buy.row")}
      back={back}
      help={help}
      views={views}
      headerIcons={[...fh.icons, ...(db.purchaseOrdersLegacy ? [] : [{ icon: "plus" as const, a11y: t("po.new"), testID: "po-new", onPress: newOrder }])]}
    >
      <FilterBar<OrderLane>
        header={fh.state}
        search={{ value: q, onChange: setQ, placeholder: t("po.title") }}
        value={lane}
        onChange={setLane}
        items={[
          { key: "open", label: t("po.f.open"), count: all.filter((o) => OPEN.has(o.status)).length },
          { key: "done", label: t("po.f.done"), count: all.filter((o) => !OPEN.has(o.status)).length },
        ]}
      />
      {list.length === 0 && q.trim() ? (
        <Empty icon="search" title={t("card.emptyFilter")} />
      ) : list.length === 0 && lane === "done" ? (
        <Empty icon="truck" title={t("po.emptyDone")} />
      ) : list.length === 0 ? (
        // the words name the button: without it (an old server) only what is so
        <Empty icon="truck" title={t(db.purchaseOrdersLegacy ? "po.emptyOpen" : "po.empty")} action={db.purchaseOrdersLegacy ? undefined : <Button testID="po-empty-new" label={t("po.new")} icon="plus" variant="secondary" onPress={newOrder} />} />
      ) : device === "phone" ? <CardList>{list.map(card)}</CardList> : <CardGrid>{list.map(card)}</CardGrid>}
    </Screen>
  );
}

type SupplierLane = "active" | "archived";

function Suppliers({ views }: { views: ReactNode }) {
  const { db } = useStore();
  const { t } = useI18n();
  const help = useHelp("suppliers");
  const { device } = useDevice();
  const [q, setQ] = useState("");
  // spec 31 §6 п.7: the lane is kept on this device; the search is not
  const [kept, setLane] = usePersistentState<SupplierLane>(`${filterStoreKey("suppliers")}.lane`, "active");
  const lane: SupplierLane = kept === "archived" ? "archived" : "active";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));
  const all = suppliersOf(db);
  const list = useMemo(
    () =>
      sortedSuppliers(all.filter((x) => (lane === "active" ? x.active : !x.active))).filter(
        (x) => !q.trim() || [x.name, x.contactName, x.phone, x.accountNumber].some((w) => (w ?? "").toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [all, lane, q],
  );
  const card = (s: Supplier) => {
    const n = itemsOfSupplier(db, s.id).length;
    return (
      <ListCard
        key={s.id}
        testID={`sup-card-${s.id}`}
        title={s.name}
        lead={{ kind: "icon", icon: "truck" }}
        status={s.active ? undefined : { tone: "neutral", label: t("sup.archived") }}
        facts={{
          by: s.contactName,
          phone: s.phone,
          terms: s.terms ? (s.terms === "custom" && s.termsNote ? s.termsNote : t(`sup.terms.${s.terms}` as DictKey)) : undefined,
          lines: t("sup.items", { n }),
          addr: s.address,
        }}
        contact={{ phone: s.phone, email: s.email }}
        onPress={() => router.push(`/suppliers/${s.id}`)}
      />
    );
  };
  const newSupplier = () => router.push("/suppliers/new");
  const fh = useFilterHeader({ search: { value: q }, searchA11y: t("tpl.searchIn", { x: t("more.buy.suppliers") }), testID: "sup" });
  return (
    <Screen
      title={t("more.buy.row")}
      back={back}
      help={help}
      views={views}
      headerIcons={[...fh.icons, { icon: "plus", a11y: t("sup.new"), testID: "sup-new", onPress: newSupplier }]}
    >
      <FilterBar<SupplierLane>
        header={fh.state}
        search={{ value: q, onChange: setQ, placeholder: t("sup.search") }}
        value={lane}
        onChange={setLane}
        items={[
          { key: "active", label: t("sup.f.active"), count: all.filter((x) => x.active).length },
          { key: "archived", label: t("sup.f.archived"), count: all.filter((x) => !x.active).length },
        ]}
      />
      {list.length === 0 && q.trim() ? (
        <Empty icon="search" title={t("card.emptyFilter")} />
      ) : list.length === 0 ? (
        <Empty
          icon="truck"
          title={lane === "active" ? t("sup.empty") : t("sup.emptyArchived")}
          action={lane === "active" ? <Button testID="sup-empty-new" label={t("sup.new")} icon="plus" variant="secondary" onPress={newSupplier} /> : undefined}
        />
      ) : device === "phone" ? (
        <CardList>{list.map(card)}</CardList>
      ) : (
        <CardGrid>{list.map(card)}</CardGrid>
      )}
    </Screen>
  );
}
