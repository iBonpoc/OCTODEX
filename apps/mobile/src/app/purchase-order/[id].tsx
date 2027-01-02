/**
 * A purchase order (docs/specs/37 §6). The office: the supplier, delivery or pickup, the lines (a draft or a sent order;
 * a change of a sent one is a new revision when sent again), «Отправить поставщику» (a sheet:
 * letter / SMS / PDF / by phone, then «Отправили?», features/PoSendSheet), «Отменить
 * заказ» (asked first). The tech of the job: where to pick it up, the lines without prices, «Отметить получение».
 */
import { ObjectScreen } from "@/ui/templates";
import { orderWords } from "@/features/itemName";
import { seeCosts } from "@/features/access";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import { router, type Href, useFocusEffect, useLocalSearchParams } from "expo-router";
import { space, component, size } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Icon } from "@/ui/primitives";
import { useStore } from "@/data/store";
import type { PurchaseOrder, PurchaseOrderLine } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { CatalogPicker } from "@/features/estimatePickers";
import { SupplierPicker } from "@/features/SupplierParts";
import { isUnreadOrder } from "@/data/purchaseOrderVersion";
import { useConfirm } from "@/ui/confirmDialog";
import { lineLeft, shownNote, packUnknown, canEditOrders, canReceive, fillCostsFromCatalog, isoDate, lineOfItem, linesEditable, linesWithoutCost, packCost, variantAsk, type VariantAsk, PO_DRAFT, PO_TONE, receivedCount, usDate } from "@/features/purchaseOrders";
import { usePoSend } from "@/features/PoSendSheet";
import { poTaxPpm } from "@/features/purchaseOrderRows";
import { QtyField, RatePctField, useWrongNumbers } from "@/features/fields";
import { sumQty, DEFAULT_PO_TAX_PPM, orderCostCents, poTotals, ppmToPctText } from "@octo/estimating-engine";
import { keptRate, stopText, TypedNote } from "@/features/estimate/stopWords";
import { useTypedRows } from "@/features/estimate/typedRows";
import { FieldError, useRequiredForm, type Problem } from "@/ui/requiredForm";
import { Button, ChoiceChips, IconButton, StatusChip, TextField } from "@/ui/controls";
import { Press, T } from "@/ui/primitives";
import { Menu, Sheet, type MenuItem } from "@/ui/overlays";
import { useDraftToast } from "@/features/useDraftToast";
import { Card, Divider, Empty, ListRow, RowView, Screen } from "@/ui/surfaces";
import { useLeaveGuard } from "@/ui/templates";
import { NotFound } from "@/ui/emptyStates";
import { localUndo } from "@/data/undo";
import { StatusNote } from "@/ui/statusNote";
import { Banner } from "@/ui/banner";
import { ButtonPair } from "@/ui/pairs";
import { ChoiceList } from "@/ui/choiceList";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useHelp } from "@/features/help/useHelp";
import { useSyncDrafts } from "@/features/useSyncDrafts";
import { JobMaterialSheet } from "@/features/JobMaterialSheet";
import { OrderHold } from "@/features/JobOrderNotices";
import { materialsBlock, orderHold, overWords, rowChoice, rowOfLine, rowOver } from "@/features/jobMaterialsView";
import { lineKey } from "@/features/jobMaterials";
import { variantWordOf } from "@/modules/registry";
import type { CatalogItem, ID } from "@/data/types";
import { SheetFooter } from "@/ui/sheetFooter";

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
  const toast = useDraftToast();
  // «new» — an order for stock made on the first «Сохранить» / «Отправить» (not on opening: no empty numbered orders —
  // review SUP2-б №4)
  const isNew = id === "new";
  const [blank] = useState<PurchaseOrder>(() => ({ ...blankOf(db, forJob), id: uid(), status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, taxRatePpm: DEFAULT_PO_TAX_PPM, createdAt: new Date().toISOString(), lines: [] }));
  const stored = (db.purchaseOrders ?? []).find((x) => x.id === (isNew ? blank.id : id));
  const found = stored ?? (isNew ? blank : undefined);
  const [o, setO] = useState<PurchaseOrder | undefined>(found);
  const [touched, setTouched] = useState(false);
  const help = useHelp("purchaseOrder");
  const { device } = useDevice();
  const { c } = useTheme();
  /** #5318: the lines the person took out with the basket — «do not order» for the job's material (spec 90 §3.1) */
  const [basket, setBasket] = useState<ID[]>([]);
  /** #5318: the job's material whose window is open */
  const [material, setMaterial] = useState<string | null>(null);
  /** #5318: «which colour» — an item being added, or a line without one */
  const [colorAsk, setColorAsk] = useState<{ item: CatalogItem; ask: VariantAsk; lineId?: ID } | null>(null);
  const [dateText, setDateText] = useState(() => usDate(found?.neededOn));
  // the form follows the store until it is edited: the server's number, a marking, another phone's send, a late load
  // (review SUP2-б №1)
  useEffect(() => {
    if (!touched && stored) {
      setO(stored);
      setBasket([]);
      setDateText(usDate(stored.neededOn));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, touched]);
  // #5318: an untouched draft of a job follows the need when it is opened (a sent order is never changed)
  useSyncDrafts(stored?.jobId, !touched && stored?.status === "draft" && canEditOrders(role));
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
  const [recvTotal, setRecvTotal] = useState(false);
  const [dialog, ask] = useConfirm();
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
  /** #5411: the form was saved by «Отправить», for the sheet that is open */
  const savedBySend = useRef(false);
  const flow = usePoSend({
    order: stored,
    prices: !!found && seeCosts(db, role, store.mode) && canEditOrders(role),
    check: () => sendable(),
    gone: (status) => t(status === "sent" ? "stock90.goneSent" : status === "cancelled" ? "stock90.goneCancelled" : "stock90.goneReceiving"),
    onMarked: () => done(),
    // a new order saved by «Отправить» and not sent: its own screen now, as after «Сохранить»
    onClosed: () => {
      // what «Отправить» saved on the way is said: the supplier of a sent order does not know of these edits
      if (savedBySend.current) toast.show(t(stored?.status === "sent" ? "po5411.savedNotSent" : "po.saved"));
      savedBySend.current = false;
      if (!isNew || !stored) return;
      guard.lift();
      router.replace(`/purchase-order/${stored.id}`);
    },
  });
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
    setBasket((x) => [...x, l.id]);
    // «Вернуть» 5 s (rule 5): the line back where it was
    // a line of the job's material taken out of its draft is «do not order» (on «Сохранить»)
    toast.show(t(found.status === "draft" && plan && !db.jobMaterialsLegacy && (rowOfLine(db, plan.rows, l) || ((block === "not_chosen" || block === "need_unknown") && Number(l.bomQty) > 0 && lineKey(db, l)?.key)) ? "stock90.toastSkip" : "po.lineRemoved", { name: named(l) }), localUndo(() => { set({ lines: before }); setBasket((x) => x.filter((y) => y !== l.id)); }));
  };
  // #5318 (spec 90): the job's materials behind a draft — the line's window, what differs, what is not ordered
  const plan = job && office && !db.purchaseOrdersLegacy ? store.jobOrderPlan(job.id) : undefined;
  const block = job ? materialsBlock(db, job, store.mode === "cloud") : null;
  const draftOfJob = !!plan && found.status === "draft";
  // #5314 (spec 90 §3.10): a choice is open in the drawing — «Выбрать» in the place of «Отправить» (the order would go without it)
  const hold = isUnreadOrder(found) ? null : orderHold(db, { ...o, status: found.status });
  const toSource = job?.estimateId
    ? { label: t("stock90.openEstimate"), onPress: () => router.push(`/estimate/${job.estimateId}`) }
    : { label: t("stock90.openJob"), onPress: () => router.push(`/job/${o.jobId}`) };
  const waits = draftOfJob ? plan.rows.filter((r) => !r.ready && !r.skipped) : [];
  const twoNumbers = draftOfJob && plan && !block ? plan.rows.filter((r) => r.two && !r.two.by && !r.skipped && o.lines.some((l) => l.catalogItemId === r.item.id)) : [];
  // #5318: the draft is not what the job needs now (changed on another device, the server refused the app's own change — `recount`, or the
  // measurement moved while it is open): said, with «Пересчитать»; nothing is sent over it
  const stale = draftOfJob && !block && plan.change.some((x) => x.order.id === o.id);
  const recount = () => {
    const r = store.syncJobDrafts(o.jobId!);
    if (r.ok) toast.show(t("stock90.refreshed"), r.undo);
    return r.ok;
  };
  // edits and a draft behind: the edits are saved first, then it is counted again
  const saveAndRecount = () => {
    if (stopTyped("save")) return;
    if (refused) {
      keptInCard(refused);
      return;
    }
    store.savePurchaseOrder(o, basket);
    setTouched(false);
    setBasket([]);
    recount();
  };
  const openMaterial = (key: string) => {
    if (dirty) {
      toast.show(t("stock90.saveFirst"), undefined, "bad");
      return;
    }
    setMaterial(key);
  };
  const settle = (lineId: ID, how: "update" | "keep" | "move") => {
    if (dirty) {
      toast.show(t("stock90.saveFirst"), undefined, "bad");
      return;
    }
    const r = store.settleDraftLine(o.id, lineId, how);
    if (r.ok) toast.show(t(how === "move" ? "stock90.moved" : how === "keep" ? "stock90.kept" : "stock90.synced"), r.undo);
    else toast.show(t(how === "move" ? "stock90.cannotMove" : "stock90.cannot"), undefined, "bad");
  };
  // #5457: two lines of one name say what differs (the thickness…)
  // #5457: a draft — the words are counted now; an order with the supplier — what it went with
  const words = orderWords(o, db.catalog);
  const named = (l: Pick<PurchaseOrderLine, "id" | "name">) => (words.has(l.id) ? `${l.name} · ${words.get(l.id)}` : l.name);
  const says = (l: PurchaseOrderLine) => [shownNote(l.note), words.get(l.id)].filter(Boolean).join(", ");
  const attrName = (attr: string) => variantWordOf(db, attr, (k) => t(k as DictKey));
  /** «Добавить позицию»: an item with several colours is asked about first */
  const addItem = (it: CatalogItem, variant?: { attr: string; value: string }) => {
    const { line, ask } = lineOfItem(it, costs, variant);
    if (ask) {
      setColorAsk({ item: it, ask });
      return;
    }
    set({ lines: [...o.lines, { id: uid(), position: o.lines.length, ...line }] });
  };
  const pickColor = (value: string) => {
    if (!colorAsk) return;
    const { item, ask, lineId } = colorAsk;
    const variant = { attr: ask.attr, value };
    setColorAsk(null);
    if (!lineId) {
      addItem(item, variant);
      return;
    }
    const { line } = lineOfItem(item, costs, variant);
    set({ lines: o.lines.map((l) => (l.id === lineId ? { ...l, ...line, qty: l.qty, receivedQty: l.receivedQty, costCents: l.costCents ?? line.costCents } : l)) });
  };
  /** a line of the plan's «no colour» that still names none in the form */
  const needsColor = (l: PurchaseOrderLine) => {
    if (l.variant || !plan?.noVariant.some((x) => x.lineId === l.id)) return undefined;
    const found0 = lineKey(db, l);
    const ask = found0 && !found0.key ? variantAsk(found0.item) : undefined;
    return ask ? { item: found0!.item, ask, lineId: l.id } : undefined;
  };
  // the need itself names no colour: it is chosen where the need comes from — on the line it would be another material (spec 90 §3.10)
  const needNoColor = (l: PurchaseOrderLine) => {
    if (!draftOfJob || l.variant || plan.noVariant.some((x) => x.lineId === l.id)) return false;
    const f = lineKey(db, l);
    return !!f && !f.key && !!variantAsk(f.item);
  };
  const notOrdered = draftOfJob ? plan.rows.filter((r) => rowChoice(r) !== "order").length : 0;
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
  // a number comes from the server, on sending: until then the order is called in words
  const title = found.number ? t("po.number", { number: found.number }) : isNew ? t("po.new") : found.status === "draft" ? t("stock90.draftTitle") : t("po.order");
  // «Черновик заказа»: the status is in the title, the supplier and the job are rows right under it
  const plainDraft = found.status === "draft" && !found.number && !isNew;

  const wrongQty = (w: Partial<Record<string, unknown>>, ls: PurchaseOrderLine[]): Problem[] => ls.filter((l) => w[l.id]).map((l) => ({ id: `qty-${l.id}`, text: t("est.row.needQty") }));
  const stopTyped = (did: "send" | "save"): boolean => {
    // the lines come first (#5065)
    const lines = wrongQty(qtys.wrong, o.lines);
    const [tax] = typed.stop(lines.length ? undefined : did);
    if (!tax && !lines.length) return false;
    form.submit([...lines, ...(tax ? [{ id: "tax", text: `${stopText(t, did, "tax")}. ${keptRate(t, rate, tax.over)}` }] : [])], () => {});
    return true;
  };
  // #5318: the form is of a draft and the order is not one any more (sent, cancelled or being received from another phone): the store keeps
  // what was typed in its card and changes nothing — said so, and the screen shows the order as it is
  const gone = !!o && o.status === "draft" && found.status !== "draft";
  const goneWords = t(found.status === "sent" ? "stock90.goneSent" : found.status === "cancelled" ? "stock90.goneCancelled" : "stock90.goneReceiving");
  const openAsItIs = () => keptInCard(goneWords);
  // …the server refused this person's last change and its order is not read yet (isUnreadOrder), or the form was opened on one sending and
  // another phone's is here now: nothing is done with it — said, with why; the store keeps what was wanted in its card
  const unread = isUnreadOrder(found);
  const otherSending = !!o && o.status === "sent" && found.status === "sent" && !!o.sentAt && !!found.sentAt && Date.parse(o.sentAt) !== Date.parse(found.sentAt);
  // #5411: …or the sending was taken back on another phone: the order is a draft again, not the one this form is of
  const takenBack = !!o && o.status === "sent" && found.status === "draft";
  const refused = unread ? t("stock90.unread") : otherSending ? t("stock90.otherSent") : takenBack ? t("po5411.takenBack") : undefined;
  const keptInCard = (words: string) => {
    store.savePurchaseOrder(o, basket);
    setTouched(false);
    setBasket([]);
    toast.show(words, undefined, "bad");
  };
  const save = () => {
    if (gone) {
      openAsItIs();
      return;
    }
    if (refused) {
      keptInCard(refused);
      return;
    }
    // a sent order's edits, and it is being received or cancelled meanwhile: nothing is written — never «Заказ сохранён»
    if (o.status === "sent" && !linesEditable(found)) {
      setTouched(false);
      setBasket([]);
      toast.show(t(found.status === "cancelled" ? "po.rej.cancelled" : "po.rej.receiving"), undefined, "bad");
      return;
    }
    if (stopTyped("save")) return;
    toast.show(t("po.saved"), store.savePurchaseOrder(o, basket));
    setTouched(false);
    setBasket([]);
    if (isNew) {
      guard.lift();
      router.replace(`/purchase-order/${o.id}`);
    }
  };
  /** may the order go to the supplier now; false — said why (or brought to the job first) */
  const sendable = (): boolean => {
    if (gone) {
      openAsItIs();
      return false;
    }
    if (refused) {
      if (dirty) keptInCard(refused);
      else toast.show(refused, undefined, "bad");
      // the card says the sending is not done either
      if (unread) store.sendPurchaseOrder(o.id);
      return false;
    }
    if (stopTyped("send")) return false;
    // something in the job's drawing is not chosen (it may come from another phone while the sheet is open): the store would not send it
    if (hold) {
      toast.show(t(hold.titleKey, { what: hold.what(t) }), undefined, "bad");
      return false;
    }
    // a question of colour open — the order is closed, as in the list (spec 90 §3.10)
    const colorless = draftOfJob ? o.lines.find((l) => needNoColor(l) || needsColor(l)) : undefined;
    if (colorless) {
      toast.show(t("stock90.draftNoColor", { name: colorless.name }), undefined, "bad");
      return false;
    }
    // #5318: a draft behind the job is brought to it first — the person looks and sends again (spec 90 §3.9)
    if (stale) {
      // never over what the job needs now: with edits — save and recount first; without — recounted here, the person looks again
      if (dirty) {
        toast.show(t("stock90.saveRecount"), undefined, "bad");
        return false;
      }
      if (recount()) return false;
    }
    return true;
  };
  // #5411: the form is saved first — the text, the PDF and the marked order are one; the sheet asks the rest
  const send = () => {
    if (!sendable()) return;
    savedBySend.current = dirty || isNew;
    if (dirty || isNew) {
      store.savePurchaseOrder(o, basket);
      setTouched(false);
      setBasket([]);
    }
    flow.open();
  };
  const cancel = () => {
    store.cancelPurchaseOrder(o.id);
    setAskCancel(false);
    // not read yet: the cancel went to the card — the order stays on the screen
    if (unread) {
      toast.show(t("stock90.unread"), undefined, "bad");
      return;
    }
    toast.show(t("po.cancelled"));
    done();
  };
  // #5318: what is typed is this delivery (added to what came before); «Всего получено» — the total, to set right an earlier marking
  const totalsOf = (typed: Record<string, string>) => Object.entries(typed).map(([lid, q]) => {
    const before = found.lines.find((l) => l.id === lid)?.receivedQty ?? "0";
    return { id: lid, received: recvTotal ? q || "0" : sumQty([before, q || "0"]) };
  });
  const saveReceive = async () => {
    if (!receiving) return;
    const totals = totalsOf(receiving);
    // more than ordered is taken, but said first
    const over = totals.flatMap((x) => {
      const l = found.lines.find((y) => y.id === x.id);
      return l && Number(x.received) > Number(l.qty) && Number(x.received) > Number(l.receivedQty) ? [t("stock90.overLine", { name: named(l), got: x.received, qty: `${l.qty} ${l.unit}` })] : [];
    });
    if (over.length && (await ask({ title: t("stock90.overTitle"), text: over.join("\n"), actions: [{ key: "ok", label: t("stock90.overOk"), tone: "primary", testID: "po-recv-over-ok" }, { key: "back", label: t("common.cancel"), tone: "cancel", testID: "po-recv-over-back" }], testID: "po-recv-over" })) !== "ok") return;
    const undo = store.receivePurchaseOrder(o.id, totals);
    setReceiving(null);
    if (unread) {
      toast.show(t("stock90.unread"), undefined, "bad");
      return;
    }
    toast.show(store.online ? t("po.receivedToast") : t("offline.queued"), undo);
  };
  const canRecv = canReceive(role) && ["sent", "partially_received", "received"].includes(found.status);
  const someCame = found.lines.some((l) => Number(l.receivedQty) > 0);
  const fieldsOf = (total: boolean) => Object.fromEntries(found.lines.map((l) => [l.id, total && l.receivedQty !== "0" ? l.receivedQty : ""]));
  const startReceive = () => { setRecvTotal(false); setReceiving(fieldsOf(false)); };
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
    <ObjectScreen<never> testID="po-screen" help={help} back={guard.back} statusLine sections={[]} section={undefined as never} onSection={() => {}} sectionsLabel="" more={items} onMore={() => {}}
      header={{ testID: "po-head", title: supName ?? t("po.noSupplier"), record: found.number ?? t("po.order"), status: { name: PO_TONE[found.status], draft: PO_DRAFT[found.status], label: `${t(`po.status.${found.status}` as DictKey)} · ${t("po.receivedOf", { done: receivedCount(found), n: found.lines.length })}` }, labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n: number) => t("ds.proto.moreN", { n }) } }}
      subtitle={job ? job.title : t("po.stock")}>
      <Card>
        {true ? null : (
          <RowView style={{ justifyContent: "space-between" }}>
            <View testID="po-status">
              <StatusChip status={PO_TONE[found.status]} draft={PO_DRAFT[found.status]} label={t(`po.status.${found.status}` as DictKey)} />
            </View>
            {found.lines.length && found.status !== "draft" ? <T v="caption" tone="mut">{t("po.receivedOf", { done: receivedCount(found), n: found.lines.length })}</T> : null}
          </RowView>
        )}
        {plainDraft ? <View testID="po-number-later"><T v="caption" tone="mut">{t("stock90.numberLater")}</T></View> : null}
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
            {o.fulfillment === "delivery" ? <TextField type="street" multiline value={o.deliverTo ?? ""} onChangeText={(v) => set({ deliverTo: v })} label={t("po.deliverTo")} placeholder={t("po.deliverTo")} /> : null}
            <TextField type="date" value={dateText} onChangeText={(v) => { setDateText(v); set({ neededOn: isoDate(v) }); }} label={t("po.neededOn")} placeholder={t("po.neededOn")} />
            {dateBad ? <StatusNote tone="bad">{t("po.neededOn")}</StatusNote> : null}
            <TextField type="note" value={o.note ?? ""} onChangeText={(v) => set({ note: v })} label={t("po.note")} placeholder={t("po.note")} multiline />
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

      {gone ? <Banner tone="warn" testID="po-gone" title={goneWords} hint={t("stock90.goneHint")} action={{ label: t("stock90.openOrder"), onPress: openAsItIs }} /> : null}

      {unread ? <Banner tone="warn" testID="po-unread" title={t("stock90.unreadTitle")} hint={t("stock90.unreadHint")} action={{ label: t("stock90.openCards"), onPress: () => router.push("/triage") }} /> : null}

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
        {stale ? (
          <Banner tone="warn" testID="po-recount" title={t(dirty ? "stock90.saveRecount" : "stock90.stale")} hint={t("stock90.staleHint")} action={dirty ? { label: t("stock90.saveRecountDo"), onPress: saveAndRecount } : { label: t("stock90.recount"), onPress: () => void recount() }} />
        ) : null}
        {draftOfJob && job && block === "not_chosen" ? <OrderHold job={job} testID="po-hold" said={!!hold && edit} /> : draftOfJob && block ? (
          <Banner tone="warn" testID="po-need-unknown" title={t(block === "job_closed" ? "stock90.closed" : "stock90.unknown")} hint={t(block === "job_closed" ? "stock90.closedHint" : "stock90.unknownHint")} action={toSource} />
        ) : null}
        {draftOfJob && plan.spare.some((x) => x.orderId === o.id) ? (
          <Banner tone="info" testID="po-spare" title={t("stock90.spare")} hint={t("stock90.spareHintHere")} action={{ label: t("po.cancel"), onPress: () => setAskCancel(true) }} />
        ) : null}
        {draftOfJob && plan.unreadable.length ? (
          <Banner tone="warn" testID="po-unreadable" title={t("stock90.unreadable", { name: plan.unreadable.join(", ") })} hint={t("stock90.unreadableHint")} action={toSource} dismiss={job?.estimateId ? { label: t("stock90.openJob"), onPress: () => router.push(`/job/${job.id}`) } : undefined} />
        ) : null}
        {job && twoNumbers.length ? (
          <Banner tone="warn" testID="po-two" title={t("stock90.twoN", { n: twoNumbers.length })} hint={t("stock90.twoNHint")} action={{ label: t("stock90.openMaterials"), onPress: () => router.push(`/job/plan?jobId=${job.id}`) }} />
        ) : null}
        {waits.length ? (
          <Banner tone="warn" testID="po-waits" title={t("stock90.waits", { n: waits.length })} hint={t("stock90.checkHint")} action={{ label: t("stock90.answer"), onPress: () => openMaterial(waits[0]!.key) }} />
        ) : null}
        {found.status === "draft" && !isNew && !o.lines.length ? (
            <Banner tone="info" testID="po-empty" title={t("stock90.emptyDraft")} hint={t(job ? "stock90.emptyDraftHint" : "po.needLines")} action={job ? { label: t("stock90.openMaterials"), onPress: () => router.push(`/job/plan?jobId=${job.id}`) } : undefined} />
          ) : null}
        {o.lines.map((l, i) => {
          const row = draftOfJob ? rowOfLine(db, plan.rows, l) : undefined;
          const behind = draftOfJob ? plan.behind.find((x) => x.orderId === o.id && x.lineId === l.id) : undefined;
          const away = draftOfJob ? plan.elsewhere.find((x) => x.orderId === o.id && x.lineId === l.id) : undefined;
          const color = edit ? needsColor(l) : undefined;
          const overRow = plan && found.status !== "draft" && found.status !== "cancelled" ? rowOfLine(db, plan.rows, l) : undefined;
          const words = (
              <View style={{ flex: 1 }}>
                <T v="body">{l.name}</T>
                <T v="caption" tone="mut">
                  {[l.supplierSku, says(l), costs && l.costCents !== undefined ? `${money(l.costCents)} / ${l.unit} · ${money(orderCostCents([{ qty: l.qty, costCents: l.costCents }]))}` : ""].filter(Boolean).join(" · ")}
                </T>
                {unpricedLines.includes(l) ? (
                  <View testID={`po-line-${i}-no-cost`} style={{ alignSelf: "flex-start" }}>
                    <StatusChip status="warn" label={t("po.noCost.line")} />
                  </View>
                ) : null}
              </View>
          );
          const openable = row ? (
            // spec 90 §3.1: the name opens the material's window
            <Press testID={`po-line-${i}-open`} accessibilityRole="button" accessibilityLabel={named(l)} onPress={() => openMaterial(row.key)} containerStyle={{ flex: 1, minWidth: 0 }}>
              <RowView>
                {words}
                <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
              </RowView>
            </Press>
          ) : words;
          const controls = edit ? (
            <>
              <View style={{ width: component.qtyFieldW }} testID={`po-qty-${i}`}>
                <QtyField qty={l.qty} a11yLabel={`${t("ue.qty")}: ${named(l)}`} onBad={qtys.on(l.id)} place={form.field(`qty-${l.id}`)} onChange={(q) => setLine(l.id, { qty: q })} />
              </View>
              <T v="caption" tone="mut">{l.unit}</T>
              <IconButton icon="trash" label={t("po.removeLine")} onPress={() => removeLine(l)} />
            </>
          ) : (
            <T v="body" tabular>{`${found.status === "draft" || found.status === "cancelled" ? "" : `${found.lines.find((x) => x.id === l.id)?.receivedQty ?? l.receivedQty} / `}${l.qty} ${l.unit}`}</T>
          );
          return (
          <View key={l.id} style={{ gap: space[1] }} testID={`po-line-${i}`}>
            {i > 0 ? <Divider /> : null}
            {/* a phone: the name keeps the width, the quantity and the basket under it */}
            {device === "phone" && edit ? (
              <>
                <RowView>{openable}</RowView>
                <RowView style={{ justifyContent: "flex-end" }}>{controls}</RowView>
              </>
            ) : (
              <RowView>
                {openable}
                {controls}
              </RowView>
            )}
            {edit && qtys.wrong[l.id] ? <FieldError text={t("est.row.needQty")} testID={`po-qty-${i}-bad`} /> : null}
            {color ? (
              <Banner tone="warn" testID={`po-line-${i}-color`} title={t("stock90.draftNoColor", { name: named(l) })} hint={t("stock90.draftNoColorHint")} action={{ label: t("stock90.chooseColor", { what: attrName(color.ask.attr) }), onPress: () => setColorAsk(color) }} />
            ) : null}
            {needNoColor(l) ? (
              <Banner tone="warn" testID={`po-line-${i}-color`} title={t("stock90.draftNoColor", { name: named(l) })} hint={t(job?.estimateId ? "stock90.noColorHint" : "stock90.noColorHintJob")} action={toSource} />
            ) : null}
            {behind ? (
              // the two answers side by side: the action and the decision to keep (the banner's own two words, rule 33)
              <Banner
                tone="warn"
                testID={`po-line-${i}-behind`}
                title={behind.now === "0" ? t(row?.skipped ? "stock90.behindSkipped" : Number(row?.own) > 0 ? "stock90.behindOwn" : "stock90.behindGone") : t("stock90.behind", { qty: `${behind.now} ${behind.unit}` })}
                action={{ label: t(behind.now === "0" ? "stock90.drop" : "stock90.update"), onPress: () => settle(l.id, "update") }}
                dismiss={{ label: t("stock90.keepQty", { qty: `${behind.qty} ${behind.unit}` }), onPress: () => settle(l.id, "keep") }}
              />
            ) : null}
            {/* #5318 (rule 33): said only where it can be set right — a pack of no known size makes the number wrong */}
            {edit && packUnknown(l) && itemOf(l) ? (
              <StatusNote tone="warn" testID={`po-line-${i}-pack`} action={{ label: t("stock90.setPack"), testID: `po-line-${i}-pack-action`, onPress: () => router.push(`/catalog/${l.catalogItemId}`) }}>{t("stock90.packUnknown", { unit: l.unit, itemUnit: l.itemUnit! })}</StatusNote>
            ) : null}
            {/* more is ordered than the job takes now: said, nothing is cancelled by itself */}
            {overRow && rowOver(overRow) ? (
              <StatusNote tone="warn" testID={`po-line-${i}-over`} action={toSource ? { ...toSource, testID: `po-line-${i}-over-action` } : undefined}>{t(overWords(overRow).key, overWords(overRow).vars)}</StatusNote>
            ) : null}
            {away?.supplierId ? (
              <Banner tone="warn" testID={`po-line-${i}-elsewhere`} title={t("stock90.elsewhere", { name: named(l) })} hint={t("stock90.elsewhereHint", { supplier: (db.suppliers ?? []).find((x) => x.id === away.supplierId)?.name ?? t("po.noSupplier") })} action={{ label: t("stock90.move"), onPress: () => settle(l.id, "move") }} />
            ) : null}
          </View>
          );
        })}
        {draftOfJob && notOrdered ? (
          <ListGroup>
            <GroupRow testID="po-not-ordered" title={t("stock90.notOrdered", { n: notOrdered })} chevron onPress={() => router.push(`/job/plan?jobId=${o.jobId}`)} />
          </ListGroup>
        ) : null}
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
          ids={{ main: hold ? "po-choose" : "po-send", second: "po-save" }}
          main={hold ? { label: t("po.holdChoose"), onPress: () => router.push(hold.href as Href) } : { label: found.status === "sent" ? t("po.sendAgain", { n: found.revision + 1 }) : t("po.send"), icon: "send", disabled: !o.supplierId || !o.lines.length || dateBad, onPress: send }}
          second={dirty ? { label: t("ue.save"), icon: "check", variant: "secondary", disabled: dateBad, onPress: save } : null}
        />
      ) : canRecv ? (
        <View testID="po-receive">
          <Button label={t("po.receive")} icon="check" full onPress={startReceive} />
        </View>
      ) : null}
      {edit && !o.supplierId && !hold ? <T v="caption" tone="mut">{t("po.needSupplier")}</T> : null}
      {edit && isNew && !o.lines.length ? <T v="caption" tone="mut">{t("po.needLines")}</T> : null}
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
          setPickItem(false);
          addItem(it);
        }}
      />
      <Sheet visible={!!colorAsk} onClose={() => setColorAsk(null)} title={colorAsk ? t("stock90.chooseColor", { what: attrName(colorAsk.ask.attr) }) : ""}>
        {colorAsk ? (
          <ChoiceList testID="po-color" label={attrName(colorAsk.ask.attr)} value={null} onChange={pickColor} items={colorAsk.ask.values.map((v) => ({ key: v, title: v }))} />
        ) : null}
      </Sheet>
      {job && plan ? <JobMaterialSheet job={job} rows={plan.rows} rowKey={material} onClose={() => setMaterial(null)} readOnly={!!block || !!db.jobMaterialsLegacy} /> : null}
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
          {someCame ? (
            <View testID="po-recv-mode">
              <ChoiceChips value={recvTotal ? "total" : "this"} onChange={(k) => { setRecvTotal(k === "total"); setReceiving(fieldsOf(k === "total")); setFilled((n) => n + 1); }} items={[{ key: "this" as const, label: t("stock90.recvModeThis") }, { key: "total" as const, label: t("stock90.recvModeTotal") }]} />
            </View>
          ) : null}
          <T v="caption" tone="mut">{t(recvTotal ? "stock90.recvTotalHint" : "stock90.recvThis")}</T>
          {found.lines.map((l, i) => (
            <View key={l.id} testID={`po-recv-${i}`}>
              <RowView>
                <View style={{ flex: 1 }}>
                  {/* the name whole, the numbers on a line of their own: a long name never cuts them */}
                  <T v="body">{l.name}</T>
                  {says(l) ? <T v="caption" tone="mut">{says(l)}</T> : null}
                  <T v="caption" tone="mut">{[t("stock90.recvOrdered", { qty: `${l.qty} ${l.unit}` }), Number(l.receivedQty) > 0 ? t("stock90.recvGot", { qty: l.receivedQty }) : "", t("stock90.recvLeft", { qty: lineLeft(l) })].filter(Boolean).join(" · ")}</T>
                </View>
                <View style={{ width: component.qtyFieldW }}>
                  <QtyField key={filled} optional qty={receiving?.[l.id] ?? ""} a11yLabel={`${t("ue.qty")}: ${named(l)}`} onBad={recv.on(l.id)} place={recvForm.field(`qty-${l.id}`)} onChange={(q) => setReceiving((r) => ({ ...(r ?? {}), [l.id]: q }))} />
                </View>
              </RowView>
              {recv.wrong[l.id] ? <FieldError text={t("num.bad.qty")} testID={`po-recv-${i}-bad`} /> : null}
            </View>
          ))}
          <View testID="po-recv-all">
            <Button label={t("po.receiveAll")} variant="secondary" full onPress={() => { setReceiving(Object.fromEntries(found.lines.map((l) => [l.id, recvTotal ? l.qty : lineLeft(l) === "0" ? "" : lineLeft(l)]))); setFilled((n) => n + 1); }} />
          </View>
          <SheetFooter>
            <View testID="po-recv-save">
              <Button label={t("po.receiveSave")} full onPress={() => recvForm.submit(wrongQty(recv.wrong, found.lines).map((x) => ({ ...x, text: t("num.bad.qty") })), () => void saveReceive())} />
            </View>
          </SheetFooter>
        </View>
      </Sheet>
      {flow.sheet}
      {guard.sheet}
      {dialog}
    </ObjectScreen>
  );
}
