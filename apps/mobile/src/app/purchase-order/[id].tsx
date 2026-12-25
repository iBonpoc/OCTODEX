/**
 * A purchase order (docs/specs/37 §6). The office: the supplier, delivery or pickup, the lines (a draft or a sent order;
 * a change of a sent one is a new revision when sent again), «Отправить» (the PDF in English to share), «Отменить
 * заказ» (asked first). The tech of the job: where to pick it up, the lines without prices, «Отметить получение».
 */
import { seeCosts } from "@/features/access";
import { APP_NAME } from "@/config/product";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { space, component } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { PurchaseOrder, PurchaseOrderLine } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { CatalogPicker } from "@/features/estimatePickers";
import { SupplierPicker } from "@/features/SupplierParts";
import { canEditOrders, canReceive, fillCostsFromCatalog, isoDate, linesEditable, linesWithoutCost, packCost, PO_DRAFT, PO_TONE, receivedCount, usDate } from "@/features/purchaseOrders";
import { poHtml } from "@/features/poPdf";
import { poTaxPpm } from "@/features/purchaseOrderRows";
import { QtyField, RatePctField, useWrongNumbers } from "@/features/fields";
import { DEFAULT_PO_TAX_PPM, orderCostCents, poTotals, ppmToPctText } from "@octo/estimating-engine";
import { keptRate, stopText, TypedNote } from "@/features/estimate/stopWords";
import { useTypedRows } from "@/features/estimate/typedRows";
import { FieldError, useRequiredForm, type Problem } from "@/ui/requiredForm";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { companyForPortal } from "@/cloud/portal";
import { Button, ChoiceChips, IconButton, StatusChip, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Menu, Sheet, useToast, type MenuItem } from "@/ui/overlays";
import { Card, Divider, Empty, ListRow, RowView, Screen } from "@/ui/surfaces";
import { useLeaveGuard } from "@/ui/templates";
import { NotFound } from "@/ui/emptyStates";
import { localUndo } from "@/data/undo";
import { StatusNote } from "@/ui/statusNote";
import { Banner } from "@/ui/banner";
import { ButtonPair } from "@/ui/pairs";

/** #5314: a new order opened from a job: the job and its address are in it */
function blankOf(db: { jobs: { id: string; propertyId?: string | null }[]; properties: { id: string; address: string; city?: string | null }[] }, jobId?: string): Partial<PurchaseOrder> {
  const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined;
  if (!job) return {};
  const a = db.properties.find((x) => x.id === job.propertyId);
  return { jobId: job.id, ...(a ? { deliverTo: [a.address, a.city].filter(Boolean).join(", ") } : {}) };
}

export default function PurchaseOrderScreen() {
  const { id, job: forJob } = useLocalSearchParams<{ id: string; job?: string }>();
  const store = useStore();
  const { db, role } = store;
  const { t, money } = useI18n();
  const toast = useToast();
  // «new» — an order for stock made on the first «Сохранить» / «Отправить» (not on opening: no empty numbered orders —
  // review SUP2-б №4)
  const isNew = id === "new";
  const [blank] = useState<PurchaseOrder>(() => ({ ...blankOf(db, forJob), id: uid(), status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, taxRatePpm: DEFAULT_PO_TAX_PPM, createdAt: new Date().toISOString(), lines: [] }));
  const stored = (db.purchaseOrders ?? []).find((x) => x.id === (isNew ? blank.id : id));
  const found = stored ?? (isNew ? blank : undefined);
  const [o, setO] = useState<PurchaseOrder | undefined>(found);
  const [touched, setTouched] = useState(false);
  const sending = useRef(false);
  const [dateText, setDateText] = useState(() => usDate(found?.neededOn));
  // the form follows the store until it is edited: the server's number, a marking, another phone's send, a late load
  // (review SUP2-б №1)
  useEffect(() => {
    if (!touched && stored) {
      setO(stored);
      setDateText(usDate(stored.neededOn));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, touched]);
  // #4900 (DS §13.2): «Указать цену» opened the catalog item — back here, the lines with no cost take the item's cost (never a
  // cost a line already has); the form then has an edit to save with «Сохранить»
  const costAsked = useRef(false);
  useFocusEffect(
    useCallback(() => {
      // the flag goes only once a cost came in: a focus before the catalog's save reached the store takes it on the next run
      if (!costAsked.current) return;
      const lines = o?.lines;
      if (!lines || fillCostsFromCatalog(lines, db.catalog) === lines) return;
      costAsked.current = false;
      setTouched(true);
      setO((x) => (x ? { ...x, lines: fillCostsFromCatalog(x.lines, db.catalog) } : x));
      toast.show(t("po.noCost.taken"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [o?.lines, db.catalog]),
  );
  const [pickSup, setPickSup] = useState(false);
  /** #5146 А8: the supplier before the new one was picked */
  const beforeNew = useRef<string | undefined>(undefined);
  const [pickItem, setPickItem] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [receiving, setReceiving] = useState<Record<string, string> | null>(null);
  // #5065: «Всё получено» puts the quantities — the fields start again with them, also when one held a wrong text of the same quantity
  const [filled, setFilled] = useState(0);
  const [moreAt, setMoreAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const back = () =>
    router.canGoBack() ? router.back() : router.replace(canEditOrders(role) ? "/purchase-orders" : found?.jobId ? `/job/${found.jobId}` : "/");
  // #5065: a quantity that is not one — the lines of the order, and of the sheet «Отметить получение»
  const qtys = useWrongNumbers<string>();
  const recv = useWrongNumbers<string>();
  const dirty = !!o && (qtys.any || (isNew ? touched : touched && JSON.stringify(o) !== JSON.stringify(found)));
  // #2010 (rule 5): «назад», the swipe, the Android «Назад», the browser's back ask while the order has unsaved edits (`dirty` was
  // there, the back did not look at it); a save of a new order, «Отправить», «Отменить заказ» go on their own (`lift`)
  // #4661 PR-3: the question's «Сохранить» — the order's own save (a bad date — the form stays and says why)
  const guard = useLeaveGuard({ dirty, back, save: () => { if (!dateBad) save(); } });
  // #5051: the tax rate as typed — the estimate's one rule (`typedRows`): a text that is not the rate stops «Сохранить» and «Отправить»
  const typed = useTypedRows();
  const form = useRequiredForm();
  const recvForm = useRequiredForm();
  const done = () => {
    guard.lift();
    back();
  };
  if (!found || !o) {
    return (
      <Screen title={t("po.order")} back={back}>
        <NotFound testID="po-not-found" title={t("po.notFound")} listLabel={t("empty.toOrders")} onList={() => router.replace("/purchase-orders")} />
      </Screen>
    );
  }
  const office = canEditOrders(role);
  const edit = office && linesEditable(found) && !db.purchaseOrdersLegacy;
  const costs = seeCosts(db, role, store.mode) && office;
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
  const sup = o.supplierId ? (db.suppliers ?? []).find((s) => s.id === o.supplierId) : undefined;
  const supName = sup?.name ?? o.supplierName;
  const set = (p: Partial<PurchaseOrder>) => {
    setTouched(true);
    setO((x) => (x ? { ...x, ...p } : x));
  };
  const setLine = (lid: string, p: Partial<PurchaseOrderLine>) => set({ lines: o.lines.map((l) => (l.id === lid ? { ...l, ...p } : l)) });
  const dateBad = !!dateText.trim() && !isoDate(dateText);
  // #4985 (founder 20.12, #4912): the sums before tax, the tax at the order's rate (10.25 % by default, changed here) and the total —
  // the engine (poTotals), for who sees costs; a line without a price is left out and said so (rule 33, below)
  const rate = poTaxPpm(o);
  const sums = costs ? poTotals(o.lines, rate) : undefined;
  // #4900 (rule 33): «печатать цены» with a line with no cost prints none (poPdf: never half the prices) — say so, and the way out:
  // the cost already in the catalog — take it; the item with no cost — open it; the item gone — remove the line («Вернуть»)
  // the lines without a price are marked for who sees costs in any status (the total is less — say why); the way out only while it is edited
  const unpricedLines = costs ? linesWithoutCost(o.lines) : [];
  const noCost = edit ? unpricedLines : [];
  // the one way out, best first (crm-review): the catalog already has a price — take it for every such line at once; else the
  // first line whose item has none — set it there; else (the item gone from the catalog) — remove that line
  const itemOf = (l: PurchaseOrderLine) => (l.catalogItemId ? db.catalog.find((c) => c.id === l.catalogItemId) : undefined);
  const takeable = noCost.find((l) => { const it = itemOf(l); return !!it && packCost(it) !== undefined; });
  const firstNoCost = takeable ?? noCost.find((l) => !!itemOf(l)) ?? noCost[0];
  const noCostItem = firstNoCost ? itemOf(firstNoCost) : undefined;
  const removeLine = (l: PurchaseOrderLine) => {
    const before = o.lines;
    set({ lines: o.lines.filter((x) => x.id !== l.id) });
    // «Вернуть» 5 s (rule 5): the line back where it was
    toast.show(t("po.lineRemoved", { name: l.name }), localUndo(() => set({ lines: before })));
  };
  const noCostAction = !firstNoCost
    ? undefined
    : takeable
      ? { label: t("po.noCost.take"), icon: "catalog" as const, onPress: () => set({ lines: fillCostsFromCatalog(o.lines, db.catalog) }) }
      : noCostItem
        ? {
            label: t("po.noCost.set"),
            icon: "chevronRight" as const,
            onPress: () => {
              costAsked.current = true;
              router.push(`/catalog/${noCostItem.id}`);
            },
          }
        : { label: t("po.noCost.remove"), icon: "trash" as const, onPress: () => removeLine(firstNoCost) };
  const title = found.number ? t("po.number", { number: found.number }) : isNew ? t("po.new") : t("po.noNumber");

  const wrongQty = (w: Partial<Record<string, unknown>>, ls: PurchaseOrderLine[]): Problem[] => ls.filter((l) => w[l.id]).map((l) => ({ id: `qty-${l.id}`, text: t("est.row.needQty") }));
  const stopTyped = (did: "send" | "save"): boolean => {
    // the lines come first (#5065)
    const lines = wrongQty(qtys.wrong, o.lines);
    const [tax] = typed.stop(lines.length ? undefined : did);
    if (!tax && !lines.length) return false;
    form.submit([...lines, ...(tax ? [{ id: "tax", text: `${stopText(t, did, "tax")}. ${keptRate(t, rate, tax.over)}` }] : [])], () => {});
    return true;
  };
  const save = () => {
    if (stopTyped("save")) return;
    toast.show(t("po.saved"), store.savePurchaseOrder(o));
    setTouched(false);
    if (isNew) {
      guard.lift();
      router.replace(`/purchase-order/${o.id}`);
    }
  };
  const send = () => {
    // one tap is one send (review SUP2-б №2)
    if (sending.current || stopTyped("send")) return;
    sending.current = true;
    if (dirty || isNew) store.savePurchaseOrder(o);
    if (!store.sendPurchaseOrder(o.id)) {
      sending.current = false;
      return;
    }
    setTouched(false);
    toast.show(t("po.sent", { name: sup?.name ?? "" }));
    // the snapshot is the supplier's now (a re-send after a change of supplier — review SUP2-б №3)
    const html = poHtml(
      db,
      { ...o, status: "sent", revision: found.revision + 1, sentAt: new Date().toISOString(), supplierName: sup?.name, supplierPhone: sup?.phone, supplierEmail: sup?.email, supplierAddress: sup?.address },
      companyForPortal(db, store.companyName ?? APP_NAME),
      { lang: "en", prices: costs },
    );
    saveEstimatePdf(html, `PO ${found.number ?? ""}`.trim()).catch(() => toast.show(t("err.pdfSave")));
    done();
  };
  const cancel = () => {
    store.cancelPurchaseOrder(o.id);
    setAskCancel(false);
    toast.show(t("po.cancelled"));
    done();
  };
  const saveReceive = () => {
    if (!receiving) return;
    const undo = store.receivePurchaseOrder(o.id, Object.entries(receiving).map(([lid, received]) => ({ id: lid, received: received || "0" })));
    setReceiving(null);
    toast.show(store.online ? t("po.receivedToast") : t("offline.queued"), undo);
  };
  const canRecv = canReceive(role) && ["sent", "partially_received", "received"].includes(found.status);
  const startReceive = () => setReceiving(Object.fromEntries(found.lines.map((l) => [l.id, l.receivedQty === "0" ? "" : l.receivedQty])));
  // DS §7.5 (#3065): at most one main + one second button under the order; the rest — «⋯» in the header.
  const canCancel = office && ["draft", "sent", "partially_received"].includes(found.status);
  // design + crm review (#3065): a sent order without changes — the next step «Отметить получение» is the one main; «Отправить снова»
  // (the same version again) goes to «⋯». With changes — «Отправить (версия N)» + «Сохранить», «Получено» in «⋯».
  const receiveMain = canRecv && !dirty;
  const items: MenuItem<"receive" | "send" | "cancel">[] = [
    ...(edit && canRecv && !receiveMain ? [{ key: "receive" as const, label: t("po.receive"), icon: "check" as const, testID: "po-receive" }] : []),
    ...(edit && receiveMain && o.supplierId && o.lines.length && !dateBad ? [{ key: "send" as const, label: t("po.sendAgain", { n: found.revision + 1 }), icon: "send" as const, testID: "po-send-again" }] : []),
    ...(canCancel ? [{ key: "cancel" as const, label: t("po.cancel"), icon: "close" as const, destructive: true, ownAsk: true, testID: "po-cancel" }] : []),
  ];
  const more = items.length ? (
    <View ref={moreRef} collapsable={false} testID="po-more">
      <IconButton icon="more" label={`${t("lead.more")}: ${title}`} onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMoreAt({ x, y, w, h }))} />
    </View>
  ) : undefined;

  return (
    <Screen form title={title} back={guard.back} right={more} subtitle={[supName ?? t("po.noSupplier"), job ? job.title : t("po.stock")].join(" · ")}>
      <Card>
        <RowView style={{ justifyContent: "space-between" }}>
          <View testID="po-status">
            <StatusChip status={PO_TONE[found.status]} draft={PO_DRAFT[found.status]} label={t(`po.status.${found.status}` as DictKey)} />
          </View>
          {found.lines.length && found.status !== "draft" ? <T v="caption" tone="mut">{t("po.receivedOf", { done: receivedCount(found), n: found.lines.length })}</T> : null}
        </RowView>
        {edit ? (
          <View testID="po-supplier">
            <ListRow title={supName ?? t("po.noSupplier")} subtitle={t("po.supplier")} onPress={() => setPickSup(true)} />
          </View>
        ) : (
          <T v="body">{[supName, sup?.phone ?? o.supplierPhone].filter(Boolean).join(" · ") || t("po.noSupplier")}</T>
        )}
        {job ? <ListRow title={job.title} subtitle={[t("po.job"), job.number].filter(Boolean).join(" · ")} onPress={() => router.push(`/job/${job.id}`)} /> : null}
        {edit ? (
          <>
            <ChoiceChips value={o.fulfillment} onChange={(k) => set({ fulfillment: k })} items={(["delivery", "pickup"] as const).map((k) => ({ key: k, label: t(`po.fulfillment.${k}`) }))} />
            {o.fulfillment === "delivery" ? <TextField type="street" value={o.deliverTo ?? ""} onChangeText={(v) => set({ deliverTo: v })} placeholder={t("po.deliverTo")} /> : null}
            <TextField type="date" value={dateText} onChangeText={(v) => { setDateText(v); set({ neededOn: isoDate(v) }); }} placeholder={t("po.neededOn")} />
            {dateBad ? <StatusNote tone="bad">{t("po.neededOn")}</StatusNote> : null}
            <TextField type="note" value={o.note ?? ""} onChangeText={(v) => set({ note: v })} placeholder={t("po.note")} multiline />
          </>
        ) : (
          <View testID="po-where">
            <T v="body" tone="mut">
              {o.fulfillment === "pickup"
                ? t("po.pickupAt", { where: [supName, sup?.address ?? o.supplierAddress].filter(Boolean).join(", ") })
                : [t("po.fulfillment.delivery"), o.deliverTo].filter(Boolean).join(": ")}
            </T>
          </View>
        )}
      </Card>

      <Card>
        <T v="heading">{t("po.lines")}</T>
        {/* #4900 / #4985 (rule 33): a line without a price is not in the total — said here, with the way out */}
        {firstNoCost && noCostAction ? (
          <Banner
            tone="warn"
            testID="po-no-cost"
            title={t("po.noCost.title", { n: noCost.length })}
            hint={t(takeable ? "po.noCost.hintTake" : noCostItem ? "po.noCost.hint" : "po.noCost.hintGone", { name: firstNoCost.name })}
            action={noCostAction}
          />
        ) : null}
        {o.lines.map((l, i) => (
          <View key={l.id} style={{ gap: space[1] }} testID={`po-line-${i}`}>
            {i > 0 ? <Divider /> : null}
            <RowView>
              <View style={{ flex: 1 }}>
                <T v="body" numberOfLines={2}>{l.name}</T>
                <T v="caption" tone="mut">
                  {[l.supplierSku, l.note, l.checkPack ? t("po.checkPack") : "", costs && l.costCents !== undefined ? `${money(l.costCents)} / ${l.unit} · ${money(orderCostCents([{ qty: l.qty, costCents: l.costCents }]))}` : ""].filter(Boolean).join(" · ")}
                </T>
                {unpricedLines.includes(l) ? (
                  <View testID={`po-line-${i}-no-cost`} style={{ alignSelf: "flex-start" }}>
                    <StatusChip status="warn" label={t("po.noCost.line")} />
                  </View>
                ) : null}
              </View>
              {edit ? (
                <>
                  <View style={{ width: component.qtyFieldW }} testID={`po-qty-${i}`}>
                    <QtyField qty={l.qty} a11yLabel={`${t("ue.qty")}: ${l.name}`} onBad={qtys.on(l.id)} place={form.field(`qty-${l.id}`)} onChange={(q) => setLine(l.id, { qty: q })} />
                  </View>
                  <T v="caption" tone="mut">{l.unit}</T>
                  <IconButton
                    icon="trash"
                    label={t("po.removeLine")}
                    onPress={() => removeLine(l)}
                  />
                </>
              ) : (
                <T v="body" tabular>{`${found.status === "draft" || found.status === "cancelled" ? "" : `${found.lines.find((x) => x.id === l.id)?.receivedQty ?? l.receivedQty} / `}${l.qty} ${l.unit}`}</T>
              )}
            </RowView>
            {edit && qtys.wrong[l.id] ? <FieldError text={t("est.row.needQty")} testID={`po-qty-${i}-bad`} /> : null}
          </View>
        ))}
        {edit ? (
          <View testID="po-add">
            <Button label={t("po.addItem")} icon="plus" variant="ghost" size="sm" onPress={() => setPickItem(true)} />
          </View>
        ) : null}
        {sums ? (
          <View testID="po-sums" style={{ gap: space[2] }}>
            <Divider />
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="body" tone="mut">{t("po.tax.subtotal")}</T>
              <T v="body" tabular>{money(sums.subtotalCents)}</T>
            </RowView>
            <RowView style={{ justifyContent: "space-between" }}>
              {/* the rate is said once: by the field while the order is edited, in words after (review of #4985 PR-3) */}
              <T v="body" tone="mut" style={{ flex: 1 }}>{edit ? t("po.tax.label") : t("po.tax.line", { rate: ppmToPctText(rate) })}</T>
              {edit ? (
                <View style={{ width: component.modeRow.fieldW }} testID="po-tax-rate">
                  <RatePctField ppm={rate} onChange={(p) => set({ taxRatePpm: p })} unit a11yLabel={t("po.tax.rate")} onTyped={typed.on("tax")} place={form.field("tax")} />
                </View>
              ) : null}
              <View testID="po-tax"><T v="body" tabular>{money(sums.taxCents)}</T></View>
            </RowView>
            {edit ? <TypedNote row={typed.rows.tax} field="tax" text={keptRate(t, rate, !!typed.rows.tax?.over)} testID="po-tax-bad" /> : null}
            <View testID="po-total">
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="heading">{t("po.tax.total")}</T>
                <T v="title" tabular>{money(sums.totalCents)}</T>
              </RowView>
            </View>
          </View>
        ) : null}
      </Card>

      {edit && !receiveMain ? (
        <ButtonPair
          ids={{ main: "po-send", second: "po-save" }}
          main={{ label: found.status === "sent" ? t("po.sendAgain", { n: found.revision + 1 }) : t("po.send"), icon: "send", disabled: !o.supplierId || !o.lines.length || dateBad, onPress: send }}
          second={dirty ? { label: t("ue.save"), icon: "check", variant: "secondary", disabled: dateBad, onPress: save } : null}
        />
      ) : canRecv ? (
        <View testID="po-receive">
          <Button label={t("po.receive")} icon="check" full onPress={startReceive} />
        </View>
      ) : null}
      {edit && !o.supplierId ? <T v="caption" tone="mut">{t("po.needSupplier")}</T> : null}
      {edit && !o.lines.length ? <T v="caption" tone="mut">{t("po.needLines")}</T> : null}
      <Menu
        visible={!!moreAt}
        anchor={moreAt}
        title={title}
        items={items}
        onSelect={(k) => {
          setMoreAt(null);
          if (k === "receive") startReceive();
          else if (k === "send") send();
          else setAskCancel(true);
        }}
        onClose={() => setMoreAt(null)}
      />

      <SupplierPicker
        visible={pickSup}
        onClose={() => setPickSup(false)}
        onPick={(s) => {
          set({ supplierId: s?.id });
          setPickSup(false);
        }}
        onCreated={(s) => {
          beforeNew.current = o.supplierId;
          set({ supplierId: s.id });
        }}
        onCreatedGone={(id) => {
          if (o.supplierId === id) set({ supplierId: beforeNew.current });
        }}
        onNew={() => {
          setPickSup(false);
          router.push("/suppliers/new");
        }}
      />
      <CatalogPicker
        visible={pickItem}
        exclude={["service", "labor", "kit"]}
        onClose={() => setPickItem(false)}
        onPick={(it) => {
          const cost = costs ? packCost(it) : undefined;
          set({
            lines: [
              ...o.lines,
              {
                id: uid(), position: o.lines.length, catalogItemId: it.id, name: it.name, qty: "1", unit: it.purchaseUnit?.trim() || it.unit,
                receivedQty: "0", checkPack: !it.packSize, ...(it.packSize ? { packSize: it.packSize } : {}), ...(it.supplierSku ? { supplierSku: it.supplierSku } : {}), ...(cost !== undefined ? { costCents: cost } : {}),
              },
            ],
          });
          setPickItem(false);
        }}
      />
      <Sheet visible={askCancel} onClose={() => setAskCancel(false)} title={t("po.cancel")}>
        <View style={{ gap: space[3] }}>
          <T v="body">{t("po.cancelAsk")}</T>
          <View testID="po-cancel-yes">
            <Button label={t("po.cancelYes")} variant="danger" full onPress={cancel} />
          </View>
        </View>
      </Sheet>
      <Sheet visible={!!receiving} onClose={() => setReceiving(null)} title={t("po.receive")}>
        <View style={{ gap: space[3] }}>
          {found.lines.map((l, i) => (
            <View key={l.id} testID={`po-recv-${i}`}>
              <RowView>
                <T v="body" style={{ flex: 1 }} numberOfLines={2}>{`${l.name} · ${l.qty} ${l.unit}`}</T>
                <View style={{ width: component.qtyFieldW }}>
                  <QtyField key={filled} optional qty={receiving?.[l.id] ?? ""} a11yLabel={`${t("ue.qty")}: ${l.name}`} onBad={recv.on(l.id)} place={recvForm.field(`qty-${l.id}`)} onChange={(q) => setReceiving((r) => ({ ...(r ?? {}), [l.id]: q }))} />
                </View>
              </RowView>
              {recv.wrong[l.id] ? <FieldError text={t("num.bad.qty")} testID={`po-recv-${i}-bad`} /> : null}
            </View>
          ))}
          <View testID="po-recv-all">
            <Button label={t("po.receiveAll")} variant="secondary" full onPress={() => { setReceiving(Object.fromEntries(found.lines.map((l) => [l.id, l.qty]))); setFilled((n) => n + 1); }} />
          </View>
          <View testID="po-recv-save">
            <Button label={t("po.receiveSave")} icon="check" full onPress={() => recvForm.submit(wrongQty(recv.wrong, found.lines).map((x) => ({ ...x, text: t("num.bad.qty") })), saveReceive)} />
          </View>
        </View>
      </Sheet>
      {guard.sheet}
    </Screen>
  );
}
